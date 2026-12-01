// Reading Disk Recovery session files from the USB stick plugged into this PC, for the ticket
// composer's "Upload logfile" button.
//
// Chrome and Edge (File System Access API): the stick's folder is chosen once and remembered in
// IndexedDB, so later clicks find this ticket's sessions straight away and can move them to Sent.
// Other browsers fall back to an ordinary file picker.
//
// Session files: <TicketRef>_<yyyy-MM-dd>_<HHmm>_<Serial>.json (summary) and .md (full log).

export const supportsFolderAccess = () => typeof window !== "undefined" && "showDirectoryPicker" in window;

// Folders a session can be in, relative to whatever was chosen: the stick itself, its
// DiskRecovery folder, or the Logs folder.
const CANDIDATES = [
  [], ["Outbox"], ["Logs"], ["Logs", "Outbox"],
  ["DiskRecovery", "Logs"], ["DiskRecovery", "Logs", "Outbox"], ["Recovery", "Logs", "Outbox"],
];

// ---- remembered folder (IndexedDB; a directory handle can't go in localStorage)
const DB = "netevo-disk-recovery", STORE = "handles", KEY = "logs-folder";
function idb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function idbDo(mode, fn) {
  const db = await idb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}
export const getSavedFolder = () => idbDo("readonly", (s) => s.get(KEY)).catch(() => null);
export const saveFolder = (h) => idbDo("readwrite", (s) => s.put(h, KEY)).catch(() => {});
export const forgetFolder = () => idbDo("readwrite", (s) => s.delete(KEY)).catch(() => {});

/** Make sure we may read (and move files in) the folder. Must run inside the click. */
export async function ensurePermission(dir) {
  const opts = { mode: "readwrite" };
  if ((await dir.queryPermission(opts)) === "granted") return true;
  return (await dir.requestPermission(opts)) === "granted";
}

export async function chooseFolder() {
  const dir = await window.showDirectoryPicker({ id: "disk-recovery-logs", mode: "readwrite" });
  await saveFolder(dir);
  return dir;
}

async function resolve(dir, parts) {
  let d = dir;
  for (const p of parts) d = await d.getDirectoryHandle(p);
  return d;
}

const baseOf = (name) => name.replace(/\.(json|md)$/i, "");
const isSessionFile = (name) => /\.(json|md)$/i.test(name);

/**
 * Lists the session files in the chosen folder (and the usual sub-folders).
 * Throws { code: "missing" } when the folder can't be opened (stick unplugged, or a different drive letter).
 */
export async function scanFolder(dir) {
  const files = []; // { name, base, ext, handle, dir }
  let opened = 0;
  for (const parts of CANDIDATES) {
    let d;
    try { d = await resolve(dir, parts); } catch (e) {
      if (parts.length === 0) throw Object.assign(new Error("Can't open the Disk Recovery folder"), { code: "missing", cause: e });
      continue;
    }
    opened++;
    try {
      for await (const [name, h] of d.entries()) {
        if (h.kind === "file" && isSessionFile(name)) files.push({ name, base: baseOf(name), ext: name.split(".").pop().toLowerCase(), handle: h, dir: d });
      }
    } catch (e) {
      throw Object.assign(new Error("Can't read the Disk Recovery folder"), { code: "missing", cause: e });
    }
  }
  if (!opened) throw Object.assign(new Error("Can't open the Disk Recovery folder"), { code: "missing" });
  return files;
}

/** Group files into sessions: { base, log, summary } where log/summary are scan entries (or picked Files). */
export function groupSessions(files) {
  const map = new Map();
  for (const f of files) {
    const s = map.get(f.base) || { base: f.base };
    if (f.ext === "md" && !s.log) s.log = f;
    if (f.ext === "json" && !s.summary) s.summary = f;
    map.set(f.base, s);
  }
  return [...map.values()];
}

/** Sessions for this ticket: the file name starts with "<ticket number>_". */
export function sessionsForTicket(sessions, ticketNumber) {
  const ref = String(ticketNumber || "").trim().toUpperCase();
  if (!ref) return [];
  return sessions.filter((s) => s.log && s.base.toUpperCase().startsWith(`${ref}_`));
}

export const refFromName = (base) => (base.includes("_") ? base.slice(0, base.indexOf("_")).toUpperCase() : "");

/** File for a scan entry or a picked File. */
export const fileOf = async (entry) => (entry?.handle ? entry.handle.getFile() : entry?.file);

/** Move a session's files into a "Sent" folder beside them. Only works for files found by scanning. */
export async function moveToSent(entries) {
  const failed = [];
  for (const e of entries.filter(Boolean)) {
    if (!e.dir || !e.handle) continue;
    try {
      const sent = await e.dir.getDirectoryHandle("Sent", { create: true });
      let name = e.name, n = 1;
      const exists = async (nm) => { try { await sent.getFileHandle(nm); return true; } catch { return false; } };
      while (await exists(name)) { name = e.name.replace(/(\.[^.]+)$/, ` (${n++})$1`); }
      const file = await e.handle.getFile();
      const w = await (await sent.getFileHandle(name, { create: true })).createWritable();
      await w.write(file);
      await w.close();
      await e.dir.removeEntry(e.name);
    } catch (err) {
      failed.push(`${e.name}: ${err?.message || err}`);
    }
  }
  return failed;
}

// ---- note text (keep in step with noteText() in base44/functions/diskRecoveryLogs/entry.ts)
const STATUS = { fixed: "Fixed", "partly-fixed": "Partly fixed", escalated: "Escalated to a technician", aborted: "Aborted", "in-progress": "Did not finish" };
const when = (iso) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};
const items = (v) => (Array.isArray(v) ? v : []).map((x) => String(x ?? "").trim()).filter(Boolean);

/** Text for the note. Public notes (the customer can see them) leave out the technical detail. */
export function sessionNoteText(session, isPublic) {
  const s = session.summary || {};
  const status = STATUS[String(s.status || "").toLowerCase()] || s.status || "";
  const lines = [];
  if (isPublic) {
    lines.push(status ? `Disk recovery check: ${status}` : "Disk recovery check");
    if (s.summary) lines.push("", String(s.summary).trim());
    const done = items(s.actions), todo = items(s.outstanding);
    if (done.length) lines.push("", "What we did:", ...done.map((i) => `• ${i}`));
    if (todo.length) lines.push("", "Still to do:", ...todo.map((i) => `• ${i}`));
    return lines.join("\n").trim();
  }
  lines.push(`Disk Recovery session${status ? `: ${status}` : ""}`);
  lines.push([s.pc_name || "PC name not recorded", s.serial ? `serial ${s.serial}` : "", s.windows].filter(Boolean).join(" · "));
  const time = [when(s.started), s.finished ? when(s.finished).replace(/^.* /, "") : ""].filter(Boolean).join(" to ");
  const tech = [s.technician ? `Technician: ${s.technician}` : "", time].filter(Boolean).join(" · ");
  if (tech) lines.push(tech);
  if (s.summary) lines.push("", String(s.summary).trim());
  const section = (title, list) => { if (list.length) lines.push("", `${title}:`, ...list.map((i) => `• ${i}`)); };
  section("Findings", items(s.findings));
  section("What was done", items(s.actions));
  section("Still outstanding", items(s.outstanding));
  if (!session.summary) lines.push("", "No summary file came with this log; see the attached full log.");
  return lines.join("\n").trim();
}

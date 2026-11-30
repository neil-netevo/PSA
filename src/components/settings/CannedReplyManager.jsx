import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, Edit2, MessagesSquare, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { REPLY_PLACEHOLDERS, STARTER_REPLIES, fillReply } from "@/lib/cannedReplies";

const BLANK = { title: "", category: "General", body: "", sort_order: 100, is_active: true };
const SAMPLE = {
  client_first_name: "Sarah", client_name: "Acme Ltd", user_name: "sarah", device_name: "ACME-PC01",
  technician_name: "Alex Smith", technician_first_name: "Alex", company_name: "Netevo",
};

// Categories show in the order of their first reply, so sort_order decides both.
export const sortReplies = (a, b) => (a.sort_order ?? 100) - (b.sort_order ?? 100) || (a.title || "").localeCompare(b.title || "");

export default function CannedReplyManager() {
  const [replies, setReplies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => base44.entities.CannedReply.list("sort_order", 500)
    .then((r) => setReplies([...r].sort(sortReplies))).finally(() => setLoading(false));
  useEffect(() => { load(); }, []);

  const save = async () => {
    if (!editing.title?.trim() || !editing.body?.trim()) return alert("A title and the reply text are needed.");
    setBusy(true);
    const data = { title: editing.title.trim(), category: editing.category?.trim() || "General", body: editing.body, sort_order: Number(editing.sort_order) || 100, is_active: editing.is_active !== false };
    try {
      if (editing.id) await base44.entities.CannedReply.update(editing.id, data);
      else await base44.entities.CannedReply.create(data);
      setEditing(null);
      await load();
    } finally { setBusy(false); }
  };

  const remove = async (r) => {
    if (!confirm(`Delete "${r.title}"?`)) return;
    await base44.entities.CannedReply.delete(r.id);
    load();
  };

  const addStarters = async () => {
    setBusy(true);
    try {
      const have = new Set(replies.map((r) => r.title.toLowerCase()));
      for (const s of STARTER_REPLIES) if (!have.has(s.title.toLowerCase())) await base44.entities.CannedReply.create({ ...s, is_active: true });
      await load();
    } finally { setBusy(false); }
  };

  const categories = [...new Set(replies.map((r) => r.category || "General"))];

  if (editing) {
    return (
      <div className="max-w-2xl space-y-4">
        <button onClick={() => setEditing(null)} className="text-muted-foreground hover:text-foreground text-sm">← Back</button>
        <div className="bg-card border border-border rounded-xl p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-muted-foreground">Title</label>
              <Input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} placeholder="e.g. Ask to connect" />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">Category</label>
              <Input list="canned-reply-cats" value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })} />
              <datalist id="canned-reply-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">Reply</label>
            <textarea rows={5} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} />
            <div className="flex flex-wrap gap-1 mt-2">
              {REPLY_PLACEHOLDERS.map((p) => (
                <button key={p.var} type="button" title={p.desc} onClick={() => setEditing({ ...editing, body: (editing.body || "") + p.var })}
                  className="text-[11px] px-2 py-0.5 rounded bg-muted hover:bg-accent font-mono">{p.var}</button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 items-end">
            <div>
              <label className="text-xs font-medium text-muted-foreground">Order within category</label>
              <Input type="number" value={editing.sort_order ?? 100} onChange={(e) => setEditing({ ...editing, sort_order: e.target.value })} />
            </div>
            <label className="flex items-center gap-2 text-sm pb-2">
              <input type="checkbox" checked={editing.is_active !== false} onChange={(e) => setEditing({ ...editing, is_active: e.target.checked })} />
              Active (shown in Client Chats)
            </label>
          </div>
          <div className="rounded-lg bg-muted/50 p-3 text-sm">
            <div className="text-xs text-muted-foreground mb-1">Preview</div>
            <div className="whitespace-pre-wrap">{fillReply(editing.body, SAMPLE) || "…"}</div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={save} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin mr-1" />}Save</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Chat Replies</h2>
          <p className="text-sm text-muted-foreground">Standard replies for NetLock tray chats. They show on the Client Chats page with the client's and your details filled in, ready to copy into the NetLock chat window.</p>
        </div>
        <div className="flex gap-2">
          {!loading && replies.length < STARTER_REPLIES.length && <Button variant="outline" onClick={addStarters} disabled={busy}>Add starter replies</Button>}
          <Button onClick={() => setEditing({ ...BLANK })}><Plus className="h-4 w-4 mr-1" />New reply</Button>
        </div>
      </div>
      {loading ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : replies.length === 0 ? (
        <div className="border border-dashed border-border rounded-xl p-8 text-center text-sm text-muted-foreground">
          <MessagesSquare className="h-8 w-8 mx-auto mb-2 opacity-50" />No replies yet. Add the starter set or write your own.
        </div>
      ) : categories.map((cat) => (
        <div key={cat}>
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">{cat}</div>
          <div className="bg-card border border-border rounded-xl divide-y divide-border">
            {replies.filter((r) => (r.category || "General") === cat).map((r) => (
              <div key={r.id} className={`flex items-start gap-3 p-3 ${r.is_active === false ? "opacity-50" : ""}`}>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium">{r.title}{r.is_active === false && <span className="ml-2 text-xs text-muted-foreground">(inactive)</span>}</div>
                  <div className="text-xs text-muted-foreground whitespace-pre-wrap break-words">{r.body}</div>
                </div>
                <button onClick={() => setEditing({ ...r })} className="p-1.5 rounded hover:bg-accent" title="Edit"><Edit2 className="h-4 w-4" /></button>
                <button onClick={() => remove(r)} className="p-1.5 rounded hover:bg-accent text-red-600" title="Delete"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

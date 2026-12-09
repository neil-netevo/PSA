import { useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, Trash2, Save, Loader2, ArrowUp, ArrowDown, Eye, EyeOff, Megaphone, Upload, Wand2, Images, X, Search } from "lucide-react";
import { drawGraphic } from "@/components/campaigns/ImageMaker";
import { useCompany } from "@/lib/company";

// Service promotions shown at the end of newsletters, above the signature. They take turns:
// each client gets the one they've seen least recently (base44/shared/campaignPromo.ts).

const AUD = { all: "Everyone", business: "Business clients", home: "Home clients" };
const blank = { name: "", headline: "", body_html: "<p></p>", button_label: "", button_url: "mailto:support@netevo.co.uk?subject=", audience: "all", is_active: true, image_url: "", image_layout: "none", image_side: "right", image_alt: "" };

const LAYOUTS = [["none", "No picture"], ["side", "Beside the text"], ["top", "Banner on top"], ["background", "Behind the text"]];
const BRAND = "#3E70B7";

// Files on the portal host are the same files as here; load from here so the canvas can be saved.
const sameOrigin = (url) => { try { const u = new URL(url, window.location.origin); return u.pathname.startsWith("/files/") ? window.location.origin + u.pathname : url; } catch { return url; } };
const loadImage = (src) => new Promise((res) => { if (!src) return res(null); const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = () => res(null); i.src = sameOrigin(src); });

/**
 * A branded picture for a promo, saved as a JPEG: the photo (if any) with a brand-blue fade, the
 * logo and the promo's name, or brand blue alone. Behind-the-text pictures carry no words.
 */
async function makeBrandedImage(p, layout, logoUrl, photoUrl) {
  // Twice the size it shows at (sharp on phones), as JPEG, so emails stay light.
  const size = layout === "side" ? { w: 400, h: 400 } : layout === "top" ? { w: 1200, h: 460 } : { w: 1200, h: 640 };
  const canvas = document.createElement("canvas");
  const [logo, photo] = await Promise.all([loadImage(logoUrl), loadImage(photoUrl)]);
  const words = layout === "background" ? { headline: "", subhead: "" } : { headline: p.name || p.headline || "", subhead: layout === "top" ? p.headline || "" : "" };
  drawGraphic(canvas, size, {
    photo, logo, ...words, color: BRAND, website: layout === "top" ? "www.netevo.co.uk" : "",
    adjust: { text_position: layout === "side" ? "bottom" : "middle", overlay: layout === "background" ? 0.35 : 0.6 },
  });
  return uploadCanvas(canvas, p.name);
}

async function uploadCanvas(canvas, name) {
  const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.86));
  const file = new File([blob], `promo-${(name || "image").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.jpg`, { type: "image/jpeg" });
  return (await base44.integrations.Core.UploadFile({ file })).file_url;
}

/** The photo alone, cropped to the right shape and shrunk so the email stays light. */
async function croppedPhoto(p, layout, photoUrl) {
  const size = layout === "side" ? { w: 400, h: 400 } : layout === "top" ? { w: 1200, h: 460 } : { w: 1200, h: 640 };
  const img = await loadImage(photoUrl);
  if (!img) throw new Error("Couldn't load the photo");
  const c = document.createElement("canvas"); c.width = size.w; c.height = size.h;
  const k = Math.max(size.w / img.width, size.h / img.height);
  c.getContext("2d").drawImage(img, (size.w - img.width * k) / 2, (size.h - img.height * k) / 2, img.width * k, img.height * k);
  return uploadCanvas(c, p.name);
}

/** Search free web photos (Pexels, or public-domain Openverse) and copy one into our files. */
async function searchPhotos(query, layout) {
  const r = await base44.functions.invoke("campaignPost", { action: "photos", query, orientation: layout === "side" ? "square" : "landscape" });
  return r.data?.photos || [];
}
async function importPhoto(ph) {
  const r = await base44.functions.invoke("campaignPost", { action: "import_photo", url: ph.full });
  if (!r.data?.file_url) throw new Error(r.data?.error || "Couldn't copy the photo");
  return r.data.file_url;
}

/** The picture for a promo from its photo: branded or plain. */
const pictureFrom = (p, layout, logoUrl, photoUrl, branded) =>
  branded === false && photoUrl ? croppedPhoto(p, layout, photoUrl) : makeBrandedImage(p, layout, logoUrl, photoUrl);

/** Exactly how the promo will look in the email: the server builds the same HTML it sends. */
function Preview({ p }) {
  const [html, setHtml] = useState("");
  const key = JSON.stringify([p.headline, p.body_html, p.button_label, p.button_url, p.image_url, p.image_layout, p.image_side, p.image_alt]);
  useEffect(() => {
    const t = setTimeout(() => {
      base44.functions.invoke("sendCampaignEmail", { action: "promo_preview", promo: p }).then((r) => setHtml(r.data?.html || "")).catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [key]);
  return (
    <div className="keep-light rounded-lg border border-border bg-white p-3" style={{ fontFamily: "'Segoe UI',Arial,sans-serif" }}>
      {html ? <div dangerouslySetInnerHTML={{ __html: html.replace(/^<div style="margin:28px 0 0;/, '<div style="margin:0;').replace(/^<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 0;/, '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0;') }} />
        : <p className="text-xs text-slate-500">Loading preview…</p>}
    </div>
  );
}

/** Pick the promo's picture: a web photo (branded or plain), an upload, a post's picture, or brand colour. */
function ImagePicker({ p, set }) {
  const company = useCompany();
  const fileRef = useRef(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [gallery, setGallery] = useState(null);
  const [photos, setPhotos] = useState(null);
  const [query, setQuery] = useState(p.photo_query || p.name || "");
  const layout = p.image_layout && p.image_layout !== "none" ? p.image_layout : "side";
  const branded = p.photo_branded !== false;
  const run = async (label, fn) => { setBusy(label); setErr(""); try { await fn(); } catch (e) { setErr(e.message); } setBusy(""); };
  const use = (url, photo) => { set("image_url")(url); set("photo_url")(photo || ""); if (!p.image_layout || p.image_layout === "none") set("image_layout")(layout); };

  const upload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    run("Uploading…", async () => { use((await base44.integrations.Core.UploadFile({ file })).file_url, ""); });
    e.target.value = "";
  };
  const find = () => run("Searching…", async () => { set("photo_query")(query); setPhotos(await searchPhotos(query, layout)); });
  const pickPhoto = (ph) => run(branded ? "Making picture…" : "Copying photo…", async () => {
    const photo = await importPhoto(ph);
    use(await pictureFrom(p, layout, company.company_logo_url, photo, branded), photo);
    setPhotos(null);
  });
  const remake = (b = branded) => run("Making picture…", async () => {
    use(await pictureFrom(p, layout, company.company_logo_url, p.photo_url, b), p.photo_url);
  });
  const openGallery = async () => {
    if (gallery) { setGallery(null); return; }
    const posts = await base44.entities.Post.list("-created_date", 40).catch(() => []);
    const urls = [];
    for (const x of posts) for (const k of ["facebook_url", "email_url"]) if (x.images?.[k] && !urls.some((u) => u.url === x.images[k])) urls.push({ url: x.images[k], title: x.title });
    setGallery(urls);
  };

  return (
    <div className="rounded-lg border border-border p-3 space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-xs font-medium text-foreground">Picture</span>
        <select value={p.image_layout || "none"} onChange={(e) => set("image_layout")(e.target.value)} className="h-8 rounded-md bg-background border border-input text-foreground text-xs px-2">
          {LAYOUTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      {p.image_layout === "side" && (
        <div className="flex gap-3 text-xs text-foreground">
          {["left", "right"].map((sd) => (
            <label key={sd} className="flex items-center gap-1 cursor-pointer"><input type="radio" checked={(p.image_side || "right") === sd} onChange={() => set("image_side")(sd)} /> On the {sd}</label>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <Input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); find(); } }} placeholder="Search free photos, e.g. laptop repair" className="h-8 text-xs" />
        <Button type="button" size="sm" variant="outline" className="h-8 text-xs shrink-0" onClick={find} disabled={!!busy || !query.trim()}><Search className="h-3 w-3 mr-1" />Find photos</Button>
      </div>
      <label className="flex items-center gap-1.5 text-xs text-foreground cursor-pointer">
        <input type="checkbox" checked={branded} onChange={(e) => { set("photo_branded")(e.target.checked); if (p.photo_url) remake(e.target.checked); }} />
        Put our logo and the promotion's name over the photo
      </label>
      {photos && (
        <div className="grid grid-cols-5 gap-1.5 max-h-56 overflow-y-auto">
          {photos.length === 0 && <p className="text-xs text-muted-foreground col-span-5">No photos found. Try other words.</p>}
          {photos.map((ph) => (
            <button type="button" key={ph.id} title={ph.alt || ph.photographer} onClick={() => pickPhoto(ph)} disabled={!!busy}
              className="rounded overflow-hidden border border-border hover:ring-2 hover:ring-primary"><img src={ph.thumb} alt="" className="h-16 w-full object-cover" /></button>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2 flex-wrap">
        {p.image_url ? (
          <div className="relative">
            <img src={sameOrigin(p.image_url)} alt="" className="h-16 w-24 object-cover rounded border border-border" />
            <button type="button" onClick={() => { set("image_url")(""); set("photo_url")(""); }} className="absolute -top-1.5 -right-1.5 bg-card border border-border rounded-full p-0.5" title="Remove picture"><X className="h-3 w-3" /></button>
          </div>
        ) : <span className="text-xs text-muted-foreground">No picture yet.</span>}
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="hidden" onChange={upload} />
        <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => fileRef.current?.click()} disabled={!!busy}><Upload className="h-3 w-3 mr-1" />Upload</Button>
        <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={openGallery} disabled={!!busy}><Images className="h-3 w-3 mr-1" />From a post</Button>
        <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => remake(true)} disabled={!!busy} title={p.photo_url ? "Redo the branded picture from the photo" : "Brand colour, logo and name"}><Wand2 className="h-3 w-3 mr-1" />{p.photo_url ? "Remake picture" : "Brand colour only"}</Button>
        {busy && <span className="text-xs text-muted-foreground flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" />{busy}</span>}
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
      {gallery && (
        <div className="grid grid-cols-4 gap-2 max-h-48 overflow-y-auto">
          {gallery.length === 0 && <p className="text-xs text-muted-foreground col-span-4">No post pictures yet.</p>}
          {gallery.map((g) => (
            <button type="button" key={g.url} title={g.title} onClick={() => { use(g.url, ""); setGallery(null); }}
              className="rounded overflow-hidden border border-border hover:ring-2 hover:ring-primary"><img src={sameOrigin(g.url)} alt="" className="h-16 w-full object-cover" /></button>
          ))}
        </div>
      )}
      {p.image_url && p.image_layout !== "none" && <Input value={p.image_alt || ""} onChange={set("image_alt")} placeholder="Describe the picture (for screen readers and blocked images)" className="h-8 text-xs" />}
      {p.photo_url && <p className="text-[11px] text-muted-foreground">Changed where the picture goes? Press Remake picture so it's the right shape.</p>}
      {p.image_layout === "background" && <p className="text-[11px] text-muted-foreground">Text goes white over a darkened picture. Outlook on Windows shows dark blue instead of the picture.</p>}
    </div>
  );
}

function Editor({ promo, onSaved, onCancel }) {
  const [p, setP] = useState({ ...blank, ...promo });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setP((x) => ({ ...x, [k]: e?.target ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e }));
  const save = async () => {
    if (!p.name.trim() || !p.body_html.replace(/<[^>]+>/g, "").trim()) { setErr("Give it a name and a paragraph."); return; }
    setBusy(true); setErr("");
    try {
      const data = { name: p.name.trim(), headline: p.headline.trim(), body_html: p.body_html, button_label: p.button_label.trim(), button_url: p.button_url.trim(), audience: p.audience, is_active: !!p.is_active,
        image_url: p.image_url || "", image_layout: p.image_url ? (p.image_layout || "side") : "none", image_side: p.image_side || "right", image_alt: (p.image_alt || "").trim(),
        photo_url: p.photo_url || "", photo_query: (p.photo_query || "").trim(), photo_branded: p.photo_branded !== false, sort_order: p.sort_order ?? Date.now() / 1e9 };
      if (p.id) await base44.entities.CampaignPromo.update(p.id, data); else await base44.entities.CampaignPromo.create(data);
      onSaved();
    } catch (e) { setErr(e.message); setBusy(false); }
  };
  return (
    <div className="rounded-xl border border-primary/40 bg-card p-4 grid gap-4 lg:grid-cols-2">
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs text-muted-foreground space-y-1">Name (just for you)<Input value={p.name} onChange={set("name")} placeholder="e.g. Clean & Tidy" /></label>
          <label className="text-xs text-muted-foreground space-y-1">Who sees it
            <select value={p.audience} onChange={set("audience")} className="w-full h-9 rounded-md bg-background border border-input text-foreground text-sm px-2">
              {Object.entries(AUD).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
        </div>
        <label className="text-xs text-muted-foreground space-y-1 block">Headline<Input value={p.headline} onChange={set("headline")} placeholder="Is your PC running slowly?" /></label>
        <label className="text-xs text-muted-foreground space-y-1 block">Paragraph (HTML: &lt;p&gt;, &lt;strong&gt;)
          <textarea value={p.body_html} onChange={set("body_html")} rows={6} className="w-full rounded-md bg-background border border-input text-foreground text-sm p-2 font-mono" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs text-muted-foreground space-y-1">Button text<Input value={p.button_label} onChange={set("button_label")} placeholder="Book now" /></label>
          <label className="text-xs text-muted-foreground space-y-1">Button link<Input value={p.button_url} onChange={set("button_url")} placeholder="https://… or mailto:…" /></label>
        </div>
        <ImagePicker p={p} set={set} />
        <label className="flex items-center gap-2 text-sm text-foreground"><input type="checkbox" checked={!!p.is_active} onChange={set("is_active")} /> In rotation</label>
        {err && <p className="text-xs text-red-600">{err}</p>}
        <div className="flex gap-2">
          <Button size="sm" onClick={save} disabled={busy}>{busy ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Save className="h-3.5 w-3.5 mr-1" />}Save</Button>
          <Button size="sm" variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button>
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">How it looks at the end of an email</p>
        <Preview p={p} />
      </div>
    </div>
  );
}

export default function PromotionsTab() {
  const [list, setList] = useState(null);
  const [editing, setEditing] = useState(null);
  const [making, setMaking] = useState("");
  const company = useCompany();
  // For every promo: find a free web photo from its search words (or name) and make its picture.
  // onlyMissing: just those without a photo yet.
  const makeAll = async (onlyMissing) => {
    const todo = list.filter((p) => !onlyMissing || !p.image_url || !p.photo_url);
    for (let i = 0; i < todo.length; i++) {
      const p = todo[i];
      setMaking(`${i + 1} of ${todo.length}…`);
      try {
        const layout = p.image_layout && p.image_layout !== "none" ? p.image_layout : "side";
        // A photo already chosen is kept; otherwise the first stock photo for its search words.
        let photo = p.photo_url || "";
        if (!photo || !onlyMissing) {
          const found = await searchPhotos(p.photo_query || p.name, layout);
          photo = found.length ? await importPhoto(found[0]) : photo;
        }
        const url = await pictureFrom(p, layout, company.company_logo_url, photo, p.photo_branded);
        await base44.entities.CampaignPromo.update(p.id, { image_url: url, photo_url: photo, image_layout: layout, image_side: p.image_side || (i % 2 ? "left" : "right"), image_alt: p.image_alt || p.name });
      } catch { /* carry on with the rest */ }
    }
    setMaking(""); load();
  };
  const load = () => base44.entities.CampaignPromo.list("sort_order", 200).then(setList).catch(() => setList([]));
  useEffect(() => { load(); }, []);

  const move = async (i, dir) => {
    const a = list[i], b = list[i + dir];
    if (!a || !b) return;
    await Promise.all([base44.entities.CampaignPromo.update(a.id, { sort_order: b.sort_order ?? i + dir }), base44.entities.CampaignPromo.update(b.id, { sort_order: a.sort_order ?? i })]);
    load();
  };
  const toggle = async (p) => { await base44.entities.CampaignPromo.update(p.id, { is_active: !p.is_active }); load(); };
  const remove = async (p) => { if (confirm(`Delete the "${p.name}" promotion?`)) { await base44.entities.CampaignPromo.delete(p.id); load(); } };

  if (!list) return <div className="text-center py-12 text-muted-foreground">Loading…</div>;
  const active = list.filter((p) => p.is_active).length;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-card p-4 flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 max-w-2xl">
          <p className="font-semibold text-foreground flex items-center gap-2"><Megaphone className="h-4 w-4 text-primary" /> Service promotions</p>
          <p className="text-sm text-muted-foreground">One of these goes at the end of every newsletter, just above your signature. They take turns: each client gets the one they've seen least recently, so nobody sees the same offer twice in a row. Business-only and home-only ones go to the right clients. Ticket follow-ups and feedback requests don't get one.</p>
          <p className="text-xs text-muted-foreground">{active} of {list.length} in rotation.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {list.length > 0 && (
            <Button size="sm" variant="outline" onClick={() => makeAll(list.some((p) => !p.image_url || !p.photo_url))} disabled={!!making}
              title="Searches free web photos using each promotion's search words, then adds the logo and name">
              {making ? <><Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />Making {making}</> : <><Wand2 className="h-3.5 w-3.5 mr-1" />{list.some((p) => !p.image_url || !p.photo_url) ? `Make pictures for ${list.filter((p) => !p.image_url || !p.photo_url).length} without a photo` : "Find new photos for all"}</>}
            </Button>
          )}
          {!editing && <Button size="sm" onClick={() => setEditing({})}><Plus className="h-3.5 w-3.5 mr-1" />New promotion</Button>}
        </div>
      </div>

      {editing && !editing.id && <Editor promo={editing} onSaved={() => { setEditing(null); load(); }} onCancel={() => setEditing(null)} />}

      {list.map((p, i) => editing?.id === p.id ? (
        <Editor key={p.id} promo={p} onSaved={() => { setEditing(null); load(); }} onCancel={() => setEditing(null)} />
      ) : (
        <div key={p.id} className={`rounded-xl border border-border bg-card p-4 grid gap-4 lg:grid-cols-[1fr_1.3fr] ${p.is_active ? "" : "opacity-60"}`}>
          <div className="space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-semibold text-foreground">{p.name}</p>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground">{AUD[p.audience || "all"]}</span>
              {!p.is_active && <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700">Paused</span>}
            </div>
            <p className="text-xs text-muted-foreground">Shown {p.use_count || 0} time{p.use_count === 1 ? "" : "s"}{p.last_used_at ? `, last ${new Date(p.last_used_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}</p>
            {p.button_url && <p className="text-xs text-muted-foreground truncate">Button: {p.button_label} → {p.button_url}</p>}
            <div className="flex gap-1 flex-wrap pt-1">
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setEditing(p)}>Edit</Button>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => toggle(p)}>{p.is_active ? <><EyeOff className="h-3 w-3 mr-1" />Pause</> : <><Eye className="h-3 w-3 mr-1" />Use</>}</Button>
              <Button size="icon" variant="ghost" className="h-7 w-7" disabled={i === 0} onClick={() => move(i, -1)} title="Move up"><ArrowUp className="h-3.5 w-3.5" /></Button>
              <Button size="icon" variant="ghost" className="h-7 w-7" disabled={i === list.length - 1} onClick={() => move(i, 1)} title="Move down"><ArrowDown className="h-3.5 w-3.5" /></Button>
              <Button size="icon" variant="ghost" className="h-7 w-7 text-red-500" onClick={() => remove(p)} title="Delete"><Trash2 className="h-3.5 w-3.5" /></Button>
            </div>
          </div>
          <Preview p={p} />
        </div>
      ))}
    </div>
  );
}

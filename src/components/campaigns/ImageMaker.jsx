import { useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Search, Upload, Loader2, Save, ImageOff, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCompany } from "@/lib/company";

export const SIZES = [
  { key: "email_url", label: "Email header", w: 1200, h: 400 },
  { key: "linkedin_url", label: "LinkedIn", w: 1200, h: 627 },
  { key: "facebook_url", label: "Facebook", w: 1080, h: 1080 },
];
const COLORS = ["#0b63f4", "#0f172a", "#047857", "#7c3aed", "#b91c1c", "#c2410c"];

// Files on the portal host are the same files as on this host; load them from here so the canvas isn't tainted.
const sameOrigin = (url) => {
  try { const u = new URL(url, window.location.origin); return u.pathname.startsWith("/files/") ? window.location.origin + u.pathname : url; } catch { return url; }
};

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = sameOrigin(src);
  });
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(v * f))));
  return `rgb(${c.join(",")})`;
}
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

function wrap(ctx, text, maxW) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = []; let line = "";
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

const FONT = `"Inter", "Segoe UI", "Helvetica Neue", Arial, sans-serif`;

/** Draw one branded graphic. */
export function drawGraphic(canvas, { w, h }, { photo, logo, headline, subhead, color = "#0b63f4", website }) {
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  const square = w / h < 1.4;
  const pad = Math.round(Math.min(w, h) * (square ? 0.07 : 0.08));

  // Background: photo with a brand-coloured fade, or a plain brand gradient.
  if (photo) {
    const s = Math.max(w / photo.width, h / photo.height);
    const pw = photo.width * s, ph = photo.height * s;
    ctx.drawImage(photo, (w - pw) / 2, (h - ph) / 2, pw, ph);
    const g = square ? ctx.createLinearGradient(0, h, 0, 0) : ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, rgba(color, 0.95)); g.addColorStop(square ? 0.55 : 0.5, rgba(color, 0.75)); g.addColorStop(1, rgba(color, 0.05));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  } else {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, color); g.addColorStop(1, shade(color, 0.55));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.beginPath(); ctx.arc(w * 0.92, h * 0.15, Math.max(w, h) * 0.35, 0, Math.PI * 2); ctx.fill();
  }

  // Logo on a white plate, top left.
  if (logo) {
    const lh = Math.round(Math.min(h * (square ? 0.085 : 0.14), 96));
    const lw = Math.min(logo.width * (lh / logo.height), w * 0.4);
    const p = Math.round(lh * 0.28);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.roundRect(pad, pad, lw + p * 2, lh + p * 2, p); ctx.fill();
    ctx.drawImage(logo, pad + p, pad + p, lw, lh);
  }

  // Headline and subheading, bottom left (square) or vertically centred (wide).
  const maxW = w * (square ? 0.86 : 0.6);
  let size = Math.round(square ? w * 0.085 : h * 0.13);
  let lines;
  for (;;) {
    ctx.font = `800 ${size}px ${FONT}`;
    lines = wrap(ctx, headline, maxW);
    if (lines.length <= 3 || size < 20) break;
    size -= 2;
  }
  const subSize = Math.round(size * 0.46);
  ctx.font = `500 ${subSize}px ${FONT}`;
  const subLines = subhead ? wrap(ctx, subhead, maxW).slice(0, 2) : [];
  const lineH = size * 1.12, subH = subSize * 1.35;
  const blockH = lines.length * lineH + (subLines.length ? subSize * 0.6 + subLines.length * subH : 0);
  const footer = website ? Math.round(subSize * 0.8) : 0;
  let y = square ? h - pad - footer * 2 - blockH : Math.max(pad * 2.2 + (logo ? h * 0.14 : 0), (h - blockH) / 2 + (logo ? h * 0.05 : 0));
  ctx.fillStyle = "#ffffff"; ctx.textBaseline = "top";
  ctx.shadowColor = "rgba(0,0,0,0.25)"; ctx.shadowBlur = size * 0.15;
  ctx.font = `800 ${size}px ${FONT}`;
  for (const l of lines) { ctx.fillText(l, pad, y); y += lineH; }
  if (subLines.length) {
    y += subSize * 0.6;
    ctx.font = `500 ${subSize}px ${FONT}`; ctx.fillStyle = "rgba(255,255,255,0.9)";
    for (const l of subLines) { ctx.fillText(l, pad, y); y += subH; }
  }
  ctx.shadowBlur = 0;
  if (website) {
    ctx.font = `600 ${footer}px ${FONT}`; ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillText(String(website).replace(/^https?:\/\//, "").replace(/\/$/, ""), pad, h - pad - footer);
  }
}

export default function ImageMaker({ image = {}, images = {}, onChange, onImagesSaved, disabled }) {
  const company = useCompany();
  const canvases = useRef({});
  const [photoImg, setPhotoImg] = useState(null);
  const [logoImg, setLogoImg] = useState(null);
  const [query, setQuery] = useState(image.photo_query || "");
  const [photos, setPhotos] = useState(null);
  const [searching, setSearching] = useState(false);
  const [noPexels, setNoPexels] = useState(false);
  const [busy, setBusy] = useState("");
  const [dirty, setDirty] = useState(false);

  const set = (k, v) => { onChange({ ...image, [k]: v }); setDirty(true); };

  useEffect(() => { loadImage(company?.company_logo_url).then(setLogoImg); }, [company?.company_logo_url]);
  useEffect(() => { loadImage(image.photo_url).then(setPhotoImg); }, [image.photo_url]);

  useEffect(() => {
    const opts = { photo: image.layout === "plain" ? null : photoImg, logo: logoImg, headline: image.headline || "", subhead: image.subhead || "", color: image.color || "#0b63f4", website: company?.website_url || company?.company_website };
    for (const s of SIZES) if (canvases.current[s.key]) drawGraphic(canvases.current[s.key], s, opts);
  }, [photoImg, logoImg, image.headline, image.subhead, image.color, image.layout, company]);

  const search = async () => {
    setSearching(true);
    const r = await base44.functions.invoke("campaignPost", { action: "photos", query });
    setSearching(false);
    if (r.data?.configured === false) { setNoPexels(true); setPhotos([]); return; }
    setPhotos(r.data?.photos || []);
  };

  const pick = async (ph) => {
    setBusy("Copying photo…");
    try {
      const r = await base44.functions.invoke("campaignPost", { action: "import_photo", url: ph.full });
      if (r.data?.file_url) { onChange({ ...image, photo_url: r.data.file_url, photo_credit: ph.photographer, layout: "photo" }); setDirty(true); }
    } finally { setBusy(""); }
  };

  const upload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy("Uploading…");
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      onChange({ ...image, photo_url: file_url, photo_credit: "", layout: "photo" }); setDirty(true);
    } finally { setBusy(""); e.target.value = ""; }
  };

  const save = async () => {
    setBusy("Saving images…");
    try {
      const out = {};
      const stamp = Date.now().toString(36);
      for (const s of SIZES) {
        const blob = await new Promise(r => canvases.current[s.key].toBlob(r, "image/png"));
        const file = new File([blob], `${s.key.replace("_url", "")}-${stamp}.png`, { type: "image/png" });
        out[s.key] = (await base44.integrations.Core.UploadFile({ file })).file_url;
      }
      await onImagesSaved(out);
      setDirty(false);
    } finally { setBusy(""); }
  };

  const savedFor = (k) => images?.[k];

  return (
    <div className="grid lg:grid-cols-[320px_1fr] gap-5">
      <div className="space-y-4">
        <div>
          <label className="text-xs font-medium text-muted-foreground mb-1 block">Headline</label>
          <Input value={image.headline || ""} disabled={disabled} onChange={e => set("headline", e.target.value)} />
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground mb-1 block">Subheading</label>
          <Input value={image.subhead || ""} disabled={disabled} onChange={e => set("subhead", e.target.value)} />
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Colour</label>
          <div className="flex gap-2 items-center">
            {COLORS.map(c => (
              <button key={c} type="button" disabled={disabled} onClick={() => set("color", c)} title={c}
                className={`h-7 w-7 rounded-full border-2 ${image.color === c ? "border-foreground" : "border-transparent"}`} style={{ background: c }} />
            ))}
            <input type="color" disabled={disabled} value={image.color || "#0b63f4"} onChange={e => set("color", e.target.value)} className="h-7 w-9 rounded border border-border bg-transparent" />
          </div>
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Background</label>
          <div className="flex gap-1 bg-muted rounded-md p-0.5 w-fit">
            {[["photo", "Photo"], ["plain", "Plain colour"]].map(([k, l]) => (
              <button key={k} disabled={disabled} onClick={() => set("layout", k)}
                className={`px-3 py-1.5 text-xs rounded ${(image.layout || "photo") === k ? "bg-background shadow-sm font-medium" : "text-muted-foreground"}`}>{l}</button>
            ))}
          </div>
        </div>

        {(image.layout || "photo") === "photo" && (
          <div className="space-y-2">
            <div className="flex gap-2">
              <Input value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => e.key === "Enter" && search()} placeholder="Search free stock photos" disabled={disabled} />
              <Button size="sm" variant="outline" onClick={search} disabled={disabled || searching}>{searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}</Button>
            </div>
            {noPexels && <p className="text-xs text-muted-foreground">Photo search needs a free Pexels API key (PEXELS_API_KEY). Until then, upload your own photo.</p>}
            {photos?.length > 0 && (
              <div className="grid grid-cols-3 gap-1.5 max-h-56 overflow-y-auto">
                {photos.map(ph => (
                  <button key={ph.id} onClick={() => pick(ph)} disabled={disabled || !!busy} title={`Photo by ${ph.photographer} on Pexels`} className="aspect-video overflow-hidden rounded hover:ring-2 ring-primary">
                    <img src={ph.thumb} alt={ph.alt || ""} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
            <label className={`flex items-center gap-2 text-xs text-primary ${disabled ? "opacity-50" : "cursor-pointer hover:underline"}`}>
              <Upload className="h-3.5 w-3.5" /> Upload a photo
              <input type="file" accept="image/*" className="hidden" disabled={disabled} onChange={upload} />
            </label>
            {image.photo_credit && <p className="text-[11px] text-muted-foreground">Photo: {image.photo_credit} / Pexels</p>}
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          <Button size="sm" className="gap-1.5" onClick={save} disabled={disabled || !!busy || !image.headline}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} {busy || "Save images"}
          </Button>
          {dirty && savedFor("email_url") && <span className="text-xs text-amber-600">Changed since last save</span>}
        </div>
        {!savedFor("email_url") && <p className="text-xs text-muted-foreground">Save the images to use them in the email and posts.</p>}
      </div>

      <div className="space-y-4 min-w-0">
        {SIZES.map(s => (
          <div key={s.key}>
            <div className="flex items-center justify-between mb-1">
              <p className="text-xs font-medium text-muted-foreground">{s.label} · {s.w}×{s.h}</p>
              {savedFor(s.key) ? (
                <a href={savedFor(s.key)} download target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline flex items-center gap-1"><Download className="h-3 w-3" /> Saved image</a>
              ) : <span className="text-xs text-muted-foreground flex items-center gap-1"><ImageOff className="h-3 w-3" /> not saved</span>}
            </div>
            <canvas ref={el => { canvases.current[s.key] = el; }} className="rounded-lg border border-border w-full h-auto" style={{ maxWidth: s.w === s.h ? 420 : "100%" }} />
          </div>
        ))}
      </div>
    </div>
  );
}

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

/** Settings that can differ per size. */
export const ADJUST_DEFAULTS = { text_scale: 1, text_position: "auto", text_width: 0, photo_x: 50, photo_y: 50, overlay: 0.75, photo_zoom: 0 };

// A photo is never blown up more than this in "Auto"; beyond it, it's drawn smaller with blended edges.
const MAX_UPSCALE = 1.6;

/** How the photo is scaled: photo_zoom 0 = auto, otherwise a % of "just fills the image". */
export function photoScale(photo, w, h, zoom) {
  const cover = Math.max(w / photo.width, h / photo.height);
  if (zoom) return cover * (zoom / 100);
  return Math.min(cover, Math.max(MAX_UPSCALE, Math.min(w / photo.width, h / photo.height)));
}

/** Draw the photo; wherever it doesn't reach the edges, a soft blurred copy of it fills in and the photo's edges fade into it. */
function drawPhoto(ctx, photo, w, h, adj) {
  const scale = photoScale(photo, w, h, adj.photo_zoom);
  const pw = photo.width * scale, ph = photo.height * scale;
  const x = (w - pw) * (adj.photo_x / 100), y = (h - ph) * (adj.photo_y / 100);
  const gaps = x > 0.5 || y > 0.5 || x + pw < w - 0.5 || y + ph < h - 0.5;

  if (gaps) {
    // Backdrop: the photo at the same place, with its edge colours stretched out to the borders,
    // drawn tiny and enlarged in two steps so it comes out soft (works in every browser).
    const k = 1 / 24;
    const tw = Math.max(8, Math.round(w * k)), th = Math.max(8, Math.round(h * k));
    const tiny = document.createElement("canvas"); tiny.width = tw; tiny.height = th;
    const tc = tiny.getContext("2d");
    const tx = x * k, ty = y * k, tpw = Math.max(1, pw * k), tph = Math.max(1, ph * k);
    tc.drawImage(photo, tx, ty, tpw, tph);
    const L = Math.max(0, Math.floor(tx)), R = Math.min(tw, Math.ceil(tx + tpw)), T = Math.max(0, Math.floor(ty)), B = Math.min(th, Math.ceil(ty + tph));
    // Sample one pixel inside the photo's edge (the edge pixel itself is part-transparent) and cover the edge pixel too.
    const c1 = Math.min(tw - 1, L + 1), c2 = Math.max(0, R - 2), r1 = Math.min(th - 1, T + 1), r2 = Math.max(0, B - 2);
    if (L > 0) tc.drawImage(tiny, c1, T, 1, B - T, 0, T, L + 1, B - T);
    if (R < tw) tc.drawImage(tiny, c2, T, 1, B - T, R - 1, T, tw - R + 1, B - T);
    if (T > 0) tc.drawImage(tiny, 0, r1, tw, 1, 0, 0, tw, T + 1);
    if (B < th) tc.drawImage(tiny, 0, r2, tw, 1, 0, B - 1, tw, th - B + 1);
    const mid = document.createElement("canvas"); mid.width = tw * 4; mid.height = th * 4;
    const mc = mid.getContext("2d"); mc.imageSmoothingEnabled = true; mc.imageSmoothingQuality = "high";
    mc.drawImage(tiny, 0, 0, mid.width, mid.height);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.drawImage(mid, 0, 0, w, h);

    // The sharp photo with feathered edges where they fall inside the image.
    const off = document.createElement("canvas"); off.width = Math.ceil(pw); off.height = Math.ceil(ph);
    const oc = off.getContext("2d");
    oc.drawImage(photo, 0, 0, pw, ph);
    const f = Math.round(Math.min(pw, ph) * 0.18);
    oc.globalCompositeOperation = "destination-in";
    const fx = (inside) => (inside ? f / pw : 0);
    const gx = oc.createLinearGradient(0, 0, pw, 0);
    gx.addColorStop(0, x > 0.5 ? "rgba(0,0,0,0)" : "#000"); gx.addColorStop(fx(x > 0.5), "#000");
    gx.addColorStop(1 - fx(x + pw < w - 0.5), "#000"); gx.addColorStop(1, x + pw < w - 0.5 ? "rgba(0,0,0,0)" : "#000");
    oc.fillStyle = gx; oc.fillRect(0, 0, pw, ph);
    const gy = oc.createLinearGradient(0, 0, 0, ph);
    gy.addColorStop(0, y > 0.5 ? "rgba(0,0,0,0)" : "#000"); gy.addColorStop(fx(y > 0.5) * pw / ph, "#000");
    gy.addColorStop(1 - fx(y + ph < h - 0.5) * pw / ph, "#000"); gy.addColorStop(1, y + ph < h - 0.5 ? "rgba(0,0,0,0)" : "#000");
    oc.fillStyle = gy; oc.fillRect(0, 0, pw, ph);
    ctx.drawImage(off, x, y);
  } else {
    ctx.drawImage(photo, x, y, pw, ph);
  }
}

/** Draw one branded graphic. Text is fitted into the space between the logo and the footer line, so nothing overlaps. */
export function drawGraphic(canvas, { w, h }, o) {
  const { photo, logo, headline, subhead, color = "#0b63f4", website } = o;
  const adj = { ...ADJUST_DEFAULTS, ...o.adjust };
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  const square = w / h < 1.4;
  const pad = Math.round(Math.min(w, h) * (square ? 0.07 : 0.08));

  // Background: photo (cropped around the chosen focus point) with a brand-coloured fade, or a plain gradient.
  if (photo) {
    drawPhoto(ctx, photo, w, h, adj);
    const k = Math.max(0, Math.min(1, adj.overlay));
    const g = square ? ctx.createLinearGradient(0, h, 0, 0) : ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, rgba(color, Math.min(1, k + 0.2))); g.addColorStop(square ? 0.55 : 0.5, rgba(color, k)); g.addColorStop(1, rgba(color, k * 0.07));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  } else {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, color); g.addColorStop(1, shade(color, 0.55));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.beginPath(); ctx.arc(w * 0.92, h * 0.15, Math.max(w, h) * 0.35, 0, Math.PI * 2); ctx.fill();
  }

  // Logo on a white plate, top left.
  let top = pad;
  if (logo) {
    const lh = Math.round(Math.min(h * (square ? 0.085 : 0.12), 96));
    const lw = Math.min(logo.width * (lh / logo.height), w * 0.4);
    const p = Math.round(lh * 0.28);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.roundRect(pad, pad, lw + p * 2, lh + p * 2, p); ctx.fill();
    ctx.drawImage(logo, pad + p, pad + p, lw, lh);
    top = pad + lh + p * 2 + Math.round(h * 0.05);
  }

  // Footer line (website), bottom left.
  const footer = website ? Math.round(Math.min(w, h) * (square ? 0.03 : 0.045)) : 0;
  const bottom = h - pad - (footer ? footer + Math.round(footer * 1.2) : 0);
  if (website) {
    ctx.font = `600 ${footer}px ${FONT}`; ctx.fillStyle = "rgba(255,255,255,0.85)"; ctx.textBaseline = "top";
    ctx.fillText(String(website).replace(/^https?:\/\//, "").replace(/\/$/, ""), pad, h - pad - footer);
  }

  // Headline + subheading: shrink until they fit the box between logo and footer.
  const maxW = w * (adj.text_width ? adj.text_width / 100 : (square ? 0.86 : 0.62));
  const room = Math.max(40, bottom - top);
  let size = Math.round((square ? w * 0.085 : h * 0.13) * adj.text_scale);
  let lines = [], subLines = [], subSize = 0, lineH = 0, subH = 0, blockH = 0;
  for (;;) {
    ctx.font = `800 ${size}px ${FONT}`;
    lines = wrap(ctx, headline, maxW);
    subSize = Math.round(size * 0.46);
    ctx.font = `500 ${subSize}px ${FONT}`;
    subLines = subhead ? wrap(ctx, subhead, maxW) : [];
    lineH = size * 1.12; subH = subSize * 1.35;
    blockH = lines.length * lineH + (subLines.length ? subSize * 0.6 + subLines.length * subH : 0);
    if ((blockH <= room && lines.length <= 4 && subLines.length <= 3) || size <= 14) break;
    size -= 2;
  }
  const pos = adj.text_position === "auto" ? (square ? "bottom" : "middle") : adj.text_position;
  let y = pos === "top" ? top : pos === "bottom" ? bottom - blockH : top + (room - blockH) / 2;
  y = Math.max(top, Math.min(y, bottom - blockH));

  ctx.textBaseline = "top";
  ctx.shadowColor = "rgba(0,0,0,0.25)"; ctx.shadowBlur = size * 0.15;
  ctx.font = `800 ${size}px ${FONT}`; ctx.fillStyle = "#ffffff";
  for (const l of lines) { ctx.fillText(l, pad, y); y += lineH; }
  if (subLines.length) {
    y += subSize * 0.6;
    ctx.font = `500 ${subSize}px ${FONT}`; ctx.fillStyle = "rgba(255,255,255,0.9)";
    for (const l of subLines) { ctx.fillText(l, pad, y); y += subH; }
  }
  ctx.shadowBlur = 0;
}

function Slider({ label, value, min, max, step = 1, onChange, disabled, fmt = v => v }) {
  return (
    <div>
      <div className="flex justify-between text-xs text-muted-foreground mb-0.5"><span>{label}</span><span>{fmt(value)}</span></div>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={e => onChange(Number(e.target.value))} className="w-full accent-primary" />
    </div>
  );
}

export default function ImageMaker({ image = {}, images = {}, onChange, onImagesSaved, disabled, autoSave = false }) {
  const autoSaved = useRef(false);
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
  const [sizeKey, setSizeKey] = useState("linkedin_url");
  const adj = { ...ADJUST_DEFAULTS, ...(image.sizes?.[sizeKey] || {}) };
  const setAdj = (k, v) => set("sizes", { ...(image.sizes || {}), [sizeKey]: { ...(image.sizes?.[sizeKey] || {}), [k]: v } });
  const curSize = SIZES.find(x => x.key === sizeKey);
  const autoZoom = photoImg ? Math.round((photoScale(photoImg, curSize.w, curSize.h, 0) / Math.max(curSize.w / photoImg.width, curSize.h / photoImg.height)) * 100) : 100;
  const lowRes = !!photoImg && !adj.photo_zoom && autoZoom < 100;
  const resetAdj = () => { const n = { ...(image.sizes || {}) }; delete n[sizeKey]; set("sizes", n); };

  const set = (k, v) => { onChange({ ...image, [k]: v }); setDirty(true); };

  const [logoDone, setLogoDone] = useState(false);
  useEffect(() => { loadImage(company?.company_logo_url).then(i => { setLogoImg(i); setLogoDone(true); }); }, [company?.company_logo_url]);
  useEffect(() => { loadImage(image.photo_url).then(setPhotoImg); }, [image.photo_url]);

  useEffect(() => {
    const site = image.footer_text ?? (company?.website_url || company?.company_website || "");
    const opts = {
      photo: image.layout === "plain" ? null : photoImg, logo: image.show_logo === false ? null : logoImg,
      headline: image.headline || "", subhead: image.subhead || "", color: image.color || "#0b63f4",
      website: image.show_website === false ? "" : site,
    };
    for (const s of SIZES) if (canvases.current[s.key]) drawGraphic(canvases.current[s.key], s, { ...opts, adjust: image.sizes?.[s.key] });
  }, [photoImg, logoImg, JSON.stringify(image), company]);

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

  // A new post with no saved images: save the first render so the email has its header straight away.
  useEffect(() => {
    if (!autoSave || disabled || autoSaved.current || images?.email_url || !company) return;
    if (image.layout !== "plain" && image.photo_url && !photoImg) return;
    if (!logoDone) return;
    autoSaved.current = true;
    const t = setTimeout(() => { save().catch(() => { autoSaved.current = false; }); }, 800);
    return () => clearTimeout(t);
  }, [autoSave, disabled, images?.email_url, company, photoImg, logoDone, image.layout, image.photo_url]);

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
                  <button key={ph.id} onClick={() => pick(ph)} disabled={disabled || !!busy} title={ph.photographer ? `Photo by ${ph.photographer}` : (ph.alt || "")} className="aspect-video overflow-hidden rounded hover:ring-2 ring-primary">
                    <img src={ph.thumb} alt={ph.alt || ""} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
            <label className={`flex items-center gap-2 text-xs text-primary ${disabled ? "opacity-50" : "cursor-pointer hover:underline"}`}>
              <Upload className="h-3.5 w-3.5" /> Upload a photo
              <input type="file" accept="image/*" className="hidden" disabled={disabled} onChange={upload} />
            </label>
            {image.photo_credit && <p className="text-[11px] text-muted-foreground">Photo: {image.photo_credit}</p>}
          </div>
        )}

        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={disabled} checked={image.show_logo !== false} onChange={e => set("show_logo", e.target.checked)} /> Show logo</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={disabled} checked={image.show_website !== false} onChange={e => set("show_website", e.target.checked)} /> Show footer line</label>
          {image.show_website !== false && (
            <Input value={image.footer_text ?? (company?.company_website || "")} disabled={disabled} onChange={e => set("footer_text", e.target.value)} placeholder="e.g. netevo.co.uk · 07508 396656" className="h-8 text-sm" />
          )}
        </div>

        <div className="rounded-lg border border-border p-3 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-foreground">Adjust layout</p>
            <button onClick={resetAdj} disabled={disabled || !image.sizes?.[sizeKey]} className="text-xs text-muted-foreground hover:text-foreground disabled:opacity-40">Reset</button>
          </div>
          <div className="flex gap-1 bg-muted rounded-md p-0.5">
            {SIZES.map(sz => (
              <button key={sz.key} onClick={() => setSizeKey(sz.key)} className={`flex-1 px-2 py-1 text-xs rounded ${sizeKey === sz.key ? "bg-background shadow-sm font-medium" : "text-muted-foreground"}`}>
                {sz.label.replace(" header", "")}{image.sizes?.[sz.key] ? " •" : ""}
              </button>
            ))}
          </div>
          <Slider label="Text size" value={adj.text_scale} min={0.6} max={1.4} step={0.05} disabled={disabled} onChange={v => setAdj("text_scale", v)} fmt={v => `${Math.round(v * 100)}%`} />
          <Slider label="Text width" value={adj.text_width || (sizeKey === "facebook_url" ? 86 : 62)} min={40} max={90} disabled={disabled} onChange={v => setAdj("text_width", v)} fmt={v => `${v}%`} />
          <div>
            <p className="text-xs text-muted-foreground mb-1">Text position</p>
            <div className="flex gap-1 bg-muted rounded-md p-0.5">
              {[["auto", "Auto"], ["top", "Top"], ["middle", "Middle"], ["bottom", "Bottom"]].map(([k, l]) => (
                <button key={k} disabled={disabled} onClick={() => setAdj("text_position", k)} className={`flex-1 px-2 py-1 text-xs rounded ${adj.text_position === k ? "bg-background shadow-sm font-medium" : "text-muted-foreground"}`}>{l}</button>
              ))}
            </div>
          </div>
          {(image.layout || "photo") === "photo" && image.photo_url && (<>
            <div>
              <Slider label="Photo size" value={adj.photo_zoom || autoZoom} min={30} max={250} step={5} disabled={disabled}
                onChange={v => setAdj("photo_zoom", v)} fmt={v => adj.photo_zoom ? `${v}%` : `Auto (${v}%)`} />
              <div className="flex items-center justify-between">
                <p className="text-[11px] text-muted-foreground">100% just fills the image. Smaller shows more of the photo, with the edges blended in.</p>
                {adj.photo_zoom ? <button disabled={disabled} onClick={() => setAdj("photo_zoom", 0)} className="text-[11px] text-primary hover:underline whitespace-nowrap ml-2">Auto</button> : null}
              </div>
              {lowRes && <p className="text-[11px] text-amber-700 mt-1">This photo is small ({photoImg.width}×{photoImg.height}), so it would look blurry stretched to fill. It's been sized down with blended edges; a larger photo will look sharper.</p>}
            </div>
            <Slider label="Photo left / right" value={adj.photo_x} min={0} max={100} disabled={disabled} onChange={v => setAdj("photo_x", v)} fmt={v => `${v}%`} />
            <Slider label="Photo up / down" value={adj.photo_y} min={0} max={100} disabled={disabled} onChange={v => setAdj("photo_y", v)} fmt={v => `${v}%`} />
            <Slider label="Colour over photo" value={adj.overlay} min={0.2} max={0.95} step={0.05} disabled={disabled} onChange={v => setAdj("overlay", v)} fmt={v => `${Math.round(v * 100)}%`} />
          </>)}
          <p className="text-[11px] text-muted-foreground">Changes apply to the {SIZES.find(x => x.key === sizeKey).label} image only. Text shrinks automatically so it never covers the logo or footer.</p>
        </div>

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

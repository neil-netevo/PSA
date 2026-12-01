// Files kept with a ticket note (e.g. the full log from a Disk Recovery USB session).
// Private files open through a short-lived signed link; public ones by their URL.
import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { FileText, Loader2, ExternalLink } from "lucide-react";
import { isReadableText, openLogViewer } from "@/lib/logViewer";

const kb = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round((n || 0) / 1024))} KB`);

export default function NoteAttachments({ attachments }) {
  const [opening, setOpening] = useState(null);
  const [error, setError] = useState("");
  if (!Array.isArray(attachments) || attachments.length === 0) return null;

  const open = async (a, i) => {
    setError("");
    if (a.url) { window.open(a.url, "_blank", "noopener"); return; }
    // Logs and other text files open as a formatted page.
    if (a.file_uri && isReadableText(a.name)) { openLogViewer({ file_uri: a.file_uri, name: a.name }); return; }
    const win = window.open("", "_blank"); // open now so pop-up blockers allow it
    setOpening(i);
    try {
      const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({ file_uri: a.file_uri, expires_in: 300 });
      if (win) win.location.href = signed_url; else window.open(signed_url, "_blank", "noopener");
    } catch (e) {
      if (win) win.close();
      setError(e?.message || "Could not open the file");
    } finally {
      setOpening(null);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {attachments.map((a, i) => (
        <button key={`${a.file_uri || a.url}-${i}`} type="button" onClick={() => open(a, i)}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2 py-1 text-xs hover:bg-muted transition-colors"
          title="Open in a new tab">
          {opening === i ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5 text-muted-foreground" />}
          <span className="font-medium">{a.name || "Attachment"}</span>
          {a.size ? <span className="text-muted-foreground">{kb(a.size)}</span> : null}
          <ExternalLink className="h-3 w-3 text-muted-foreground" />
        </button>
      ))}
      {error && <span className="text-xs text-red-500">{error}</span>}
    </div>
  );
}

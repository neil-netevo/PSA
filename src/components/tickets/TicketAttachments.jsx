import { useState, useRef, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { Paperclip, Upload, Trash2, Download, Mail, Loader2, File, Image, FileText, X, Send, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";

function fileIcon(name) {
  const ext = name?.split(".").pop()?.toLowerCase();
  if (["jpg","jpeg","png","gif","webp","svg"].includes(ext)) return <Image className="h-4 w-4 text-blue-400" />;
  if (["pdf"].includes(ext)) return <FileText className="h-4 w-4 text-red-400" />;
  return <File className="h-4 w-4 text-muted-foreground" />;
}

function isImage(name) {
  const ext = name?.split(".").pop()?.toLowerCase();
  return ["jpg","jpeg","png","gif","webp"].includes(ext);
}

function formatBytes(bytes) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/* ── Email Send Modal ── */
function SendEmailModal({ attachments, ticket, client, onClose }) {
  const [to, setTo] = useState(client?.email || "");
  const [subject, setSubject] = useState(`Re: Ticket ${ticket?.ticket_number || ""} - ${ticket?.title || ""}`);
  const [body, setBody] = useState("Please find the attached files.\n\nKind regards");
  const [selected, setSelected] = useState(attachments.map(a => a.url));
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);

  const toggle = (url) => setSelected(s => s.includes(url) ? s.filter(u => u !== url) : [...s, url]);

  const send = async () => {
    if (!to.trim()) return;
    setSending(true);
    const r = await base44.functions.invoke("sendTicketEmail", {
      to: to.trim(),
      subject,
      body,
      ticket_id: ticket?.id,
      attachment_urls: selected,
    }).catch(e => ({ data: { error: e.message } }));
    setResult(r.data);
    setSending(false);
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-lg shadow-2xl">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h3 className="font-semibold text-foreground text-sm flex items-center gap-2"><Mail className="h-4 w-4 text-purple-500" /> Send Files by Email</h3>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-4 space-y-3">
          {result ? (
            <div className={`rounded-lg p-4 text-sm ${result.success ? "bg-green-50 text-green-700 border border-green-200 dark:bg-green-900/20 dark:text-green-400 dark:border-green-700" : "bg-red-50 text-red-700 border border-red-200 dark:bg-red-900/20 dark:text-red-400 dark:border-red-700"}`}>
              {result.success ? "✓ Email sent successfully!" : `✗ Failed: ${result.error}`}
            </div>
          ) : (
            <>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">To</label>
                <input value={to} onChange={e => setTo(e.target.value)} placeholder="recipient@email.com"
                  className="w-full bg-background border border-input text-foreground text-sm rounded-md px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Subject</label>
                <input value={subject} onChange={e => setSubject(e.target.value)}
                  className="w-full bg-background border border-input text-foreground text-sm rounded-md px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Message</label>
                <textarea value={body} onChange={e => setBody(e.target.value)} rows={3}
                  className="w-full bg-background border border-input text-foreground text-sm rounded-md px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-2 block">Attachments to include</label>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {attachments.map(a => (
                    <label key={a.url} className="flex items-center gap-2 p-2 rounded-md border border-border hover:bg-muted cursor-pointer">
                      <input type="checkbox" checked={selected.includes(a.url)} onChange={() => toggle(a.url)} className="rounded" />
                      {fileIcon(a.name)}
                      <span className="text-xs text-foreground flex-1 truncate">{a.name}</span>
                      {a.size && <span className="text-xs text-muted-foreground">{formatBytes(a.size)}</span>}
                    </label>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
        <div className="flex justify-end gap-2 p-4 border-t border-border">
          <Button variant="outline" size="sm" onClick={onClose}>Close</Button>
          {!result && (
            <Button size="sm" onClick={send} disabled={sending || !to.trim() || selected.length === 0}
              className="bg-purple-600 hover:bg-purple-700 gap-1.5">
              {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {sending ? "Sending..." : `Send (${selected.length} file${selected.length !== 1 ? "s" : ""})`}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── Main Attachments Component ── */
export default function TicketAttachments({ ticket, onChange }) {
  const attachments = ticket?.file_attachments || [];
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [client, setClient] = useState(null);
  const fileRef = useRef(null);

  // Lazy-load client for email defaults
  const loadClient = useCallback(async () => {
    if (!client && ticket?.client_id) {
      const clients = await base44.entities.Client.filter({ id: ticket.client_id }).catch(() => []);
      setClient(clients[0] || null);
    }
  }, [client, ticket?.client_id]);

  const uploadFiles = async (files) => {
    if (!files?.length) return;
    setUploading(true);
    const uploaded = [];
    for (const file of Array.from(files)) {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      uploaded.push({ name: file.name, url: file_url, size: file.size, uploaded_at: new Date().toISOString() });
    }
    const updated = [...attachments, ...uploaded];
    onChange(updated);
    await base44.entities.Ticket.update(ticket.id, { file_attachments: updated });
    setUploading(false);
  };

  const remove = async (url) => {
    const updated = attachments.filter(a => a.url !== url);
    onChange(updated);
    await base44.entities.Ticket.update(ticket.id, { file_attachments: updated });
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    uploadFiles(e.dataTransfer.files);
  };

  const handleDragOver = (e) => { e.preventDefault(); setDragging(true); };
  const handleDragLeave = () => setDragging(false);

  return (
    <div className="space-y-3">
      {/* Drop zone */}
      <div
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={() => !uploading && fileRef.current?.click()}
        className={`border-2 border-dashed rounded-lg px-4 py-5 text-center cursor-pointer transition-colors ${
          dragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-muted/40"
        }`}
      >
        <input ref={fileRef} type="file" multiple className="hidden" onChange={e => uploadFiles(e.target.files)} />
        {uploading ? (
          <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Uploading...
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1">
            <Upload className="h-5 w-5 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Drop files here or <span className="text-primary font-medium">click to browse</span></p>
            <p className="text-xs text-muted-foreground">Any file type supported</p>
          </div>
        )}
      </div>

      {/* File list */}
      {attachments.length > 0 && (
        <div className="space-y-1.5">
          {attachments.map(file => (
            <div key={file.url} className="flex items-center gap-2 p-2 rounded-lg border border-border bg-card hover:bg-muted/40 group">
              <div className="flex-shrink-0">{fileIcon(file.name)}</div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-foreground truncate">{file.name}</p>
                {file.size && <p className="text-[10px] text-muted-foreground">{formatBytes(file.size)}</p>}
              </div>
              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                {isImage(file.name) && (
                  <button onClick={() => setPreviewUrl(file.url)} title="Preview"
                    className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-colors">
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                )}
                <a href={file.url} download={file.name} target="_blank" rel="noreferrer" title="Download"
                  className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-colors">
                  <Download className="h-3.5 w-3.5" />
                </a>
                <button onClick={() => remove(file.url)} title="Remove"
                  className="p-1 rounded hover:bg-red-50 dark:hover:bg-red-900/20 text-muted-foreground hover:text-red-500 transition-colors">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Actions */}
      {attachments.length > 0 && (
        <Button size="sm" variant="outline" className="gap-1.5 text-xs h-7 border-purple-400 text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-900/20"
          onClick={async () => { await loadClient(); setShowEmailModal(true); }}>
          <Mail className="h-3.5 w-3.5" /> Email Files to Client
        </Button>
      )}

      {/* Image preview */}
      {previewUrl && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4" onClick={() => setPreviewUrl(null)}>
          <div className="relative max-w-4xl max-h-full" onClick={e => e.stopPropagation()}>
            <button onClick={() => setPreviewUrl(null)} className="absolute -top-3 -right-3 bg-white dark:bg-slate-800 rounded-full p-1 text-foreground shadow-lg z-10">
              <X className="h-4 w-4" />
            </button>
            <img src={previewUrl} alt="Preview" className="max-w-full max-h-[80vh] rounded-lg object-contain shadow-2xl" />
          </div>
        </div>
      )}

      {showEmailModal && (
        <SendEmailModal
          attachments={attachments}
          ticket={ticket}
          client={client}
          onClose={() => setShowEmailModal(false)}
        />
      )}
    </div>
  );
}
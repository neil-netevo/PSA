import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { Lock, Globe, Plus, Trash2, Mail, ChevronDown, ChevronUp, Image as ImageIcon, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import ReactQuill from "react-quill";
import { ticketWindowStore } from "@/lib/ticketWindowStore";
import { useWorkflowStatuses } from "@/hooks/useWorkflowStatuses";

function isHtmlEmail(content, noteType) {
  if (!content) return false;
  if (noteType === 'email' || noteType === 'inbound_email') return true;
  const lower = content.toLowerCase();
  return lower.includes('<style') || lower.includes('<!doctype') || lower.includes('<html') || lower.includes('<head') ||
    lower.includes('<div') || lower.includes('<p>') || lower.includes('<p ') || lower.includes('<table') ||
    lower.includes('<span') || lower.includes('<br') || lower.includes('<ul') || lower.includes('<ol') ||
    lower.includes('<h1') || lower.includes('<h2') || lower.includes('<h3') || lower.includes('<img') ||
    lower.includes('<a ') || lower.includes('<font') || lower.includes('<td') || lower.includes('<tr') ||
    lower.includes('<script') || lower.includes('<svg') || lower.includes('<iframe') || lower.includes('<object');
}

function escapeHtmlForText(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function InboundEmailViewer({ content }) {
  const [expanded, setExpanded] = useState(false);
  const iframeRef = useRef(null);
  const [iframeHeight, setIframeHeight] = useState(400);

  // Strip the "📧 Inbound Email from ... \nSubject: ...\n\n" preamble our system adds
  const stripPreamble = (raw) => {
    // Remove leading emoji header line(s) up to the first blank line after Subject:
    return raw.replace(/^[\s\S]*?Subject:[^\n]*\n\n?/, '').trim();
  };

  // Decode HTML entities to get actual HTML or plain text
  const bodyContent = stripPreamble(content)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, '\u00a0');

  // Does it contain real HTML markup?
  const hasRealHtml = /<(html|body|div|table|style|head|p|span|br|td|tr)[^>]*>/i.test(bodyContent);

  useEffect(() => {
    if (!hasRealHtml) return;
    const iframe = iframeRef.current;
    if (!iframe) return;
    // Write into srcdoc via blob URL so sandbox works cleanly
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) return;
    doc.open();
    doc.write(bodyContent);
    doc.close();
    const resize = () => {
      try { setIframeHeight((doc.documentElement?.scrollHeight || doc.body?.scrollHeight || 400) + 30); } catch {}
    };
    setTimeout(resize, 400);
    iframe.onload = resize;
  }, [bodyContent, hasRealHtml]);

  return (
    <div className="rounded-md border border-slate-600 overflow-hidden">
      <div className="flex items-center justify-between bg-slate-700/50 px-3 py-1.5">
        <span className="flex items-center gap-1.5 text-xs text-blue-400"><Mail className="h-3 w-3" /> Inbound Email</span>
        <button onClick={() => setExpanded(e => !e)} className="flex items-center gap-1 text-xs text-slate-400 hover:text-white">
          {expanded ? <><ChevronUp className="h-3 w-3" /> Collapse</> : <><ChevronDown className="h-3 w-3" /> Expand</>}
        </button>
      </div>
      <div className={`relative overflow-hidden transition-all duration-200`} style={{ maxHeight: expanded ? 'none' : '300px' }}>
        {hasRealHtml ? (
          <iframe
            ref={iframeRef}
            sandbox="allow-same-origin"
            className="w-full border-0 bg-white"
            style={{ height: expanded ? iframeHeight : 300, display: 'block' }}
            title="Email content"
          />
        ) : (
          <pre className="text-xs text-slate-200 whitespace-pre-wrap p-3 bg-slate-900 font-sans leading-relaxed">
            {bodyContent}
          </pre>
        )}
        {!expanded && (
          <div className="absolute bottom-0 left-0 right-0 h-10 bg-gradient-to-t from-slate-800 to-transparent pointer-events-none" />
        )}
      </div>
    </div>
  );
}

function NoteContent({ content, noteType }) {
  if (isHtmlEmail(content, noteType)) {
    return <InboundEmailViewer content={content} />;
  }
  // For non-HTML notes (including inbound SMS), escape HTML to prevent stored XSS
  return <div className="text-sm text-slate-200 prose prose-sm prose-invert max-w-none [&_a]:text-blue-400 select-text" dangerouslySetInnerHTML={{ __html: escapeHtmlForText(content) }} />;
}

export default function TicketNotes({ ticketId, ticket }) {
  const [notes, setNotes] = useState([]);
  const [content, setContent] = useState(() => ticketWindowStore.getDraftNote(ticketId));
  const [isPublic, setIsPublic] = useState(true);
  const [workflowStatus, setWorkflowStatus] = useState("");
  const [sendNotification, setSendNotification] = useState("both");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [user, setUser] = useState(null);
  const quillRef = useRef(null);
  const fileInputRef = useRef(null);
  const { statusOptions } = useWorkflowStatuses(ticket?.ticket_type, ticket?.status);

  const handleImageUpload = async (file) => {
    if (!file) return;
    setUploadingImage(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      const quill = quillRef.current?.getEditor();
      if (quill) {
        const range = quill.getSelection(true) || { index: quill.getLength(), length: 0 };
        quill.insertEmbed(range.index, "image", file_url, "user");
        quill.setSelection(range.index + 1, 0);
      }
    } catch (err) {
      console.error("Image upload failed:", err);
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  useEffect(() => {
    base44.auth.me().then(u => setUser(u)).catch(() => {});
    if (ticketId) {
      base44.entities.TicketNote.filter({ ticket_id: ticketId }, "-created_date").then(n => {
        setNotes(n);
        setLoading(false);
      });
    } else {
      setLoading(false);
    }
  }, [ticketId]);

  const addNote = async () => {
    const stripped = content.replace(/<[^>]*>/g, "").trim();
    if (!stripped || !ticketId) return;
    setSaving(true);
    
    const noteData = {
      ticket_id: ticketId,
      content: content,
      is_public: isPublic,
      author_name: user?.full_name || user?.email || "Unknown",
      workflow_status: workflowStatus || null,
      send_notification: sendNotification
    };
    
    const note = await base44.entities.TicketNote.create(noteData);
    
    // Trigger notification if needed
    if (sendNotification !== "none" && ticket) {
      await base44.functions.invoke("sendTicketStatusNotification", {
        ticket_id: ticketId,
        note_id: note.id,
        workflow_status: workflowStatus,
        send_notification: sendNotification,
        content: stripped
      }).catch(err => console.error("Notification failed:", err));
    }
    
    setNotes(prev => [note, ...prev]);
    setContent("");
    ticketWindowStore.saveDraftNote(ticketId, "");
    setWorkflowStatus("");
    setSendNotification("both");
    setSaving(false);
  };

  const deleteNote = async (id) => {
    await base44.entities.TicketNote.delete(id);
    setNotes(prev => prev.filter(n => n.id !== id));
  };

  if (!ticketId) return (
    <p className="text-sm text-slate-400 bg-slate-800 rounded-lg p-3">Save the ticket first before adding notes.</p>
  );

  return (
    <div className="space-y-4">
      {/* Add note */}
      <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 space-y-3">
        <div className="rounded-md overflow-hidden [&_.ql-toolbar]:bg-slate-700 [&_.ql-toolbar]:border-slate-600 [&_.ql-container]:border-slate-600 [&_.ql-editor]:bg-slate-900 [&_.ql-editor]:text-white [&_.ql-editor]:min-h-[80px] [&_.ql-editor]:text-sm [&_.ql-stroke]:stroke-slate-300 [&_.ql-fill]:fill-slate-300 [&_.ql-picker-label]:text-slate-300">
          <ReactQuill
            ref={quillRef}
            value={content}
            onChange={(val) => { setContent(val); ticketWindowStore.saveDraftNote(ticketId, val); }}
            placeholder="Add a note..."
            modules={{
              toolbar: {
                container: [
                  ["bold", "italic", "underline", "strike"],
                  [{ list: "ordered" }, { list: "bullet" }],
                  ["link", "image"],
                  ["clean"],
                ],
                handlers: {
                  image: () => fileInputRef.current?.click(),
                },
              },
            }}
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={e => { const f = e.target.files?.[0]; if (f) handleImageUpload(f); }}
          />
          {uploadingImage && (
            <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-1">
              <Loader2 className="h-3 w-3 animate-spin" /> Uploading image...
            </div>
          )}
        </div>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Workflow Status</label>
              <select
                value={workflowStatus}
                onChange={e => setWorkflowStatus(e.target.value)}
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2 py-1.5 text-xs text-white">
                <option value="">Select status...</option>
                {statusOptions.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
                </select>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Notify Client</label>
              <select
                value={sendNotification}
                onChange={e => setSendNotification(e.target.value)}
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2 py-1.5 text-xs text-white">
                <option value="none">No Notification</option>
                <option value="sms">SMS Only</option>
                <option value="email">Email Only</option>
                <option value="both">SMS & Email</option>
              </select>
            </div>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setIsPublic(false)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-colors ${!isPublic ? "bg-slate-600 text-white" : "text-slate-400 hover:text-white"}`}>
                <Lock className="h-3 w-3" /> Private
              </button>
              <button
                onClick={() => setIsPublic(true)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-colors ${isPublic ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white"}`}>
                <Globe className="h-3 w-3" /> Public
              </button>
            </div>
            <Button size="sm" onClick={addNote} disabled={saving} className="bg-blue-600 hover:bg-blue-700 h-7 text-xs gap-1">
              <Plus className="h-3 w-3" /> {saving ? "Adding..." : "Add Note"}
            </Button>
          </div>
        </div>
      </div>

      {/* Notes list */}
      {loading ? (
        <div className="text-center text-slate-400 text-sm py-4">Loading...</div>
      ) : notes.length === 0 ? (
        <div className="text-center text-slate-500 text-sm py-4">No notes yet.</div>
      ) : (
        <div className="space-y-2">
          {notes.map(note => (
            <div key={note.id} className={`rounded-lg border p-3 space-y-1.5 select-text ${note.is_public ? "bg-blue-900/20 border-blue-700/40" : "bg-slate-800 border-slate-700"}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${note.is_public ? "bg-blue-500/20 text-blue-400" : "bg-slate-600/50 text-slate-400"}`}>
                    {note.is_public ? <Globe className="h-2.5 w-2.5" /> : <Lock className="h-2.5 w-2.5" />}
                    {note.is_public ? "Public" : "Private"}
                  </span>
                  {note.workflow_status && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-400">
                      {note.workflow_status.replace(/_/g, " ").toUpperCase()}
                    </span>
                  )}
                  {note.send_notification && note.send_notification !== "none" && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-green-500/20 text-green-400">
                      {note.send_notification === "both" ? "📱📧" : note.send_notification === "sms" ? "📱" : "📧"}
                    </span>
                  )}
                  <span className="text-xs text-slate-400">{note.author_name}</span>
                  <span className="text-xs text-slate-500">·</span>
                  <span className="text-xs text-slate-500">{new Date(note.created_date).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                </div>
                <button onClick={() => deleteNote(note.id)} className="text-slate-500 hover:text-red-400 flex-shrink-0">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <NoteContent content={note.content} noteType={note.note_type} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
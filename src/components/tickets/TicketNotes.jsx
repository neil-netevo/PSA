import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Lock, Globe, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import ReactQuill from "react-quill";

export default function TicketNotes({ ticketId }) {
  const [notes, setNotes] = useState([]);
  const [content, setContent] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [user, setUser] = useState(null);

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
    const note = await base44.entities.TicketNote.create({
      ticket_id: ticketId,
      content: content,
      is_public: isPublic,
      author_name: user?.full_name || user?.email || "Unknown"
    });
    setNotes(prev => [note, ...prev]);
    setContent("");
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
            value={content}
            onChange={setContent}
            placeholder="Add a note..."
            modules={{
              toolbar: [
                ["bold", "italic", "underline", "strike"],
                [{ list: "ordered" }, { list: "bullet" }],
                ["link"],
                ["clean"],
              ],
            }}
          />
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

      {/* Notes list */}
      {loading ? (
        <div className="text-center text-slate-400 text-sm py-4">Loading...</div>
      ) : notes.length === 0 ? (
        <div className="text-center text-slate-500 text-sm py-4">No notes yet.</div>
      ) : (
        <div className="space-y-2">
          {notes.map(note => (
            <div key={note.id} className={`rounded-lg border p-3 space-y-1.5 ${note.is_public ? "bg-blue-900/20 border-blue-700/40" : "bg-slate-800 border-slate-700"}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${note.is_public ? "bg-blue-500/20 text-blue-400" : "bg-slate-600/50 text-slate-400"}`}>
                    {note.is_public ? <Globe className="h-2.5 w-2.5" /> : <Lock className="h-2.5 w-2.5" />}
                    {note.is_public ? "Public" : "Private"}
                  </span>
                  <span className="text-xs text-slate-400">{note.author_name}</span>
                  <span className="text-xs text-slate-500">·</span>
                  <span className="text-xs text-slate-500">{new Date(note.created_date).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                </div>
                <button onClick={() => deleteNote(note.id)} className="text-slate-500 hover:text-red-400 flex-shrink-0">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="text-sm text-slate-200 prose prose-sm prose-invert max-w-none [&_a]:text-blue-400" dangerouslySetInnerHTML={{ __html: note.content }} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
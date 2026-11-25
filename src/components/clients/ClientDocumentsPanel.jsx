import { useCallback, useEffect, useState } from "react";
import { Loader2, FileText } from "lucide-react";
import ClientDocumentDialog, { docCall, DOC_STATUS } from "@/components/clients/ClientDocumentDialog";

const TYPE = { network_report: "Network report", report: "Report", letter: "Letter", other: "Document" };
const fmt = (iso) => iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—";

/** Client's Documents section: reports kept against the client (for example Network Tools reports). */
export default function ClientDocumentsPanel({ clientId, onCount }) {
  const [docs, setDocs] = useState(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(null);
  const load = useCallback(() => docCall({ action: "list", client_id: clientId }).then((r) => { setDocs(r.documents); onCount?.(r.documents.length); }).catch((e) => { setErr(e.message); setDocs([]); }), [clientId]);
  useEffect(() => { load(); }, [load]);

  if (!docs) return <div className="p-4"><Loader2 className="h-4 w-4 animate-spin" /></div>;
  return (
    <div>
      {err && <p className="text-sm text-red-600 p-3">{err}</p>}
      {!docs.length ? (
        <p className="text-sm text-muted-foreground p-4">No documents yet. Client reports made in Network Tools are saved here.</p>
      ) : (
        <div className="divide-y divide-border">
          {docs.map((d) => (
            <button key={d.id} onClick={() => setOpen(d.id)} className="w-full text-left px-3 py-2.5 hover:bg-muted/50 flex items-start gap-3">
              <FileText className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
              <span className="flex-1 min-w-0">
                <span className="font-medium text-sm block truncate">{d.title}</span>
                <span className="text-xs text-muted-foreground block truncate">{TYPE[d.doc_type] || "Document"} · {fmt(d.created_date)}{d.sent_at ? ` · emailed ${fmt(d.sent_at)}` : ""}{d.summary ? ` · ${d.summary}` : ""}</span>
              </span>
              <span className={`px-1.5 py-0.5 rounded border text-[11px] shrink-0 ${DOC_STATUS[d.status]}`}>{d.status}</span>
            </button>
          ))}
        </div>
      )}
      <ClientDocumentDialog id={open} onClose={() => setOpen(null)} onChanged={load} />
    </div>
  );
}

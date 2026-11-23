import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, Printer, CheckCircle2, PenLine, AlertCircle, Lock, MessageSquare, Send } from "lucide-react";
import SignaturePad from "@/components/quotes/SignaturePad";

const ukDate = (d) => d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";
const ukDateTime = (d) => d ? new Date(d).toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

async function sha256(text) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Agreement text comes from our own staff, but strip anything active before showing it.
const clean = (html) => String(html || "").replace(/<script[\s\S]*?<\/script>/gi, "").replace(/\son\w+="[^"]*"/gi, "").replace(/javascript:/gi, "");

/** Same split as the server (base44/shared/contractDoc.ts contractSections): each <h2> starts a section. */
function splitSections(html) {
  const src = String(html || "");
  const starts = [];
  const re = /<h2[\s>]/gi;
  let m;
  while ((m = re.exec(src))) starts.push(m.index);
  if (!starts.length) return { intro: "", sections: src.trim() ? [{ id: "s1", title: "The agreement", html: src }] : [] };
  return {
    intro: src.slice(0, starts[0]),
    sections: starts.map((at, i) => {
      const part = src.slice(at, starts[i + 1] ?? src.length);
      const title = (part.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)?.[1] || `Section ${i + 1}`).replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim();
      return { id: `s${i + 1}`, title, html: part };
    }),
  };
}

const AGREEMENT_CSS = `@media print { .no-print { display: none !important; } .sheet { box-shadow: none !important; border: none !important; max-width: none !important; padding: 0 !important; } .sec { border: none !important; padding: 0 !important; } @page { margin: 18mm; } }
  .agreement h1 { font-size: 1.6rem; font-weight: 700; margin: 0 0 .75rem; }
  .agreement h2 { font-size: 1.1rem; font-weight: 700; margin: .2rem 0 .4rem; break-after: avoid; }
  .agreement h3 { font-size: 1rem; font-weight: 600; margin: .9rem 0 .3rem; break-after: avoid; }
  .agreement p { margin: .45rem 0; }
  .agreement ul { list-style: disc; padding-left: 1.4rem; margin: .4rem 0; }
  .agreement ol { list-style: decimal; padding-left: 1.4rem; margin: .4rem 0; }
  .agreement li { margin: .2rem 0; }`;

/** One section of the agreement, with Approve / Ask for a change, like a quote section. */
function Section({ s, answer, onChange, locked }) {
  const approved = answer?.approved === true;
  const asking = !approved && (answer?.asking || !!answer?.note);
  return (
    <div className={`sec rounded-xl border p-4 sm:p-5 my-4 break-inside-avoid-page ${approved ? "border-emerald-300 bg-emerald-50/40" : asking ? "border-amber-300 bg-amber-50/40" : "border-slate-200"}`}>
      <div className="agreement" dangerouslySetInnerHTML={{ __html: clean(s.html) }} />
      {!locked && (
        <div className="no-print mt-3 pt-3 border-t border-slate-200 space-y-2">
          <div className="flex flex-wrap gap-2">
            <button onClick={() => onChange({ approved: !approved, note: "", asking: false })}
              className={`flex items-center gap-1.5 text-sm font-semibold rounded-lg px-3 py-2 transition-colors ${approved ? "bg-emerald-600 text-white hover:bg-emerald-700" : "bg-blue-600 text-white hover:bg-blue-700"}`}>
              <CheckCircle2 className="h-4 w-4" /> {approved ? "Approved" : "Approve this section"}
            </button>
            {!approved && (
              <button onClick={() => onChange({ approved: false, asking: !asking, note: asking ? "" : answer?.note || "" })}
                className="flex items-center gap-1.5 text-sm rounded-lg px-3 py-2 text-slate-700 hover:bg-slate-100">
                <MessageSquare className="h-4 w-4" /> {asking ? "Cancel" : "Ask for a change"}
              </button>
            )}
          </div>
          {asking && (
            <textarea value={answer?.note || ""} onChange={(e) => onChange({ approved: false, asking: true, note: e.target.value })} rows={3}
              placeholder="What would you like changed in this section?" className="w-full rounded-md border border-amber-300 bg-white text-sm px-3 py-2" />
          )}
        </div>
      )}
      {locked && answer?.note && <p className="no-print mt-2 text-xs text-amber-800">Your note: {answer.note}</p>}
    </div>
  );
}

/**
 * Client-facing agreement page. Opens with the link plus the access code from the email
 * (?code= pre-fills it for staff). The client approves each section or asks for changes, then
 * signs. ?print=1 opens the print dialog; ?in_person=1 marks a signature taken on our device.
 */
export default function ContractSign() {
  const { token } = useParams();
  const [params] = useSearchParams();
  const printNow = params.get("print") === "1";
  const inPerson = params.get("in_person") === "1";
  const [code, setCode] = useState(params.get("code") || "");
  const [needCode, setNeedCode] = useState(false);
  const [c, setC] = useState(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [answers, setAnswers] = useState({});
  const [name, setName] = useState("");
  const [position, setPosition] = useState("");
  const [email, setEmail] = useState("");
  const [sig, setSig] = useState(null);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState("");
  const [done, setDone] = useState("");

  const call = (payload) => base44.functions.invoke("contractSign", { token, code, ...payload });
  const open = async () => {
    setLoading(true); setErr("");
    try {
      const r = await call({ action: "get", staff_print: printNow });
      if (r.data?.contract) { setC(r.data.contract); setNeedCode(false); setAnswers(r.data.contract.section_approvals || {}); }
      else if (r.data?.need_code) setNeedCode(true);
      else setErr(r.data?.error || "This link is not valid");
    } catch (e) {
      const d = e?.response?.data || {};
      if (d.need_code) { setNeedCode(true); if (d.error) setErr(d.error); }
      else setErr(d.error || "This link is not valid any more. Please ask us for a new one.");
    }
    setLoading(false);
  };
  useEffect(() => { open(); }, [token]);
  useEffect(() => { if (c && printNow) setTimeout(() => window.print(), 600); }, [c, printNow]);
  useEffect(() => { if (c) document.title = `${c.title} · ${c.company.name}`; }, [c]);

  const parts = useMemo(() => splitSections(c?.content), [c?.content]);
  const setAnswer = (id, a) => setAnswers((x) => ({ ...x, [id]: { ...(x[id] || {}), ...a } }));
  const approvedCount = parts.sections.filter((s) => answers[s.id]?.approved).length;
  const allApproved = parts.sections.length > 0 && approvedCount === parts.sections.length;
  const asks = parts.sections.filter((s) => !answers[s.id]?.approved && (answers[s.id]?.note || "").trim());
  const sectionsPayload = () => parts.sections.map((s) => ({ id: s.id, approved: !!answers[s.id]?.approved, note: answers[s.id]?.note || "" }));

  const submit = async (action) => {
    setBusy(action); setErr("");
    try {
      const r = await call({
        action, name, position, email: email || undefined, image: sig, agree, in_person: inPerson,
        sections: sectionsPayload(), content_sha256: await sha256(c.content),
      });
      if (r.data?.error) throw new Error(r.data.error);
      setC(r.data.contract); setDone(action); window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) { setErr(e?.response?.data?.error || e.message); }
    setBusy("");
  };

  if (needCode && !c) {
    return (
      <div className="keep-light min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="text-center mb-8">
            <div className="w-16 h-16 bg-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-4"><Lock className="w-8 h-8 text-white" /></div>
            <h2 className="text-xl font-bold text-slate-900">Your agreement</h2>
            <p className="text-slate-500 text-sm mt-1">Enter the access code from the email we sent you.</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <Input inputMode="numeric" autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              onKeyDown={(e) => e.key === "Enter" && code.length === 6 && open()} placeholder="6-digit code"
              className="h-12 text-center text-xl tracking-widest font-mono bg-white text-slate-900 border-slate-300" />
            {err && <p className="text-xs text-red-600 flex items-center gap-1"><AlertCircle className="w-3.5 h-3.5" />{err}</p>}
            <Button className="w-full h-11 font-semibold rounded-xl" onClick={open} disabled={code.length !== 6 || loading}>
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Lock className="w-4 h-4 mr-2" /> Open agreement</>}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!c) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        {err ? <p className="text-slate-700 flex items-center gap-2"><AlertCircle className="h-5 w-5 text-red-500" /> {err}</p> : <Loader2 className="h-6 w-6 animate-spin text-slate-400" />}
      </div>
    );
  }

  const s = c.signature;
  const locked = !!s || !c.can_sign || c.status === "Changes Requested";
  return (
    <div className="keep-light min-h-screen bg-slate-100 py-6 px-4 print:bg-white print:p-0">
      <style>{AGREEMENT_CSS}</style>

      <div className="no-print max-w-3xl mx-auto mb-3 flex items-center justify-between gap-3">
        {done === "sign" || s ? <p className="text-sm text-emerald-700 flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4" /> {done === "sign" ? "Thank you, it's signed. A copy has been emailed to you." : `Signed ${ukDateTime(s.signed_at)}`}</p>
          : c.status === "Changes Requested" ? <p className="text-sm text-amber-700 flex items-center gap-1.5"><MessageSquare className="h-4 w-4" /> {done ? "Thank you. We've got your comments and will send you an updated agreement." : "You've asked for changes. We'll send you an updated agreement."}</p>
          : <p className="text-sm text-slate-600">Read each section and approve it, or ask for a change. Then sign at the bottom.</p>}
        <Button variant="outline" size="sm" className="gap-1.5 bg-white" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
      </div>

      <div className="sheet max-w-3xl mx-auto bg-white rounded-xl shadow-sm border border-slate-200 p-6 sm:p-12 text-slate-900 text-[15px] leading-relaxed">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-5 mb-6">
          <div>{c.company.logo ? <img src={c.company.logo} alt={c.company.name} className="h-12 object-contain" /> : <p className="text-xl font-bold">{c.company.name}</p>}</div>
          <div className="text-right text-xs text-slate-500 leading-5">
            <p className="font-medium text-slate-700">{c.company.legal_name}</p>
            {c.company.address && <p>{c.company.address}</p>}
            <p>{[c.company.phone, c.company.email].filter(Boolean).join(" · ")}</p>
            {c.company.reg && <p>Company number {c.company.reg}</p>}
          </div>
        </div>

        {parts.intro && <div className="agreement" dangerouslySetInnerHTML={{ __html: clean(parts.intro) }} />}
        {parts.sections.map((sec) => <Section key={sec.id} s={sec} answer={answers[sec.id]} locked={locked} onChange={(a) => setAnswer(sec.id, a)} />)}

        <div className="mt-10 pt-6 border-t border-slate-300 grid sm:grid-cols-2 gap-8 break-inside-avoid">
          <div>
            <p className="text-xs uppercase tracking-wider text-slate-500 mb-2">Signed for {c.client_name || "the client"}</p>
            {s ? (
              <div className="space-y-1">
                <img src={s.image} alt="Signature" className="h-16 object-contain" />
                <p className="font-medium">{s.name}{s.position ? `, ${s.position}` : ""}</p>
                <p className="text-xs text-slate-500">Signed electronically {ukDateTime(s.signed_at)}</p>
              </div>
            ) : (
              <div className="space-y-6 text-sm text-slate-500 print:block hidden">
                <p className="border-b border-slate-400 pt-8">Signature</p>
                <p className="border-b border-slate-400 pt-4">Name and position</p>
                <p className="border-b border-slate-400 pt-4">Date</p>
              </div>
            )}
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-slate-500 mb-2">For {c.company.legal_name || c.company.name}</p>
            <p className="text-sm">Agreement {c.contract_number}{c.start_date ? `, starting ${ukDate(c.start_date)}` : ""}.</p>
          </div>
        </div>

        {!locked && (
          <div className="no-print mt-8 rounded-xl border-2 border-blue-200 bg-blue-50/50 p-5 space-y-4">
            <p className="font-semibold flex items-center gap-2"><PenLine className="h-4 w-4 text-blue-600" /> {allApproved ? "Sign the agreement" : asks.length ? "Send your comments" : "Approve each section to sign"}</p>
            <p className={`text-sm ${allApproved ? "text-emerald-700" : "text-slate-600"}`}>{approvedCount} of {parts.sections.length} sections approved{asks.length ? `, ${asks.length} with a change asked for` : ""}.</p>
            <div className="grid sm:grid-cols-2 gap-3">
              <div><label className="text-xs text-slate-600">Your full name *</label><Input value={name} onChange={(e) => setName(e.target.value)} className="bg-white" autoComplete="name" /></div>
              <div><label className="text-xs text-slate-600">Position (if signing for a business)</label><Input value={position} onChange={(e) => setPosition(e.target.value)} className="bg-white" /></div>
              {inPerson && <div className="sm:col-span-2"><label className="text-xs text-slate-600">Email for your copy</label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="bg-white" /></div>}
            </div>
            {allApproved ? (
              <>
                <div><label className="text-xs text-slate-600">Your signature *</label><SignaturePad onSign={setSig} onClear={() => setSig(null)} /></div>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                  <span>I have read this agreement and agree to it{c.client_name ? ` on behalf of ${c.client_name}` : ""}. I understand that signing here is the same as signing on paper.</span>
                </label>
                <Button className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700" disabled={!!busy || name.trim().length < 2 || !sig || !agree} onClick={() => submit("sign")}>
                  {busy === "sign" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Sign agreement"}
                </Button>
              </>
            ) : (
              <Button variant="outline" className="gap-1.5 bg-white" disabled={!!busy || !asks.length || name.trim().length < 2} onClick={() => submit("request_changes")}>
                {busy === "request_changes" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send my comments
              </Button>
            )}
            {err && <p className="text-sm text-red-600">{err}</p>}
          </div>
        )}
        {!c.can_sign && !s && <p className="no-print mt-6 text-sm text-slate-500">This agreement is {c.status.toLowerCase()} and can't be signed. Please contact us.</p>}
      </div>
    </div>
  );
}

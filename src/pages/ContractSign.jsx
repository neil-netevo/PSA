import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, Printer, CheckCircle2, PenLine, AlertCircle } from "lucide-react";
import SignaturePad from "@/components/quotes/SignaturePad";

const ukDate = (d) => d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";
const ukDateTime = (d) => d ? new Date(d).toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

async function sha256(text) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Agreement text comes from our own staff, but strip anything active before showing it.
const clean = (html) => String(html || "").replace(/<script[\s\S]*?<\/script>/gi, "").replace(/\son\w+="[^"]*"/gi, "").replace(/javascript:/gi, "");

/**
 * Client-facing agreement page: read, sign (typed name + drawn signature), and print.
 * ?print=1 opens the print dialog straight away (staff "Print"); ?in_person=1 marks a
 * signature taken on our device.
 */
export default function ContractSign() {
  const { token } = useParams();
  const [params] = useSearchParams();
  const printNow = params.get("print") === "1";
  const inPerson = params.get("in_person") === "1";
  const [c, setC] = useState(null);
  const [err, setErr] = useState("");
  const [name, setName] = useState("");
  const [position, setPosition] = useState("");
  const [email, setEmail] = useState("");
  const [sig, setSig] = useState(null);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    base44.functions.invoke("contractSign", { action: "get", token, staff_print: printNow })
      .then((r) => { if (r.data?.contract) setC(r.data.contract); else setErr(r.data?.error || "This link is not valid"); })
      .catch((e) => setErr(e?.response?.data?.error || "This link is not valid any more. Please ask us for a new one."));
  }, [token]);
  useEffect(() => { if (c && printNow) setTimeout(() => window.print(), 600); }, [c, printNow]);
  useEffect(() => { if (c) document.title = `${c.title} · ${c.company.name}`; }, [c]);

  const sign = async () => {
    setBusy(true); setErr("");
    try {
      const r = await base44.functions.invoke("contractSign", {
        action: "sign", token, name, position, email: email || undefined, image: sig, agree, in_person: inPerson,
        content_sha256: await sha256(c.content),
      });
      if (r.data?.error) throw new Error(r.data.error);
      setC(r.data.contract); setDone(true); window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) { setErr(e?.response?.data?.error || e.message); }
    setBusy(false);
  };

  if (!c) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        {err ? <p className="text-slate-700 flex items-center gap-2"><AlertCircle className="h-5 w-5 text-red-500" /> {err}</p> : <Loader2 className="h-6 w-6 animate-spin text-slate-400" />}
      </div>
    );
  }

  const s = c.signature;
  return (
    <div className="keep-light min-h-screen bg-slate-100 py-6 px-4 print:bg-white print:p-0">
      <style>{`@media print { .no-print { display: none !important; } .sheet { box-shadow: none !important; border: none !important; max-width: none !important; padding: 0 !important; } @page { margin: 18mm; } }
        .agreement h1 { font-size: 1.6rem; font-weight: 700; margin: 0 0 .75rem; }
        .agreement h2 { font-size: 1.1rem; font-weight: 700; margin: 1.4rem 0 .4rem; break-after: avoid; }
        .agreement h3 { font-size: 1rem; font-weight: 600; margin: .9rem 0 .3rem; break-after: avoid; }
        .agreement p { margin: .45rem 0; }
        .agreement ul { list-style: disc; padding-left: 1.4rem; margin: .4rem 0; }
        .agreement ol { list-style: decimal; padding-left: 1.4rem; margin: .4rem 0; }
        .agreement li { margin: .2rem 0; }`}</style>

      <div className="no-print max-w-3xl mx-auto mb-3 flex items-center justify-between gap-3">
        {done || s ? <p className="text-sm text-emerald-700 flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4" /> {done ? "Thank you, it's signed. A copy has been emailed to you." : `Signed ${ukDateTime(s.signed_at)}`}</p>
          : <p className="text-sm text-slate-600">Please read the agreement, then sign at the bottom.</p>}
        <Button variant="outline" size="sm" className="gap-1.5 bg-white" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
      </div>

      <div className="sheet max-w-3xl mx-auto bg-white rounded-xl shadow-sm border border-slate-200 p-8 sm:p-12 text-slate-900 text-[15px] leading-relaxed">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-5 mb-6">
          <div>
            {c.company.logo ? <img src={c.company.logo} alt={c.company.name} className="h-12 object-contain" /> : <p className="text-xl font-bold">{c.company.name}</p>}
          </div>
          <div className="text-right text-xs text-slate-500 leading-5">
            <p className="font-medium text-slate-700">{c.company.legal_name}</p>
            {c.company.address && <p>{c.company.address}</p>}
            <p>{[c.company.phone, c.company.email].filter(Boolean).join(" · ")}</p>
            {c.company.reg && <p>Company number {c.company.reg}</p>}
          </div>
        </div>

        <div className="agreement" dangerouslySetInnerHTML={{ __html: clean(c.content) }} />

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

        {c.can_sign && !s && (
          <div className="no-print mt-8 rounded-xl border-2 border-blue-200 bg-blue-50/50 p-5 space-y-4">
            <p className="font-semibold flex items-center gap-2"><PenLine className="h-4 w-4 text-blue-600" /> Sign the agreement</p>
            <div className="grid sm:grid-cols-2 gap-3">
              <div><label className="text-xs text-slate-600">Your full name *</label><Input value={name} onChange={(e) => setName(e.target.value)} className="bg-white" autoComplete="name" /></div>
              <div><label className="text-xs text-slate-600">Position (if signing for a business)</label><Input value={position} onChange={(e) => setPosition(e.target.value)} className="bg-white" /></div>
              {inPerson && <div className="sm:col-span-2"><label className="text-xs text-slate-600">Email for your copy</label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="bg-white" /></div>}
            </div>
            <div><label className="text-xs text-slate-600">Your signature *</label><SignaturePad onSign={setSig} onClear={() => setSig(null)} /></div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              <span>I have read this agreement and agree to it{c.client_name ? ` on behalf of ${c.client_name}` : ""}. I understand that signing here is the same as signing on paper.</span>
            </label>
            {err && <p className="text-sm text-red-600">{err}</p>}
            <Button className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700" disabled={busy || name.trim().length < 2 || !sig || !agree} onClick={sign}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Sign agreement"}
            </Button>
          </div>
        )}
        {!c.can_sign && !s && <p className="no-print mt-6 text-sm text-slate-500">This agreement is {c.status.toLowerCase()} and can't be signed. Please contact us.</p>}
      </div>
    </div>
  );
}

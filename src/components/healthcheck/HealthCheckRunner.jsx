import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";

// A data-driven public health check: the questions come from the server's check definition
// (base44/shared/healthChecks.ts), so a new check is a new definition, not a new form.
const ACCENT = "#00BCD4";
const BAND_STYLE = {
  "Likely to pass": { color: "#15803d", bg: "#f0fdf4", border: "#bbf7d0" },
  Close: { color: "#b45309", bg: "#fffbeb", border: "#fde68a" },
  "Not ready yet": { color: "#b91c1c", bg: "#fef2f2", border: "#fecaca" },
};
const STATUS = { ok: ["✓", "#15803d", "#dcfce7"], partly: ["!", "#b45309", "#fef3c7"], gaps: ["✕", "#b91c1c", "#fee2e2"] };

const top = () => setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 0);

function Choice({ selected, onClick, children }) {
  return (
    <button type="button" onClick={onClick} className="w-full text-left px-4 py-3 rounded-xl text-sm flex items-center gap-3 transition-all border"
      style={{ backgroundColor: selected ? "#E0F7FA" : "#fff", borderColor: selected ? ACCENT : "#e5e7eb", color: selected ? "#007B8A" : "#374151" }}>
      <span className="flex-shrink-0 w-4 h-4 rounded-full border-2 flex items-center justify-center" style={{ borderColor: selected ? ACCENT : "#d1d5db" }}>
        {selected && <span className="w-2 h-2 rounded-full" style={{ backgroundColor: ACCENT }} />}
      </span>
      {children}
    </button>
  );
}

const Field = ({ label, required, children, hint }) => (
  <label className="block">
    <span className="block text-sm font-semibold text-gray-700 mb-1">{label}{required && <span className="text-red-500"> *</span>}{hint && <span className="text-xs font-normal text-gray-400"> {hint}</span>}</span>
    {children}
  </label>
);
const inputCls = "w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-cyan-400";

function Pills({ options, value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(o => (
        <button type="button" key={o} onClick={() => onChange(o)} className="px-3 py-2 rounded-xl text-sm border transition-all"
          style={{ backgroundColor: value === o ? "#E0F7FA" : "#fff", borderColor: value === o ? ACCENT : "#e5e7eb", color: value === o ? "#007B8A" : "#374151" }}>{o}</button>
      ))}
    </div>
  );
}

export default function HealthCheckRunner({ check }) {
  const [def, setDef] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [step, setStep] = useState(-1); // -1 landing, 0..n-1 areas, n about, n+1 result
  const [answers, setAnswers] = useState({});
  const [about, setAbout] = useState({ company_name: "", contact_name: "", email: "", phone: "", postcode: "", staff_count: "", computer_count: "", company_type: "", asked_for_ce: "", it_provider: "", marketing_opt_in: false, website: "" });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  useEffect(() => {
    base44.functions.invoke("submitHealthCheck", { action: "definition", check })
      .then(r => setDef(r.data)).catch(() => setLoadError("Sorry, the check couldn't be loaded. Please try again later."));
  }, [check]);

  if (loadError) return <p className="text-center text-gray-500 py-24">{loadError}</p>;
  if (!def) return <p className="text-center text-gray-400 py-24">Loading…</p>;

  const areas = def.areas;
  const n = areas.length;
  const set = (k, v) => setAbout(a => ({ ...a, [k]: v }));

  if (step === -1) {
    const total = areas.reduce((s, a) => s + a.questions.length, 0);
    return (
      <main className="flex flex-col items-center px-6 py-14 text-center">
        <div className="inline-flex items-center gap-2 border border-gray-300 rounded-full px-4 py-1.5 text-xs font-semibold text-gray-500 tracking-widest mb-8 bg-white">FREE · ABOUT 5 MINUTES · INSTANT RESULT</div>
        <h1 className="text-4xl md:text-5xl font-black text-gray-900 leading-tight mb-2 max-w-xl">Are you ready for</h1>
        <h1 className="text-4xl md:text-5xl font-black leading-tight mb-6 max-w-xl" style={{ color: ACCENT }}>Cyber Essentials?</h1>
        <p className="text-gray-500 max-w-md text-base leading-relaxed mb-10">{def.intro}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg w-full mb-8">
          {areas.map((a, i) => (
            <div key={a.id} className="bg-white rounded-xl border border-gray-200 px-4 py-3 flex items-center gap-2 text-left shadow-sm">
              <span className="text-sm font-bold" style={{ color: ACCENT }}>{i + 1}</span><span className="text-sm text-gray-700 font-medium">{a.title}</span>
            </div>
          ))}
        </div>
        <p className="text-sm text-gray-600 max-w-md mb-8 bg-white border border-cyan-100 rounded-xl px-4 py-3">{def.fund_note}</p>
        <button onClick={() => { setStep(0); top(); }} className="w-full max-w-lg py-5 rounded-2xl text-white font-bold text-lg shadow-lg hover:opacity-90"
          style={{ background: "linear-gradient(135deg, #00BCD4 0%, #0097A7 100%)" }}>Start the check →</button>
        <p className="text-xs text-gray-400 mt-3">{total} questions. Results on screen and by email.</p>
      </main>
    );
  }

  if (step < n) {
    const area = areas[step];
    const done = area.questions.every(q => answers[q.id] !== undefined);
    const progress = Math.round((step / (n + 1)) * 100);
    return (
      <div className="px-4 py-6"><div className="max-w-xl mx-auto">
        <div className="mb-5">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-semibold tracking-wide" style={{ color: ACCENT }}>STEP {step + 1} OF {n + 1}</span>
            <span className="text-xs font-semibold text-gray-500">{progress}%</span>
          </div>
          <div className="w-full h-2 rounded-full bg-gray-200"><div className="h-2 rounded-full transition-all duration-500" style={{ width: `${progress}%`, backgroundColor: ACCENT }} /></div>
          <h2 className="text-xl font-black text-gray-900 mt-3">{area.title}</h2>
        </div>
        <div className="space-y-5">
          {area.questions.map(q => (
            <div key={q.id} className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100">
              <p className="text-sm font-bold text-gray-800">{q.text}</p>
              {q.hint && <p className="text-xs text-gray-500 mt-1">{q.hint}</p>}
              <div className="space-y-2 mt-4">
                {q.options.map(o => <Choice key={o.label} selected={answers[q.id] === o.value} onClick={() => setAnswers(a => ({ ...a, [q.id]: o.value }))}>{o.label}</Choice>)}
              </div>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-3 mt-8">
          <button onClick={() => { setStep(s => s - 1); top(); }} className="px-5 py-3 rounded-xl text-sm font-medium border border-gray-300 bg-white text-gray-600 hover:bg-gray-50">← Back</button>
          <button onClick={() => { setStep(s => s + 1); top(); }} disabled={!done} className="flex-1 py-3 rounded-xl text-sm font-bold text-white disabled:opacity-40" style={{ backgroundColor: ACCENT }}>Next →</button>
        </div>
      </div></div>
    );
  }

  if (step === n) {
    const valid = about.company_name.trim() && about.contact_name.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(about.email.trim()) && Number(about.staff_count) > 0 && about.company_type;
    const submit = async () => {
      setSubmitting(true); setError("");
      try {
        const r = await base44.functions.invoke("submitHealthCheck", { check, answers, about: { ...about, staff_count: Number(about.staff_count), computer_count: about.computer_count === "" ? null : Number(about.computer_count) }, website: about.website });
        setResult(r.data); setStep(n + 1); top();
      } catch (e) { setError(e?.response?.data?.error || "Something went wrong. Please try again."); }
      setSubmitting(false);
    };
    return (
      <div className="px-4 py-6"><div className="max-w-xl mx-auto">
        <div className="mb-5">
          <span className="text-xs font-semibold tracking-wide" style={{ color: ACCENT }}>STEP {n + 1} OF {n + 1}</span>
          <h2 className="text-xl font-black text-gray-900 mt-1">About your business</h2>
          <p className="text-sm text-gray-500">So we can send your results and size any advice to your business.</p>
        </div>
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Company name" required><input className={inputCls} value={about.company_name} onChange={e => set("company_name", e.target.value)} /></Field>
            <Field label="Your name" required><input className={inputCls} value={about.contact_name} onChange={e => set("contact_name", e.target.value)} /></Field>
            <Field label="Email" required><input type="email" className={inputCls} value={about.email} onChange={e => set("email", e.target.value)} /></Field>
            <Field label="Phone"><input type="tel" className={inputCls} value={about.phone} onChange={e => set("phone", e.target.value)} /></Field>
            <Field label="Postcode"><input className={inputCls} value={about.postcode} onChange={e => set("postcode", e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Staff" required><input type="number" min="1" className={inputCls} value={about.staff_count} onChange={e => set("staff_count", e.target.value)} /></Field>
              <Field label="Computers"><input type="number" min="0" className={inputCls} value={about.computer_count} onChange={e => set("computer_count", e.target.value)} /></Field>
            </div>
          </div>
          <Field label="Company type" required><Pills options={def.about.company_types} value={about.company_type} onChange={v => set("company_type", v)} /></Field>
          <Field label="Has a customer or contract asked you for Cyber Essentials?"><Pills options={def.about.asked_for_ce} value={about.asked_for_ce} onChange={v => set("asked_for_ce", v)} /></Field>
          <Field label="Who looks after your IT today?"><Pills options={def.about.it_provider} value={about.it_provider} onChange={v => set("it_provider", v)} /></Field>
          {/* Honeypot: hidden from people, filled in by bots. */}
          <input tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px]" value={about.website} onChange={e => set("website", e.target.value)} name="website" />
          <label className="flex items-start gap-2 text-sm text-gray-600">
            <input type="checkbox" className="mt-0.5" checked={about.marketing_opt_in} onChange={e => set("marketing_opt_in", e.target.checked)} />
            <span>Send me occasional IT and cyber security tips from Netevo. You can unsubscribe at any time.</span>
          </label>
        </div>
        {error && <p className="text-red-600 text-sm mt-4 text-center">{error}</p>}
        <div className="flex items-center gap-3 mt-6">
          <button onClick={() => { setStep(s => s - 1); top(); }} className="px-5 py-3 rounded-xl text-sm font-medium border border-gray-300 bg-white text-gray-600 hover:bg-gray-50">← Back</button>
          <button onClick={submit} disabled={!valid || submitting} className="flex-1 py-3 rounded-xl text-sm font-bold text-white disabled:opacity-40" style={{ backgroundColor: ACCENT }}>{submitting ? "Working it out…" : "See my result →"}</button>
        </div>
        <p className="text-xs text-gray-400 text-center mt-3">We'll email you a copy of your results.</p>
      </div></div>
    );
  }

  const b = BAND_STYLE[result.band] || BAND_STYLE.Close;
  const cta = result.cta || {};
  return (
    <div className="px-4 py-8"><div className="max-w-xl mx-auto space-y-5">
      <div className="rounded-2xl p-6 text-center border" style={{ backgroundColor: b.bg, borderColor: b.border }}>
        <p className="text-sm text-gray-600">Hi {result.contact_name}, your Cyber Essentials readiness:</p>
        <p className="text-3xl font-black mt-1" style={{ color: b.color }}>{result.band}</p>
        <p className="text-xs text-gray-500 mt-1">{result.score} out of {result.max}</p>
      </div>
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm divide-y divide-gray-100">
        {result.areas.map(a => {
          const [icon, colour, bg] = STATUS[a.status] || STATUS.partly;
          return (
            <div key={a.id} className="flex items-start gap-3 p-4">
              <span className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0" style={{ color: colour, backgroundColor: bg }}>{icon}</span>
              <div><p className="text-sm font-bold text-gray-900">{a.title}</p><p className="text-sm text-gray-600">{a.line}</p></div>
            </div>
          );
        })}
      </div>
      <p className="text-sm text-gray-700 bg-cyan-50 border border-cyan-100 rounded-xl p-4">{result.fund_note}</p>
      <div className="bg-white rounded-2xl border border-cyan-200 p-6 text-center">
        <p className="font-bold text-gray-900 mb-3">{cta.text}</p>
        {cta.booking_url ? (
          <a href={cta.booking_url} target="_blank" rel="noreferrer" className="inline-block px-6 py-3 rounded-xl text-white font-bold" style={{ backgroundColor: ACCENT }}>Book your free call →</a>
        ) : (
          <div className="space-y-2">
            {cta.phone && <a href={`tel:${cta.phone.replace(/\s+/g, "")}`} className="inline-block px-6 py-3 rounded-xl text-white font-bold" style={{ backgroundColor: ACCENT }}>Call {cta.phone}</a>}
            {cta.email && <p className="text-sm text-gray-500">or email <a className="underline" href={`mailto:${cta.email}?subject=Cyber Essentials Readiness Check`}>{cta.email}</a></p>}
          </div>
        )}
      </div>
      <p className="text-xs text-gray-400 text-center">{result.emailed ? "We've emailed you a copy of these results." : "Keep this page: we couldn't email a copy this time."}</p>
    </div></div>
  );
}

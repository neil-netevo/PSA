import { useState } from "react";
import { base44 } from "@/api/base44Client";
import ITHealthCheckForm from "@/components/healthcheck/ITHealthCheckForm";
import ITHealthCheckGate from "@/components/healthcheck/ITHealthCheckGate";
import ITHealthCheckResults from "@/components/healthcheck/ITHealthCheckResults";
import { useCompany } from "@/lib/company";

export default function ITHealthCheck() {
  const co = useCompany();
  const [step, setStep] = useState("form"); // form | gate | results
  const [started, setStarted] = useState(false);
  const [answers, setAnswers] = useState({});
  const [submission, setSubmission] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const handleFormComplete = (allAnswers) => {
    setAnswers(allAnswers);
    setStep("gate");
  };

  const handleGateSubmit = async (contactDetails) => {
    setSubmitting(true);
    setError(null);
    try {
      const response = await base44.functions.invoke("submitHealthCheck", {
        answers,
        ...contactDetails,
      });
      setSubmission(response.data);
      setStep("results");
    } catch (err) {
      setError("Something went wrong submitting your health check. Please try again.");
    }
    setSubmitting(false);
  };

  // Landing page shown before starting the form
  if (step === "form" && !started) {
    return (
      <div className="min-h-screen flex flex-col" style={{ backgroundColor: "#f0f4f8" }}>
        {/* Header */}
        <header className="px-6 py-4 bg-white border-b border-gray-100">
          <div className="max-w-2xl mx-auto flex flex-col items-center gap-2">
            {co.company_logo_url ? <img src={co.company_logo_url} alt={co.company_name} className="h-12 w-auto object-contain" /> : <span className="text-xl font-bold text-white">{co.company_name}</span>}
            <span className="text-sm font-semibold text-gray-700">IT Health Check</span>
          </div>
        </header>

        <main className="flex-1 flex flex-col items-center justify-center px-6 py-16 text-center">
          {/* Badge */}
          <div className="inline-flex items-center gap-2 border border-gray-300 rounded-full px-4 py-1.5 text-xs font-semibold text-gray-500 tracking-widest mb-8 bg-white">
            FREE · 5 MINUTES · INSTANT RESULTS
          </div>

          {/* Headline */}
          <h1 className="text-4xl md:text-5xl font-black text-gray-900 leading-tight mb-2 max-w-xl">
            Is your business IT
          </h1>
          <h1 className="text-4xl md:text-5xl font-black leading-tight mb-6 max-w-xl" style={{ color: "#00BCD4" }}>
            safe and resilient?
          </h1>

          {/* Sub */}
          <p className="text-gray-500 max-w-md text-base leading-relaxed mb-12">
            Answer 25 quick questions across 5 key areas. Get an instant score, personalised recommendations, and a free consultation offer — all in under 5 minutes.
          </p>

          {/* Section tiles */}
          <div className="grid grid-cols-3 gap-3 max-w-lg w-full mb-10">
            {[
              { n: 1, label: "Business Basics" },
              { n: 2, label: "Cyber Security" },
              { n: 3, label: "Data Backup" },
              { n: 4, label: "IT Support" },
              { n: 5, label: "Business Risk" },
            ].map(({ n, label }) => (
              <div key={n} className={`bg-white rounded-xl border border-gray-200 px-4 py-3 flex items-center gap-2 text-left shadow-sm ${n === 4 || n === 5 ? (n === 4 ? "col-start-1" : "") : ""}`}>
                <span className="text-sm font-bold" style={{ color: "#00BCD4" }}>{n}</span>
                <span className="text-sm text-gray-700 font-medium">{label}</span>
              </div>
            ))}
          </div>

          {/* CTA */}
          <button
            onClick={() => setStarted(true)}
            className="w-full max-w-lg py-5 rounded-2xl text-white font-bold text-lg flex items-center justify-center gap-3 shadow-lg transition-opacity hover:opacity-90"
            style={{ background: "linear-gradient(135deg, #00BCD4 0%, #0097A7 100%)" }}
          >
            Start the Health Check →
          </button>
          <p className="text-xs text-gray-400 mt-3">Takes about 5 minutes. Results sent to your email.</p>
        </main>

        <footer className="text-center py-6 text-xs text-gray-400">
          © {new Date().getFullYear()} {co.company_name}{co.address_lines?.length ? ` · ${co.address_lines[co.address_lines.length - 1]}` : ""} ·{" "}
          <a href={`mailto:${co.company_support_email}`} style={{ color: "#00BCD4" }}>{co.company_support_email}</a>
        </footer>
      </div>
    );
  }

  return (
    <div className="min-h-screen" style={{ backgroundColor: "#f0f4f8" }}>
      {/* Header */}
      <header className="bg-white border-b border-gray-100 px-6 py-4">
        <div className="max-w-3xl mx-auto flex flex-col items-center gap-2">
          {co.company_logo_url ? <img src={co.company_logo_url} alt={co.company_name} className="h-12 w-auto object-contain" /> : <span className="text-xl font-bold text-white">{co.company_name}</span>}
          <span className="text-sm font-semibold text-gray-700">IT Health Check</span>
        </div>
      </header>

      <main>
        {step === "form" && <ITHealthCheckForm onComplete={handleFormComplete} />}
        {step === "gate" && (
          <div className="max-w-xl mx-auto px-4 py-8">
            <ITHealthCheckGate onSubmit={handleGateSubmit} submitting={submitting} error={error} />
          </div>
        )}
        {step === "results" && submission && (
          <div className="max-w-xl mx-auto px-4 py-8">
            <ITHealthCheckResults submission={submission} />
          </div>
        )}
      </main>

      <footer className="text-center py-8 text-xs text-gray-400">
        © {new Date().getFullYear()} {co.company_name}{co.address_lines?.length ? ` · ${co.address_lines[co.address_lines.length - 1]}` : ""} ·{" "}
        <a href={`mailto:${co.company_support_email}`} style={{ color: "#00BCD4" }}>{co.company_support_email}</a>
      </footer>
    </div>
  );
}
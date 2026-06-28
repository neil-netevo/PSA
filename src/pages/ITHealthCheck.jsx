import { useState } from "react";
import { base44 } from "@/api/base44Client";
import ITHealthCheckForm from "@/components/healthcheck/ITHealthCheckForm";
import ITHealthCheckGate from "@/components/healthcheck/ITHealthCheckGate";
import ITHealthCheckResults from "@/components/healthcheck/ITHealthCheckResults";

export default function ITHealthCheck() {
  const [step, setStep] = useState("form"); // form | gate | results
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

  return (
    <div className="min-h-screen" style={{ backgroundColor: "#0A2A35" }}>
      {/* Header */}
      <header className="border-b border-white/10 px-6 py-4">
        <div className="max-w-3xl mx-auto flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ backgroundColor: "#00BCD4" }}>
            <span className="text-white font-bold text-sm">CK</span>
          </div>
          <div>
            <div className="text-white font-semibold text-sm">ClickIT Group Ltd</div>
            <div className="text-xs" style={{ color: "#00BCD4" }}>IT Health Check</div>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-8">
        {step === "form" && (
          <ITHealthCheckForm onComplete={handleFormComplete} />
        )}
        {step === "gate" && (
          <ITHealthCheckGate
            onSubmit={handleGateSubmit}
            submitting={submitting}
            error={error}
          />
        )}
        {step === "results" && submission && (
          <ITHealthCheckResults submission={submission} />
        )}
      </main>

      <footer className="text-center py-8 text-xs text-white/30">
        © {new Date().getFullYear()} ClickIT Group Ltd · Rugeley, Staffordshire
      </footer>
    </div>
  );
}
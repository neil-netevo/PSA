import { useState } from "react";

export default function ITHealthCheckGate({ onSubmit, submitting, error }) {
  const [form, setForm] = useState({ contact_name: "", company_name: "", email: "", phone: "" });

  const valid = form.contact_name.trim() && form.company_name.trim() && form.email.includes("@");

  const handleSubmit = (e) => {
    e.preventDefault();
    if (valid) onSubmit(form);
  };

  return (
    <div className="max-w-md mx-auto">
      {/* Teaser */}
      <div className="text-center mb-8">
        <div
          className="w-16 h-16 rounded-2xl mx-auto mb-4 flex items-center justify-center text-3xl"
          style={{ backgroundColor: "rgba(0,188,212,0.15)", border: "1px solid rgba(0,188,212,0.3)" }}
        >
          🎯
        </div>
        <h2 className="text-2xl font-bold text-white mb-2">Almost there!</h2>
        <p className="text-sm" style={{ color: "rgba(255,255,255,0.6)" }}>
          Enter your details to unlock your personalised IT Health Check report.
          We'll also send a copy straight to your inbox.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl p-6 space-y-4"
        style={{ backgroundColor: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }}
      >
        <div>
          <label className="block text-xs font-medium mb-1.5" style={{ color: "rgba(255,255,255,0.6)" }}>
            Your Name <span style={{ color: "#00BCD4" }}>*</span>
          </label>
          <input
            type="text"
            required
            placeholder="e.g. Jane Smith"
            value={form.contact_name}
            onChange={(e) => setForm((f) => ({ ...f, contact_name: e.target.value }))}
            className="w-full rounded-lg px-4 py-2.5 text-sm outline-none transition-all"
            style={{
              backgroundColor: "rgba(255,255,255,0.07)",
              border: "1px solid rgba(255,255,255,0.12)",
              color: "white",
            }}
          />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1.5" style={{ color: "rgba(255,255,255,0.6)" }}>
            Company Name <span style={{ color: "#00BCD4" }}>*</span>
          </label>
          <input
            type="text"
            required
            placeholder="e.g. Acme Ltd"
            value={form.company_name}
            onChange={(e) => setForm((f) => ({ ...f, company_name: e.target.value }))}
            className="w-full rounded-lg px-4 py-2.5 text-sm outline-none"
            style={{
              backgroundColor: "rgba(255,255,255,0.07)",
              border: "1px solid rgba(255,255,255,0.12)",
              color: "white",
            }}
          />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1.5" style={{ color: "rgba(255,255,255,0.6)" }}>
            Work Email <span style={{ color: "#00BCD4" }}>*</span>
          </label>
          <input
            type="email"
            required
            placeholder="you@yourcompany.co.uk"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            className="w-full rounded-lg px-4 py-2.5 text-sm outline-none"
            style={{
              backgroundColor: "rgba(255,255,255,0.07)",
              border: "1px solid rgba(255,255,255,0.12)",
              color: "white",
            }}
          />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1.5" style={{ color: "rgba(255,255,255,0.6)" }}>
            Phone <span className="opacity-40">(optional)</span>
          </label>
          <input
            type="tel"
            placeholder="e.g. 01543 000000"
            value={form.phone}
            onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
            className="w-full rounded-lg px-4 py-2.5 text-sm outline-none"
            style={{
              backgroundColor: "rgba(255,255,255,0.07)",
              border: "1px solid rgba(255,255,255,0.12)",
              color: "white",
            }}
          />
        </div>

        {error && (
          <p className="text-xs text-red-400 rounded-lg px-3 py-2" style={{ backgroundColor: "rgba(239,68,68,0.1)" }}>
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={!valid || submitting}
          className="w-full py-3 rounded-xl font-semibold text-sm transition-all disabled:opacity-40"
          style={{ backgroundColor: "#00BCD4", color: "#0A2A35" }}
        >
          {submitting ? "Scoring your results…" : "Show My Results →"}
        </button>

        <p className="text-xs text-center" style={{ color: "rgba(255,255,255,0.3)" }}>
          We respect your privacy. Your data is used only to send your report and may be used to follow up.
        </p>
      </form>
    </div>
  );
}
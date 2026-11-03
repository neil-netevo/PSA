import { useCompany } from "@/lib/company";
export default function ITHealthCheckResults({ submission }) {
  const co = useCompany();
  const { score, rating, recommendations, highest_risk_flags, contact_name, company_name } = submission;

  const maxScore = 50;
  const pct = Math.round((score / maxScore) * 100);

  const bandConfig = {
    Good: { color: "#16A34A", bg: "#F0FDF4", border: "#86EFAC", label: "Your IT is in good shape", emoji: "✅" },
    Fair: { color: "#D97706", bg: "#FFFBEB", border: "#FCD34D", label: "Some gaps that need attention", emoji: "⚠️" },
    "At Risk": { color: "#DC2626", bg: "#FEF2F2", border: "#FCA5A5", label: "Your business has significant IT vulnerabilities", emoji: "🚨" },
  };

  const band = bandConfig[rating] || bandConfig["Fair"];

  return (
    <div style={{ backgroundColor: "#f0f4f8" }} className="min-h-screen px-4 py-6">
      <div className="max-w-xl mx-auto space-y-5">

        {/* Logo */}
        <div className="flex justify-center">
          {co.company_logo_url ? <img src={co.company_logo_url} alt={co.company_name} className="h-12 w-auto object-contain" /> : <span className="text-xl font-bold text-white">{co.company_name}</span>}
        </div>

        {/* Score card */}
        <div className="bg-white rounded-2xl p-8 text-center shadow-sm border border-gray-100">
          <p className="text-sm font-medium text-gray-500 mb-2">{band.emoji} Your IT Health Score</p>
          <div className="flex items-end justify-center gap-2 mb-1">
            <span className="font-black" style={{ fontSize: 80, lineHeight: 1, color: band.color }}>{score}</span>
            <span className="text-2xl font-light mb-3 text-gray-400">/ {maxScore}</span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-gray-100 mx-auto max-w-xs mb-4">
            <div className="h-2.5 rounded-full transition-all duration-1000" style={{ width: `${pct}%`, backgroundColor: band.color }} />
          </div>
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-sm font-semibold"
            style={{ backgroundColor: band.bg, border: `1px solid ${band.border}`, color: band.color }}>
            {rating}
          </div>
          <p className="mt-3 text-sm text-gray-600">{band.label}</p>
        </div>

        {/* Personalised greeting */}
        <div className="bg-white rounded-xl px-5 py-4 shadow-sm border border-gray-100">
          <p className="text-gray-700 text-sm leading-relaxed">
            Hi <strong className="text-gray-900">{contact_name}</strong>, based on your answers for{" "}
            <strong className="text-gray-900">{company_name}</strong>, here's what we found and recommend:
          </p>
        </div>

        {/* Highest risk flags */}
        {highest_risk_flags?.length > 0 && (
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100">
            <h3 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
              <span>🚩</span> Highest Risk Areas
            </h3>
            <div className="space-y-2">
              {highest_risk_flags.map((flag, i) => (
                <div key={i} className="flex items-start gap-3 rounded-lg px-4 py-3 text-sm text-red-700"
                  style={{ backgroundColor: "#FEF2F2", border: "1px solid #FCA5A5" }}>
                  <span className="mt-0.5 text-red-500 shrink-0">✕</span>
                  {flag}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Recommendations */}
        {recommendations?.length > 0 && (
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100">
            <h3 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
              <span>💡</span> Personalised Recommendations
            </h3>
            <div className="space-y-2">
              {recommendations.map((rec, i) => (
                <div key={i} className="flex items-start gap-3 rounded-lg px-4 py-3 text-sm text-gray-700"
                  style={{ backgroundColor: "#E0F7FA", border: "1px solid #80DEEA" }}>
                  <span style={{ color: "#00BCD4" }} className="mt-0.5 shrink-0 font-bold">→</span>
                  {rec}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* CTA */}
        <div className="bg-white rounded-2xl p-6 text-center shadow-sm border border-gray-100">
          <h3 className="text-gray-900 font-bold text-lg mb-2">Ready to fix these gaps?</h3>
          <p className="text-gray-500 text-sm mb-5">
            Book a free 30-minute consultation with one of our IT specialists. No pressure — just expert advice.
          </p>
          <a
            href={`mailto:${co.company_support_email}?subject=IT Health Check - Free Consultation Request`}
            className="inline-block px-8 py-3 rounded-xl font-semibold text-sm text-white transition-all hover:opacity-90"
            style={{ backgroundColor: "#00BCD4" }}
          >
            Book a Free Consultation →
          </a>
          <p className="text-xs mt-3 text-gray-400">A copy of your results has been emailed to you.</p>
        </div>

        {/* Bands legend */}
        <div className="grid grid-cols-3 gap-3 text-center">
          {[
            { label: "Good", range: "40–50", color: "#16A34A", bg: "#F0FDF4" },
            { label: "Fair", range: "25–39", color: "#D97706", bg: "#FFFBEB" },
            { label: "At Risk", range: "0–24", color: "#DC2626", bg: "#FEF2F2" },
          ].map((b) => (
            <div key={b.label} className="rounded-lg py-3 px-2 border border-gray-100"
              style={{ backgroundColor: b.bg }}>
              <div className="text-xs font-semibold mb-0.5" style={{ color: b.color }}>{b.label}</div>
              <div className="text-xs text-gray-500">{b.range} / 50</div>
            </div>
          ))}
        </div>

      </div>
    </div>
  );
}
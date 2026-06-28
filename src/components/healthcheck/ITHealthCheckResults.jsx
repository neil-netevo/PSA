export default function ITHealthCheckResults({ submission }) {
  const { score, rating, recommendations, highest_risk_flags, contact_name, company_name } = submission;

  const maxScore = 50;
  const pct = Math.round((score / maxScore) * 100);

  const bandConfig = {
    Good: {
      color: "#22C55E",
      bg: "rgba(34,197,94,0.12)",
      border: "rgba(34,197,94,0.3)",
      label: "Your IT is in good shape",
      emoji: "✅",
    },
    Fair: {
      color: "#F59E0B",
      bg: "rgba(245,158,11,0.12)",
      border: "rgba(245,158,11,0.3)",
      label: "Some gaps that need attention",
      emoji: "⚠️",
    },
    "At Risk": {
      color: "#EF4444",
      bg: "rgba(239,68,68,0.12)",
      border: "rgba(239,68,68,0.3)",
      label: "Your business has significant IT vulnerabilities",
      emoji: "🚨",
    },
  };

  const band = bandConfig[rating] || bandConfig["Fair"];

  return (
    <div className="space-y-6">
      {/* Score card */}
      <div
        className="rounded-2xl p-8 text-center"
        style={{ backgroundColor: band.bg, border: `1px solid ${band.border}` }}
      >
        <p className="text-sm font-medium mb-2" style={{ color: "rgba(255,255,255,0.6)" }}>
          {band.emoji} Your IT Health Score
        </p>
        <div className="flex items-end justify-center gap-2 mb-1">
          <span className="font-black" style={{ fontSize: 80, lineHeight: 1, color: band.color }}>
            {score}
          </span>
          <span className="text-2xl font-light mb-3" style={{ color: "rgba(255,255,255,0.4)" }}>
            / {maxScore}
          </span>
        </div>
        {/* Score bar */}
        <div className="w-full h-2 rounded-full mx-auto max-w-xs mb-4" style={{ backgroundColor: "rgba(255,255,255,0.1)" }}>
          <div
            className="h-2 rounded-full transition-all duration-1000"
            style={{ width: `${pct}%`, backgroundColor: band.color }}
          />
        </div>
        <div
          className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-sm font-semibold"
          style={{ backgroundColor: band.bg, border: `1px solid ${band.border}`, color: band.color }}
        >
          {rating}
        </div>
        <p className="mt-3 text-sm" style={{ color: "rgba(255,255,255,0.7)" }}>
          {band.label}
        </p>
      </div>

      {/* Personalised greeting */}
      <div
        className="rounded-xl px-5 py-4"
        style={{ backgroundColor: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}
      >
        <p className="text-white/80 text-sm leading-relaxed">
          Hi <strong className="text-white">{contact_name}</strong>, based on your answers for{" "}
          <strong className="text-white">{company_name}</strong>, here's what we found and recommend:
        </p>
      </div>

      {/* Highest risk flags */}
      {highest_risk_flags?.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <span>🚩</span> Highest Risk Areas
          </h3>
          <div className="space-y-2">
            {highest_risk_flags.map((flag, i) => (
              <div
                key={i}
                className="flex items-start gap-3 rounded-lg px-4 py-3 text-sm"
                style={{ backgroundColor: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.2)", color: "#FCA5A5" }}
              >
                <span className="mt-0.5 text-red-400 shrink-0">✕</span>
                {flag}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recommendations */}
      {recommendations?.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <span>💡</span> Personalised Recommendations
          </h3>
          <div className="space-y-2">
            {recommendations.map((rec, i) => (
              <div
                key={i}
                className="flex items-start gap-3 rounded-lg px-4 py-3 text-sm"
                style={{ backgroundColor: "rgba(0,188,212,0.07)", border: "1px solid rgba(0,188,212,0.2)", color: "rgba(255,255,255,0.85)" }}
              >
                <span style={{ color: "#00BCD4" }} className="mt-0.5 shrink-0">→</span>
                {rec}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* CTA */}
      <div
        className="rounded-2xl p-6 text-center"
        style={{ backgroundColor: "rgba(0,188,212,0.08)", border: "1px solid rgba(0,188,212,0.25)" }}
      >
        <h3 className="text-white font-bold text-lg mb-2">Ready to fix these gaps?</h3>
        <p className="text-white/60 text-sm mb-5">
          Book a free 30-minute consultation with one of our IT specialists. No pressure — just expert advice.
        </p>
        <a
          href="mailto:support@clickitservice.co.uk?subject=IT Health Check - Free Consultation Request"
          className="inline-block px-8 py-3 rounded-xl font-semibold text-sm transition-all hover:opacity-90"
          style={{ backgroundColor: "#00BCD4", color: "#0A2A35" }}
        >
          Book a Free Consultation →
        </a>
        <p className="text-xs mt-3" style={{ color: "rgba(255,255,255,0.35)" }}>
          A copy of your results has been emailed to you.
        </p>
      </div>

      {/* Bands legend */}
      <div className="grid grid-cols-3 gap-3 text-center">
        {[
          { label: "Good", range: "40–50", color: "#22C55E" },
          { label: "Fair", range: "25–39", color: "#F59E0B" },
          { label: "At Risk", range: "0–24", color: "#EF4444" },
        ].map((b) => (
          <div
            key={b.label}
            className="rounded-lg py-3 px-2"
            style={{ backgroundColor: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}
          >
            <div className="text-xs font-semibold mb-0.5" style={{ color: b.color }}>{b.label}</div>
            <div className="text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>{b.range} / 50</div>
          </div>
        ))}
      </div>
    </div>
  );
}
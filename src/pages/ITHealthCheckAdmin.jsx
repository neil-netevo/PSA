import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { ArrowLeft, TrendingUp, Users, AlertTriangle, CheckCircle } from "lucide-react";

const bandColor = { Good: "text-green-400", Fair: "text-amber-400", "At Risk": "text-red-400" };
const bandBg = { Good: "bg-green-400/10 border-green-400/30 text-green-400", Fair: "bg-amber-400/10 border-amber-400/30 text-amber-400", "At Risk": "bg-red-400/10 border-red-400/30 text-red-400" };

export default function ITHealthCheckAdmin() {
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    base44.entities.ITHealthCheck.list("-submitted_at", 200).then((data) => {
      setSubmissions(data);
      setLoading(false);
    });
  }, []);

  const avg = submissions.length
    ? Math.round(submissions.reduce((s, x) => s + (x.score || 0), 0) / submissions.length)
    : 0;
  const atRisk = submissions.filter((s) => s.rating === "At Risk").length;
  const fair = submissions.filter((s) => s.rating === "Fair").length;
  const good = submissions.filter((s) => s.rating === "Good").length;

  if (selected) {
    return <SubmissionDetail submission={selected} onBack={() => setSelected(null)} />;
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-foreground">IT Health Check — Submissions</h1>
        <p className="text-muted-foreground text-sm mt-1">All public health check submissions, sorted by newest first.</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        {[
          { label: "Total Leads", value: submissions.length, icon: <Users className="h-4 w-4" />, color: "text-primary" },
          { label: "Avg Score", value: `${avg}/50`, icon: <TrendingUp className="h-4 w-4" />, color: "text-blue-500" },
          { label: "At Risk", value: atRisk, icon: <AlertTriangle className="h-4 w-4" />, color: "text-red-500" },
          { label: "Good", value: good, icon: <CheckCircle className="h-4 w-4" />, color: "text-green-500" },
        ].map((s) => (
          <div key={s.label} className="bg-card border border-border rounded-xl p-4">
            <div className={`${s.color} mb-2`}>{s.icon}</div>
            <div className="text-2xl font-bold text-foreground">{s.value}</div>
            <div className="text-xs text-muted-foreground">{s.label}</div>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-32">
          <div className="animate-spin h-6 w-6 border-b-2 border-primary rounded-full" />
        </div>
      ) : submissions.length === 0 ? (
        <div className="bg-card border border-border rounded-xl p-12 text-center">
          <p className="text-muted-foreground">No submissions yet. Share your health check link to get started.</p>
          <p className="text-xs text-muted-foreground mt-2 font-mono">/it-health-check</p>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted border-b border-border">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Date</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Company</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Contact</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Email</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Phone</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Score</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Rating</th>
              </tr>
            </thead>
            <tbody>
              {submissions.map((s) => (
                <tr
                  key={s.id}
                  className="border-b border-border hover:bg-muted/40 cursor-pointer transition-colors"
                  onClick={() => setSelected(s)}
                >
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {s.submitted_at ? new Date(s.submitted_at).toLocaleString("en-GB") : new Date(s.created_date).toLocaleString("en-GB")}
                  </td>
                  <td className="px-4 py-3 font-medium text-foreground">{s.company_name}</td>
                  <td className="px-4 py-3 text-sm">{s.contact_name}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{s.email}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{s.phone || "—"}</td>
                  <td className="px-4 py-3 font-bold text-sm">
                    <span className={bandColor[s.rating] || "text-foreground"}>{s.score}</span>
                    <span className="text-muted-foreground font-normal">/50</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-xs px-2 py-1 rounded-full border font-medium ${bandBg[s.rating] || ""}`}>
                      {s.rating}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function SubmissionDetail({ submission, onBack }) {
  const { contact_name, company_name, email, phone, score, rating, recommendations, highest_risk_flags, answers, submitted_at } = submission;

  const bandColors = { Good: "#22C55E", Fair: "#F59E0B", "At Risk": "#EF4444" };
  const color = bandColors[rating] || "#F59E0B";

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <button onClick={onBack} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors">
        <ArrowLeft className="h-4 w-4" /> Back to submissions
      </button>

      <div className="space-y-5">
        {/* Header */}
        <div className="bg-card border border-border rounded-xl p-5">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-xl font-bold text-foreground">{company_name}</h2>
              <p className="text-muted-foreground text-sm">{contact_name} · {email} {phone ? `· ${phone}` : ""}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {submitted_at ? new Date(submitted_at).toLocaleString("en-GB") : ""}
              </p>
            </div>
            <div className="text-right">
              <div className="text-4xl font-black" style={{ color }}>{score}<span className="text-lg font-light text-muted-foreground">/50</span></div>
              <span className={`text-xs px-2 py-1 rounded-full border font-medium ${bandBg[rating] || ""}`}>{rating}</span>
            </div>
          </div>
        </div>

        {/* Risk flags */}
        {highest_risk_flags?.length > 0 && (
          <div className="bg-red-500/5 border border-red-500/20 rounded-xl p-4">
            <h3 className="text-sm font-semibold text-red-400 mb-3">🚩 Highest Risk Flags</h3>
            <ul className="space-y-1.5">
              {highest_risk_flags.map((f, i) => (
                <li key={i} className="text-sm text-red-300 flex gap-2"><span>✕</span>{f}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Recommendations */}
        {recommendations?.length > 0 && (
          <div className="bg-card border border-border rounded-xl p-4">
            <h3 className="text-sm font-semibold text-foreground mb-3">💡 Recommendations Sent</h3>
            <ul className="space-y-2">
              {recommendations.map((r, i) => (
                <li key={i} className="text-sm text-muted-foreground flex gap-2 leading-relaxed"><span className="text-primary mt-0.5 shrink-0">→</span>{r}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Full answers */}
        {answers && (
          <div className="bg-card border border-border rounded-xl p-4">
            <h3 className="text-sm font-semibold text-foreground mb-3">📋 Full Answer Breakdown</h3>
            <div className="space-y-1">
              {Object.entries(answers).map(([key, val]) => {
                const v = Number(val);
                const scoreColor = v === 0 ? "text-red-400 bg-red-500/10" : v === 1 ? "text-amber-400 bg-amber-500/10" : "text-green-400 bg-green-500/10";
                const scoreLabel = v === 0 ? "At Risk" : v === 1 ? "Fair" : "Good";
                return (
                  <div key={key} className="flex items-center justify-between py-1.5 border-b border-border/50 last:border-0">
                    <span className="text-xs text-muted-foreground capitalize">{key.replace(/_/g, " ")}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${scoreColor}`}>{scoreLabel} ({v})</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
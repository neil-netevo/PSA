import { useState } from "react";

const SECTIONS = [
  {
    id: "basics",
    title: "The Basics",
    icon: "🖥️",
    questions: [
      {
        id: "user_count",
        text: "How many people use IT systems in your business?",
        options: [
          { label: "1–5", value: 2 },
          { label: "6–25", value: 1 },
          { label: "26+", value: 0 },
        ],
      },
      {
        id: "device_management",
        text: "How are your devices managed?",
        options: [
          { label: "Centrally managed (MDM/RMM)", value: 2 },
          { label: "Some oversight but not fully managed", value: 1 },
          { label: "Staff manage their own devices", value: 0 },
        ],
      },
      {
        id: "dedicated_it",
        text: "Do you have a dedicated IT person or managed IT provider?",
        options: [
          { label: "Yes, a managed IT provider", value: 2 },
          { label: "Yes, an internal IT person", value: 1 },
          { label: "No — we handle IT ourselves", value: 0 },
        ],
      },
      {
        id: "software_updates",
        text: "How often are your devices patched / updated?",
        options: [
          { label: "Automatically / regularly", value: 2 },
          { label: "Occasionally / manually", value: 1 },
          { label: "Rarely or never", value: 0 },
        ],
      },
      {
        id: "asset_inventory",
        text: "Do you maintain an inventory of your IT assets?",
        options: [
          { label: "Yes, fully documented", value: 2 },
          { label: "Partially", value: 1 },
          { label: "No", value: 0 },
        ],
      },
    ],
  },
  {
    id: "security",
    title: "Security",
    icon: "🔒",
    questions: [
      {
        id: "mfa",
        text: "Is multi-factor authentication (MFA) enabled on your accounts?",
        options: [
          { label: "Yes, across all accounts", value: 2 },
          { label: "Yes, but only on some accounts", value: 1 },
          { label: "No", value: 0 },
        ],
      },
      {
        id: "antivirus",
        text: "Do you use business-grade antivirus / endpoint protection?",
        options: [
          { label: "Yes, managed / business-grade", value: 2 },
          { label: "Yes, basic consumer antivirus", value: 1 },
          { label: "No", value: 0 },
        ],
      },
      {
        id: "phishing_history",
        text: "Has your business experienced a phishing attack or data breach?",
        options: [
          { label: "No, never", value: 2 },
          { label: "Possibly / unsure", value: 1 },
          { label: "Yes", value: 0 },
        ],
      },
      {
        id: "email_filtering",
        text: "Do you have email filtering / spam protection in place?",
        options: [
          { label: "Yes, advanced filtering", value: 2 },
          { label: "Basic filtering only", value: 1 },
          { label: "No", value: 0 },
        ],
      },
      {
        id: "cyber_essentials",
        text: "Are you Cyber Essentials certified or working towards it?",
        options: [
          { label: "Yes, certified", value: 2 },
          { label: "Working towards it", value: 1 },
          { label: "No", value: 0 },
        ],
      },
    ],
  },
  {
    id: "backup",
    title: "Backup & Recovery",
    icon: "💾",
    questions: [
      {
        id: "backs_up",
        text: "Do you regularly back up your business data?",
        options: [
          { label: "Yes, automated daily backups", value: 2 },
          { label: "Yes, but manually / infrequently", value: 1 },
          { label: "No", value: 0 },
        ],
      },
      {
        id: "backup_location",
        text: "Where are your backups stored?",
        options: [
          { label: "Offsite / cloud (separate location)", value: 2 },
          { label: "On-site only", value: 1 },
          { label: "We don't back up", value: 0 },
        ],
      },
      {
        id: "restore_test",
        text: "When did you last test restoring from a backup?",
        options: [
          { label: "Within the last 3 months", value: 2 },
          { label: "Over 6 months ago", value: 1 },
          { label: "Never / don't know", value: 0 },
        ],
      },
      {
        id: "m365_backup",
        text: "Do you back up your Microsoft 365 or Google Workspace data?",
        options: [
          { label: "Yes, with a third-party tool", value: 2 },
          { label: "We rely on Microsoft/Google's built-in retention", value: 1 },
          { label: "No / not applicable", value: 0 },
        ],
      },
      {
        id: "ransomware_protection",
        text: "Do you have protection against ransomware (immutable backups or similar)?",
        options: [
          { label: "Yes", value: 2 },
          { label: "Unsure", value: 1 },
          { label: "No", value: 0 },
        ],
      },
    ],
  },
  {
    id: "support",
    title: "IT Support",
    icon: "🛠️",
    questions: [
      {
        id: "support_model",
        text: "How do you currently handle IT support?",
        options: [
          { label: "Managed service provider (MSP)", value: 2 },
          { label: "Break-fix / ad-hoc support", value: 1 },
          { label: "We manage it ourselves", value: 0 },
        ],
      },
      {
        id: "response_time",
        text: "What is your typical IT issue response time?",
        options: [
          { label: "Under 1 hour (SLA in place)", value: 2 },
          { label: "Same day / next day", value: 1 },
          { label: "Days or unknown", value: 0 },
        ],
      },
      {
        id: "recent_outage",
        text: "Have you experienced a significant IT outage in the last 12 months?",
        options: [
          { label: "No", value: 2 },
          { label: "Minor disruption only", value: 1 },
          { label: "Yes, significant downtime", value: 0 },
        ],
      },
      {
        id: "staff_training",
        text: "Do your staff receive cybersecurity awareness training?",
        options: [
          { label: "Yes, regularly", value: 2 },
          { label: "Occasionally / ad-hoc", value: 1 },
          { label: "No", value: 0 },
        ],
      },
      {
        id: "it_budget",
        text: "Do you have a planned IT budget or roadmap?",
        options: [
          { label: "Yes, a formal budget and roadmap", value: 2 },
          { label: "Informal / reactive spending", value: 1 },
          { label: "No planned budget", value: 0 },
        ],
      },
    ],
  },
  {
    id: "risk",
    title: "Business Risk",
    icon: "⚠️",
    questions: [
      {
        id: "sensitive_data",
        text: "Does your business store sensitive customer or financial data?",
        options: [
          { label: "Yes, fully compliant with GDPR / regulations", value: 2 },
          { label: "Yes, but compliance is uncertain", value: 1 },
          { label: "Yes, with no formal data protection", value: 0 },
        ],
      },
      {
        id: "regulatory",
        text: "Are you subject to any regulatory compliance requirements?",
        options: [
          { label: "Yes, and we are fully compliant", value: 2 },
          { label: "Yes, but partially compliant", value: 1 },
          { label: "No / unsure", value: 0 },
        ],
      },
      {
        id: "cyber_insurance",
        text: "Do you have cyber liability insurance?",
        options: [
          { label: "Yes", value: 2 },
          { label: "Unsure / checking", value: 1 },
          { label: "No", value: 0 },
        ],
      },
      {
        id: "business_continuity",
        text: "Do you have a Business Continuity / Disaster Recovery plan?",
        options: [
          { label: "Yes, tested and documented", value: 2 },
          { label: "Informal / undocumented", value: 1 },
          { label: "No", value: 0 },
        ],
      },
      {
        id: "password_policy",
        text: "Does your business enforce a password policy?",
        options: [
          { label: "Yes, with a password manager", value: 2 },
          { label: "Basic policy but not enforced", value: 1 },
          { label: "No", value: 0 },
        ],
      },
    ],
  },
];

export default function ITHealthCheckForm({ onComplete }) {
  const [sectionIndex, setSectionIndex] = useState(0);
  const [answers, setAnswers] = useState({});

  const section = SECTIONS[sectionIndex];
  const totalQuestions = SECTIONS.reduce((sum, s) => sum + s.questions.length, 0);
  const answeredSoFar = Object.keys(answers).length;
  const progress = Math.round((answeredSoFar / totalQuestions) * 100);

  const sectionAnswered = section.questions.every((q) => answers[q.id] !== undefined);

  const handleAnswer = (qId, value) => {
    setAnswers((prev) => ({ ...prev, [qId]: value }));
  };

  const handleNext = () => {
    if (sectionIndex < SECTIONS.length - 1) {
      setSectionIndex((i) => i + 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      onComplete(answers);
    }
  };

  const handleBack = () => {
    if (sectionIndex > 0) setSectionIndex((i) => i - 1);
  };

  return (
    <div>
      {/* Intro */}
      {sectionIndex === 0 && answeredSoFar === 0 && (
        <div className="text-center mb-10">
          <h1 className="text-3xl font-bold text-white mb-3">
            IT Health Check
          </h1>
          <p className="text-white/70 max-w-xl mx-auto text-sm leading-relaxed">
            Answer 25 quick questions across 5 categories. Takes about 3 minutes.
            You'll get an instant scored result with personalised recommendations —
            completely free, no obligation.
          </p>
        </div>
      )}

      {/* Progress bar */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs text-white/50">
            Section {sectionIndex + 1} of {SECTIONS.length}
          </span>
          <span className="text-xs font-semibold" style={{ color: "#00BCD4" }}>
            {progress}% complete
          </span>
        </div>
        <div className="w-full h-1.5 rounded-full bg-white/10">
          <div
            className="h-1.5 rounded-full transition-all duration-500"
            style={{ width: `${progress}%`, backgroundColor: "#00BCD4" }}
          />
        </div>
        {/* Section tabs */}
        <div className="flex gap-1 mt-3">
          {SECTIONS.map((s, i) => (
            <div
              key={s.id}
              className="flex-1 h-1 rounded-full transition-all"
              style={{
                backgroundColor:
                  i < sectionIndex
                    ? "#00BCD4"
                    : i === sectionIndex
                    ? "#00BCD4AA"
                    : "rgba(255,255,255,0.1)",
              }}
            />
          ))}
        </div>
      </div>

      {/* Section header */}
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-1">
          <span className="text-2xl">{section.icon}</span>
          <h2 className="text-xl font-bold text-white">{section.title}</h2>
        </div>
      </div>

      {/* Questions */}
      <div className="space-y-5">
        {section.questions.map((q, qi) => (
          <div
            key={q.id}
            className="rounded-xl p-5"
            style={{ backgroundColor: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)" }}
          >
            <p className="text-white font-medium mb-4 text-sm leading-relaxed">
              <span className="mr-2 opacity-40 text-xs">
                Q{SECTIONS.slice(0, sectionIndex).reduce((s, sec) => s + sec.questions.length, 0) + qi + 1}
              </span>
              {q.text}
            </p>
            <div className="space-y-2">
              {q.options.map((opt) => {
                const selected = answers[q.id] === opt.value;
                return (
                  <button
                    key={opt.label}
                    onClick={() => handleAnswer(q.id, opt.value)}
                    className="w-full text-left px-4 py-3 rounded-lg text-sm transition-all"
                    style={{
                      backgroundColor: selected ? "#00BCD4" : "rgba(255,255,255,0.06)",
                      border: selected ? "1px solid #00BCD4" : "1px solid rgba(255,255,255,0.1)",
                      color: selected ? "#0A2A35" : "rgba(255,255,255,0.85)",
                      fontWeight: selected ? 600 : 400,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Navigation */}
      <div className="flex items-center justify-between mt-8">
        <button
          onClick={handleBack}
          disabled={sectionIndex === 0}
          className="px-5 py-2.5 rounded-lg text-sm font-medium transition-all disabled:opacity-30"
          style={{ color: "rgba(255,255,255,0.6)", border: "1px solid rgba(255,255,255,0.15)" }}
        >
          ← Back
        </button>
        <button
          onClick={handleNext}
          disabled={!sectionAnswered}
          className="px-6 py-2.5 rounded-lg text-sm font-semibold transition-all disabled:opacity-30"
          style={{
            backgroundColor: sectionAnswered ? "#00BCD4" : "rgba(0,188,212,0.3)",
            color: "#0A2A35",
          }}
        >
          {sectionIndex === SECTIONS.length - 1 ? "See My Results →" : "Next Section →"}
        </button>
      </div>
    </div>
  );
}
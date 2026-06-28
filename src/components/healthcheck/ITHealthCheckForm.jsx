import { useState } from "react";

const SECTIONS = [
  {
    id: "basics",
    title: "Business Basics",
    subtitle: "Tell us about your organisation",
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
    title: "Cyber Security",
    subtitle: "How well protected is your business?",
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
    title: "Data Backup",
    subtitle: "How safe is your data?",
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
    subtitle: "How is your IT managed day-to-day?",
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
    subtitle: "Understanding your risk exposure",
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
      setTimeout(() => {
        window.scrollTo({ top: 0, behavior: "smooth" });
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
      }, 0);
    } else {
      onComplete(answers);
    }
  };

  const handleBack = () => {
    if (sectionIndex > 0) setSectionIndex((i) => i - 1);
  };

  return (
    <div style={{ backgroundColor: "#f0f4f8" }} className="min-h-screen px-4 py-6">
      <div className="max-w-xl mx-auto">
        {/* Step label + progress */}
        <div className="mb-5">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-semibold tracking-wide" style={{ color: "#00BCD4" }}>
              STEP {sectionIndex + 1} OF {SECTIONS.length}
            </span>
            <span className="text-xs font-semibold text-gray-500">{progress}%</span>
          </div>
          <div className="w-full h-2 rounded-full bg-gray-200">
            <div
              className="h-2 rounded-full transition-all duration-500"
              style={{ width: `${progress}%`, backgroundColor: "#00BCD4" }}
            />
          </div>
          <h2 className="text-xl font-black text-gray-900 mt-3">{section.title}</h2>
          <p className="text-sm text-gray-500">{section.subtitle}</p>
        </div>

        {/* Questions */}
        <div className="space-y-6">
          {section.questions.map((q) => (
            <div key={q.id} className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100">
              <p className="text-sm font-bold text-gray-800 mb-4">{q.text}</p>
              <div className="space-y-2">
                {q.options.map((opt) => {
                  const selected = answers[q.id] === opt.value;
                  return (
                    <button
                      key={opt.label}
                      onClick={() => handleAnswer(q.id, opt.value)}
                      className="w-full text-left px-4 py-3 rounded-xl text-sm flex items-center gap-3 transition-all border"
                      style={{
                        backgroundColor: selected ? "#E0F7FA" : "#fff",
                        borderColor: selected ? "#00BCD4" : "#e5e7eb",
                        color: selected ? "#007B8A" : "#374151",
                      }}
                    >
                      {/* Radio circle */}
                      <span
                        className="flex-shrink-0 w-4 h-4 rounded-full border-2 flex items-center justify-center"
                        style={{ borderColor: selected ? "#00BCD4" : "#d1d5db" }}
                      >
                        {selected && (
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: "#00BCD4" }} />
                        )}
                      </span>
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Navigation */}
        <div className="flex items-center gap-3 mt-8">
          <button
            onClick={handleBack}
            disabled={sectionIndex === 0}
            className="px-5 py-3 rounded-xl text-sm font-medium border border-gray-300 bg-white text-gray-600 disabled:opacity-30 hover:bg-gray-50 transition-colors"
          >
            ← Back
          </button>
          <button
            onClick={handleNext}
            disabled={!sectionAnswered}
            className="flex-1 py-3 rounded-xl text-sm font-bold text-white transition-all disabled:opacity-40"
            style={{ backgroundColor: "#00BCD4" }}
          >
            {sectionIndex === SECTIONS.length - 1 ? "See My Results →" : "Next Section →"}
          </button>
        </div>
      </div>
    </div>
  );
}
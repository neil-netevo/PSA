import HealthCheckRunner from "@/components/healthcheck/HealthCheckRunner";
import { useCompany } from "@/lib/company";

/** Public: Cyber Essentials Readiness Check (portal host, /cyber-essentials-check). */
export default function CyberEssentialsCheck() {
  const co = useCompany();
  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: "#f0f4f8" }}>
      <header className="px-6 py-4 bg-white border-b border-gray-100">
        <div className="max-w-2xl mx-auto flex flex-col items-center gap-2">
          {co.company_logo_url ? <img src={co.company_logo_url} alt={co.company_name} className="h-12 w-auto object-contain" /> : <span className="text-xl font-bold text-gray-900">{co.company_name}</span>}
          <span className="text-sm font-semibold text-gray-700">Cyber Essentials Readiness Check</span>
        </div>
      </header>
      <div className="flex-1"><HealthCheckRunner check="cyber-essentials" /></div>
      <footer className="text-center py-6 text-xs text-gray-400 px-4">
        © {new Date().getFullYear()} {co.company_name} · Netevo helps businesses get their IT ready; Cyber Essentials certification itself is awarded by an accredited certification body.
        {co.company_support_email && <> · <a href={`mailto:${co.company_support_email}`} style={{ color: "#00BCD4" }}>{co.company_support_email}</a></>}
      </footer>
    </div>
  );
}

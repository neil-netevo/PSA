import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { ChevronDown } from "lucide-react";

let cachedDomains = null;

async function loadDomains() {
  if (cachedDomains) return cachedDomains;
  const rows = await base44.entities.AppSetting.filter({ key: "email_domains", category: "crm" });
  try {
    cachedDomains = rows[0] ? JSON.parse(rows[0].value) : [];
  } catch {
    cachedDomains = [];
  }
  return cachedDomains;
}

/**
 * Split email input: local-part text box + domain dropdown.
 * value / onChange work with a normal full email string.
 */
export default function EmailDomainInput({ value = "", onChange, onBlur, className = "", placeholder = "name" }) {
  const [domains, setDomains] = useState([]);
  const [open, setOpen] = useState(false);
  const dropRef = useRef(null);

  // Parse the current value
  const atIdx = value.indexOf("@");
  const localPart = atIdx >= 0 ? value.slice(0, atIdx) : value;
  const domainPart = atIdx >= 0 ? value.slice(atIdx + 1) : "";

  useEffect(() => {
    loadDomains().then(setDomains);
  }, []);

  useEffect(() => {
    const handler = (e) => {
      if (dropRef.current && !dropRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const emit = (local, domain) => {
    const full = domain ? `${local}@${domain}` : local;
    onChange(full);
  };

  const handleLocalChange = (e) => {
    const raw = e.target.value;
    // If user types @ themselves, split and open dropdown
    const atPos = raw.indexOf("@");
    if (atPos >= 0) {
      emit(raw.slice(0, atPos), raw.slice(atPos + 1) || domainPart);
    } else {
      emit(raw, domainPart);
    }
  };

  const selectDomain = (d) => {
    emit(localPart, d);
    setOpen(false);
  };

  return (
    <div className={`flex items-stretch rounded-md border border-input bg-background overflow-visible ${className}`} ref={dropRef}>
      {/* Local part */}
      <input
        type="text"
        value={localPart}
        onChange={handleLocalChange}
        onBlur={onBlur ? (e) => onBlur({ ...e, target: { ...e.target, value } }) : undefined}
        placeholder={placeholder}
        className="flex-1 min-w-0 bg-transparent px-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
      />

      {/* Separator */}
      <span className="flex items-center text-muted-foreground text-sm select-none px-0.5">@</span>

      {/* Domain part + dropdown */}
      <div className="relative flex items-stretch">
        <input
          type="text"
          value={domainPart}
          onChange={e => emit(localPart, e.target.value)}
          placeholder="domain.com"
          className="w-36 bg-transparent px-2 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
        {domains.length > 0 && (
          <button
            type="button"
            onClick={() => setOpen(o => !o)}
            className="flex items-center px-1.5 text-muted-foreground hover:text-foreground transition-colors border-l border-input"
            tabIndex={-1}
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        )}
        {open && domains.length > 0 && (
          <div className="absolute top-full right-0 mt-1 bg-card border border-border rounded-lg shadow-xl z-50 min-w-[180px] max-h-56 overflow-y-auto">
            {domains.map(d => (
              <button
                key={d}
                type="button"
                onMouseDown={() => selectDomain(d)}
                className="w-full text-left px-3 py-2 text-sm hover:bg-muted transition-colors text-foreground"
              >
                @{d}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
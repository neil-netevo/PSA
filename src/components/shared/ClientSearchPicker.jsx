import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { Search, Building2, CheckCircle2, X, Loader2, UserPlus } from "lucide-react";
import { Input } from "@/components/ui/input";
import ClientFormModal from "@/components/clients/ClientFormModal";

function getDisplayName(client) {
  return client.company_name || [client.first_name, client.last_name].filter(Boolean).join(" ") || "Unnamed Client";
}

/**
 * Shared client search picker.
 * Props:
 *   value        - currently selected client id
 *   onChange     - (clientId, clientObject) => void
 *   clients      - optional pre-loaded clients array (if omitted, loads from DB)
 *   placeholder  - input placeholder
 *   className    - extra wrapper classes
 *   allowCreate  - show "Add new client" option (default true)
 */
export default function ClientSearchPicker({ value, onChange, clients: externalClients, placeholder = "Search clients...", className = "", allowCreate = true }) {
  const [clients, setClients] = useState(externalClients || []);
  const [loading, setLoading] = useState(!externalClients);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [showAddClient, setShowAddClient] = useState(false);
  const inputRef = useRef(null);
  const dropdownRef = useRef(null);

  const selectedClient = clients.find(c => c.id === value) || null;

  useEffect(() => {
    if (externalClients) { setClients(externalClients); return; }
    base44.entities.Client.list("company_name", 1000)
      .then(setClients)
      .finally(() => setLoading(false));
  }, []);

  // sync search label when value changes externally
  useEffect(() => {
    if (selectedClient) setSearch(getDisplayName(selectedClient));
    else if (!value) setSearch("");
  }, [value, clients.length]);

  useEffect(() => {
    const handler = (e) => {
      if (
        dropdownRef.current && !dropdownRef.current.contains(e.target) &&
        inputRef.current && !inputRef.current.contains(e.target)
      ) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const filtered = clients.filter(c => {
    if (c.archived) return false;
    const q = search.toLowerCase();
    return (
      (c.company_name || "").toLowerCase().includes(q) ||
      (c.email || "").toLowerCase().includes(q) ||
      (c.first_name || "").toLowerCase().includes(q) ||
      (c.last_name || "").toLowerCase().includes(q) ||
      (`${c.first_name || ""} ${c.last_name || ""}`).toLowerCase().includes(q) ||
      (c.phone || "").toLowerCase().includes(q) ||
      (c.mobile || "").toLowerCase().includes(q)
    );
  }).slice(0, 10);

  const handleSelect = (client) => {
    setSearch(getDisplayName(client));
    setOpen(false);
    onChange(client.id, client);
  };

  const handleClear = () => {
    setSearch("");
    setOpen(false);
    onChange("", null);
  };

  const handleNewClientSaved = async () => {
    const updated = await base44.entities.Client.list("company_name", 1000);
    setClients(updated);
    const newest = [...updated].sort((a, b) => new Date(b.created_date) - new Date(a.created_date))[0];
    if (newest) handleSelect(newest);
    setShowAddClient(false);
  };

  if (selectedClient) {
    return (
      <div className={`flex items-center gap-2 min-h-[36px] px-3 py-2 border border-green-400 bg-green-50 dark:bg-green-900/20 rounded-md ${className}`}>
        <CheckCircle2 className="w-4 h-4 text-green-600 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm text-green-900 dark:text-green-300 truncate">{getDisplayName(selectedClient)}</p>
          {selectedClient.email && <p className="text-xs text-green-700 dark:text-green-400 truncate">{selectedClient.email}</p>}
        </div>
        <button onClick={handleClear} className="text-green-600 hover:text-green-800 flex-shrink-0 ml-1">
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <>
      <div className={`relative ${className}`}>
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
        <Input
          ref={inputRef}
          value={search}
          onChange={e => { setSearch(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          placeholder={placeholder}
          className="pl-9"
        />
        {open && (
          <div ref={dropdownRef} className="absolute z-50 top-full mt-1 left-0 right-0 bg-card border border-border rounded-xl shadow-xl overflow-hidden max-h-64 overflow-y-auto">
            {loading ? (
              <div className="px-4 py-3 text-sm text-muted-foreground flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading...
              </div>
            ) : filtered.length > 0 ? (
              filtered.map(client => (
                <button key={client.id} onMouseDown={() => handleSelect(client)}
                  className="w-full text-left px-4 py-2.5 hover:bg-muted transition-colors flex items-center gap-3 border-b border-border/50 last:border-0">
                  <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <Building2 className="w-3.5 h-3.5 text-primary" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-sm truncate">{getDisplayName(client)}</p>
                    {client.email && <p className="text-xs text-muted-foreground truncate">{client.email}</p>}
                  </div>
                </button>
              ))
            ) : (
              <div className="px-4 py-3">
                <p className="text-sm text-muted-foreground">{search ? `No clients found for "${search}".` : "Start typing to search..."}</p>
                {allowCreate && search && (
                  <button type="button" onMouseDown={() => { setOpen(false); setShowAddClient(true); }}
                    className="mt-2 flex items-center gap-2 text-primary font-semibold text-sm hover:underline">
                    <UserPlus className="w-4 h-4" /> Add new client
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {showAddClient && (
        <ClientFormModal client={null} allClients={clients} onClose={() => setShowAddClient(false)} onSave={handleNewClientSaved} />
      )}
    </>
  );
}
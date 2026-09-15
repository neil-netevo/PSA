import { useState, useEffect, useRef, useMemo } from "react";
import { base44 } from "@/api/base44Client";
import { Input } from "@/components/ui/input";
import { Search, Building2, CheckCircle2, X, UserPlus, Loader2 } from "lucide-react";
import ClientFormModal from "@/components/clients/ClientFormModal";

export function getClientDisplayName(client) {
  if (!client) return "";
  const company = (client.company_name || "").trim();
  const fullName = [client.first_name, client.last_name].filter(Boolean).join(" ").trim();
  return company || fullName || "Unnamed Client";
}

/**
 * Reusable client search/picker with:
 * - Live search by name, email, phone
 * - Shows selected client with green confirmation card
 * - "Add new client" option when no match found
 * - Auto-selects newly created client and returns to original flow
 */
// Module-level cache so all picker instances share one fetch
let _clientCache = null;
let _clientCachePromise = null;

// Paginates through ALL clients — the SDK caps each request at 5,000 records,
// so we page until a batch comes back short to guarantee nothing is missed.
async function fetchAllClients() {
  const PAGE = 5000;
  let all = [];
  let skip = 0;
  while (true) {
    const batch = await base44.entities.Client.list("company_name", PAGE, skip);
    all = all.concat(batch);
    if (batch.length < PAGE) break;
    skip += PAGE;
  }
  return all;
}

function getClients() {
  if (_clientCache) return Promise.resolve(_clientCache);
  if (_clientCachePromise) return _clientCachePromise;
  _clientCachePromise = fetchAllClients()
    .then(data => { _clientCache = data; _clientCachePromise = null; return data; })
    .catch(err => { _clientCachePromise = null; throw err; });
  return _clientCachePromise;
}

export default function ClientSearchPicker({ selectedClient, onSelect, placeholder = "Search clients by name, email or phone...", disabled = false }) {
  const [clients, setClients] = useState(_clientCache || []);
  const [clientSearch, setClientSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const [loading, setLoading] = useState(!_clientCache);
  const [showAddClient, setShowAddClient] = useState(false);
  const searchRef = useRef(null);
  const dropdownRef = useRef(null);

  useEffect(() => {
    // Always force a fresh fetch to ensure all clients are loaded
    setLoading(true);
    _clientCache = null;
    _clientCachePromise = null;
    getClients()
      .then(data => { setClients(data); })
      .finally(() => setLoading(false));
  }, []);

  // Debounce search to avoid filtering on every keystroke
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(clientSearch), 150);
    return () => clearTimeout(timer);
  }, [clientSearch]);

  useEffect(() => {
    const handler = (e) => {
      if (
        dropdownRef.current && !dropdownRef.current.contains(e.target) &&
        searchRef.current && !searchRef.current.contains(e.target)
      ) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const filtered = useMemo(() => {
    if (!debouncedSearch) return [];
    const q = debouncedSearch.toLowerCase();
    return clients.filter(c => {
      if (c.archived) return false;
      return (
        (c.company_name || "").toLowerCase().includes(q) ||
        (c.first_name || "").toLowerCase().includes(q) ||
        (c.last_name || "").toLowerCase().includes(q) ||
        (`${c.first_name || ""} ${c.last_name || ""}`).toLowerCase().includes(q) ||
        (c.email || "").toLowerCase().includes(q) ||
        (c.phone || "").toLowerCase().includes(q) ||
        (c.mobile || "").toLowerCase().includes(q)
      );
    }).slice(0, 50);
  }, [debouncedSearch, clients]);

  const handleSelect = (client) => {
    setClientSearch(getClientDisplayName(client));
    setShowDropdown(false);
    onSelect(client);
  };

  const handleClear = () => {
    setClientSearch("");
    onSelect(null);
  };

  const handleNewClientSaved = async (createdClient) => {
    if (createdClient) {
      // New client was just created, select it immediately
      handleSelect(createdClient);
      setShowAddClient(false);
      return;
    }
    // Fallback: reload list (for edit or if client not passed)
    setLoading(true);
    _clientCache = null;
    const updated = await getClients().finally(() => setLoading(false));
    setClients(updated);
    setShowAddClient(false);
  };

  if (selectedClient) {
    const displayName = getClientDisplayName(selectedClient);
    const contactName = selectedClient.quote_contact_name || [selectedClient.first_name, selectedClient.last_name].filter(Boolean).join(" ");
    const email = selectedClient.quote_contact_email || selectedClient.email;
    return (
      <div className="flex items-center gap-3 h-auto min-h-[44px] px-3 py-2 border border-green-400 bg-green-50 rounded-lg">
        <CheckCircle2 className="w-4 h-4 text-green-600 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm text-green-900">{displayName}</p>
          {contactName && displayName !== contactName && <p className="text-xs text-green-700">{contactName}</p>}
          {email && <p className="text-xs text-green-600">{email}</p>}
        </div>
        {!disabled && (
          <button onClick={handleClear} className="text-green-600 hover:text-green-800 flex-shrink-0">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
        <Input
          ref={searchRef}
          value={clientSearch}
          onChange={e => { if (!disabled) { setClientSearch(e.target.value); setShowDropdown(true); } }}
          onFocus={() => { if (!disabled) setShowDropdown(true); }}
          placeholder={loading ? "Loading clients..." : placeholder}
          className="h-11 pl-9"
          disabled={disabled}
        />
        {showDropdown && debouncedSearch.length > 0 && (
          <div ref={dropdownRef} className="absolute z-50 top-full mt-1 left-0 right-0 bg-card border border-border rounded-xl shadow-xl overflow-hidden max-h-72 overflow-y-auto">
            {loading ? (
              <div className="px-4 py-3 text-sm text-muted-foreground flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading clients...
              </div>
            ) : filtered.length > 0 ? (
              <>
                {filtered.map(client => (
                  <button
                    key={client.id}
                    onMouseDown={() => handleSelect(client)}
                    className="w-full text-left px-4 py-3 hover:bg-muted transition-colors flex items-center gap-3 border-b border-border/50 last:border-0"
                  >
                    <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                      <Building2 className="w-4 h-4 text-primary" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm truncate">{getClientDisplayName(client)}</p>
                      {client.email && <p className="text-xs text-muted-foreground truncate">{client.email}</p>}
                    </div>
                  </button>
                ))}
                <button
                  onMouseDown={() => { setShowDropdown(false); setShowAddClient(true); }}
                  className="w-full text-left px-4 py-3 hover:bg-muted transition-colors flex items-center gap-2 text-primary font-semibold text-sm"
                >
                  <UserPlus className="w-4 h-4" /> Add new client
                </button>
              </>
            ) : (
              <div className="px-4 py-3">
                <p className="text-sm text-muted-foreground">No clients found for "{clientSearch}".</p>
                <button
                  type="button"
                  onMouseDown={() => { setShowDropdown(false); setShowAddClient(true); }}
                  className="mt-2 flex items-center gap-2 text-primary font-semibold text-sm hover:underline"
                >
                  <UserPlus className="w-4 h-4" /> Add new client
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {showAddClient && (
        <ClientFormModal
          client={null}
          allClients={clients}
          onClose={() => setShowAddClient(false)}
          onSave={handleNewClientSaved}
        />
      )}
    </>
  );
}
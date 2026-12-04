import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { X, Merge, ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const FIELDS = [
  ["company_name", "Client Name"],
  ["first_name", "First Name"],
  ["last_name", "Last Name"],
  ["email", "Email"],
  ["phone", "Business No."],
  ["mobile", "Mobile"],
  ["home_phone", "Home No."],
  ["address_line1", "Address 1"],
  ["address_line2", "Address 2"],
  ["city", "City"],
  ["county", "County"],
  ["postcode", "Postcode"],
  ["what3words", "what3words"],
  ["customer_since", "Customer since"],
  ["country", "Country"],
  ["client_type", "Type"],
  ["status", "Status"],
  ["website", "Website"],
  ["vat_number", "VAT Number"],
  ["payment_terms", "Payment Terms"],
  ["notes", "Notes"],
  ["netlock_tenant_id", "NetLock Tenant ID"],
];

function ClientPicker({ label, search, setSearch, selected, setSelected, others }) {
  return (
    <div className="flex-1 min-w-0">
      <p className="text-xs font-semibold text-slate-400 uppercase mb-2">{label}</p>
      {selected ? (
        <div className="bg-slate-800 border border-slate-600 rounded-lg p-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-semibold text-white text-sm">{selected.company_name}</p>
              <p className="text-xs text-slate-400">{[selected.first_name, selected.last_name].filter(Boolean).join(" ")}</p>
              <p className="text-xs text-slate-400">{selected.email}</p>
              <p className="text-xs text-slate-400">{selected.city} {selected.postcode}</p>
              {selected.client_ref && <p className="text-xs text-slate-500">Ref: {selected.client_ref}</p>}
            </div>
            <Button variant="ghost" size="icon" className="h-6 w-6 text-slate-400 hover:text-white shrink-0" onClick={() => setSelected(null)}>
              <X className="h-3 w-3" />
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search clients..." className="bg-slate-800 border-slate-600 text-white placeholder:text-slate-500 mb-1" />
          <div className="space-y-1 max-h-48 overflow-y-auto">
            {others.map(c => (
              <button key={c.id} onClick={() => { setSelected(c); setSearch(""); }}
                className="w-full text-left px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 transition-colors">
                <p className="text-sm text-white font-medium">{c.company_name}</p>
                <p className="text-xs text-slate-400">{c.email} {c.city}</p>
              </button>
            ))}
            {others.length === 0 && search && <p className="text-xs text-slate-500 px-2 py-2">No results</p>}
          </div>
        </div>
      )}
    </div>
  );
}

export default function MergeClientsModal({ clients, onClose, onSave }) {
  const [search1, setSearch1] = useState("");
  const [search2, setSearch2] = useState("");
  const [client1, setClient1] = useState(null);
  const [client2, setClient2] = useState(null);
  const [merging, setMerging] = useState(false);

  const filtered1 = clients.filter(c =>
    !c.archived && c.company_name?.toLowerCase().includes(search1.toLowerCase()) && c.id !== client2?.id
  ).slice(0, 8);

  const filtered2 = clients.filter(c =>
    !c.archived && c.company_name?.toLowerCase().includes(search2.toLowerCase()) && c.id !== client1?.id
  ).slice(0, 8);

  const handleMerge = async () => {
    if (!client1 || !client2) return;
    if (!confirm(`Merge "${client2.company_name}" INTO "${client1.company_name}"?\n\nThe primary client will be kept. All tickets, invoices, assets, contracts, recurring, and quotes from the secondary will be copied over. The secondary client will then be deleted.`)) return;
    setMerging(true);

    try {
      // 1. Reassign all related records from secondary to primary
      const entityTypes = [
        'Ticket', 'Invoice', 'Asset', 'Contract', 'RecurringSchedule', 'Quote',
        'ClientNote', 'ClientContact', 'ClientCommsLog', 'SecureCredential',
        'ClientCredit', 'CRMTask', 'Appointment', 'AcronisClient',
      ];

      for (const entityType of entityTypes) {
        const records = await base44.entities[entityType].filter({ client_id: client2.id }).catch(() => []);
        for (const record of records) {
          await base44.entities[entityType].update(record.id, { client_id: client1.id });
        }
      }

      // 2. Merge client fields
      const merged = {};
      FIELDS.forEach(([f]) => {
        const v1 = client1[f];
        const v2 = client2[f];
        merged[f] = (v1 !== undefined && v1 !== null && v1 !== "") ? v1 : v2;
      });

      const tags = [...new Set([...(client1.tags || []), ...(client2.tags || [])])];
      if (tags.length) merged.tags = tags;

      await base44.entities.Client.update(client1.id, merged);

      // 3. Delete secondary client
      await base44.entities.Client.delete(client2.id);

      setMerging(false);
      onSave();
    } catch (e) {
      alert(`Error during merge: ${e.message}`);
      setMerging(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-slate-800">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2"><Merge className="h-5 w-5 text-purple-400" /> Merge Clients</h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto flex-1">
          <p className="text-sm text-slate-400">Select a <span className="text-white font-medium">primary client</span> (kept) and a <span className="text-white font-medium">secondary client</span> (deleted). Missing fields on the primary will be filled from the secondary.</p>

          <div className="flex gap-4 items-start">
            <ClientPicker
              label="Primary (kept)"
              search={search1}
              setSearch={setSearch1}
              selected={client1}
              setSelected={setClient1}
              others={filtered1}
            />
            <div className="flex items-center justify-center pt-8 shrink-0">
              <ArrowRight className="h-5 w-5 text-slate-500" />
            </div>
            <ClientPicker
              label="Secondary (deleted)"
              search={search2}
              setSearch={setSearch2}
              selected={client2}
              setSelected={setClient2}
              others={filtered2}
            />
          </div>

          {client1 && client2 && (
            <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
              <p className="text-xs font-semibold text-slate-400 uppercase mb-3">Field Preview</p>
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {FIELDS.map(([f, label]) => {
                  const v1 = client1[f]; const v2 = client2[f];
                  const winner = (v1 !== undefined && v1 !== null && v1 !== "") ? v1 : v2;
                  const fromSecondary = (!v1 || v1 === "") && v2;
                  return (
                    <div key={f} className="flex items-center gap-3 text-xs">
                      <span className="w-28 text-slate-500 shrink-0">{label}</span>
                      <span className={`flex-1 text-sm ${fromSecondary ? "text-yellow-400" : "text-slate-300"}`}>
                        {winner || <span className="text-slate-600 italic">empty</span>}
                      </span>
                      {fromSecondary && <span className="text-yellow-500 text-xs">from secondary</span>}
                    </div>
                  );
                })}
              </div>
              <p className="text-xs text-yellow-500 mt-3">Yellow fields will be filled from the secondary client.</p>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-slate-800">
          <Button variant="outline" onClick={onClose} className="border-slate-700 text-slate-300">Cancel</Button>
          <Button onClick={handleMerge} disabled={!client1 || !client2 || merging} className="bg-purple-600 hover:bg-purple-700">
            <Check className="h-4 w-4 mr-1" />
            {merging ? "Merging..." : "Merge Clients"}
          </Button>
        </div>
      </div>
    </div>
  );
}
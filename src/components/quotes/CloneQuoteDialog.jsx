import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Loader2, Copy, Building2, Search, CheckCircle2, X } from "lucide-react";
import { toast } from "sonner";
import { Link } from "react-router-dom";

function generatePin() { return Math.floor(100000 + Math.random() * 900000).toString(); }
function generateQuoteNumber() {
  const d = new Date();
  return `CIT-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${Math.floor(1000 + Math.random() * 9000)}`;
}

export default function CloneQuoteDialog({ quote, open, onClose }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selectedClient, setSelectedClient] = useState(null);
  const [clients, setClients] = useState([]);
  const [clientSearch, setClientSearch] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const [loadingClients, setLoadingClients] = useState(false);
  const searchRef = useRef(null);
  const dropdownRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setLoadingClients(true);
    base44.entities.Client.list("company_name", 500)
      .then(setClients)
      .finally(() => setLoadingClients(false));
  }, [open]);

  useEffect(() => {
    const handler = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target) &&
          searchRef.current && !searchRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const filteredClients = clients.filter(c =>
    (c.company_name || "").toLowerCase().includes(clientSearch.toLowerCase()) ||
    (c.email || "").toLowerCase().includes(clientSearch.toLowerCase())
  ).slice(0, 8);

  const cloneMutation = useMutation({
    mutationFn: async () => base44.entities.Quote.create({
      client_id: selectedClient.id,
      quote_number: generateQuoteNumber(),
      pin: generatePin(),
      status: "draft",
      staff_prompt: quote.staff_prompt,
      intro_text: quote.intro_text,
      sections: quote.sections,
      subtotal: quote.subtotal,
      vat_rate: quote.vat_rate,
      vat_amount: quote.vat_amount,
      total: quote.total,
      valid_until: quote.valid_until,
      notes: quote.notes,
    }),
    onSuccess: (created) => {
      queryClient.invalidateQueries(["quotes"]);
      toast.success("Quote cloned!");
      onClose();
      navigate(`/quote/${created.id}`);
    },
    onError: () => toast.error("Failed to clone quote"),
  });

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Copy className="w-5 h-5 text-primary" /> Clone Quote</DialogTitle>
          <DialogDescription>All products and content from <strong>{quote?.quote_number}</strong> will be copied. Select a client for the cloned quote.</DialogDescription>
        </DialogHeader>
        <form onSubmit={e => { e.preventDefault(); if (selectedClient) cloneMutation.mutate(); }} className="space-y-4 mt-2">
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Client *</label>
            <div className="relative">
              {selectedClient ? (
                <div className="flex items-center gap-3 h-auto min-h-[40px] px-3 py-2 border border-green-400 bg-green-50 rounded-lg">
                  <CheckCircle2 className="w-4 h-4 text-green-600 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm text-green-900">{selectedClient.company_name}</p>
                    {selectedClient.email && <p className="text-xs text-green-600 truncate">{selectedClient.email}</p>}
                  </div>
                  <button type="button" onClick={() => { setSelectedClient(null); setClientSearch(""); }} className="text-green-600 hover:text-green-800">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <>
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                  <Input
                    ref={searchRef}
                    value={clientSearch}
                    onChange={e => { setClientSearch(e.target.value); setShowDropdown(true); }}
                    onFocus={() => setShowDropdown(true)}
                    placeholder="Search clients..."
                    className="h-10 pl-9"
                  />
                  {showDropdown && clientSearch.length > 0 && (
                    <div ref={dropdownRef} className="absolute z-50 top-full mt-1 left-0 right-0 bg-card border border-border rounded-xl shadow-xl overflow-hidden max-h-60 overflow-y-auto">
                      {loadingClients ? (
                        <div className="px-4 py-3 text-sm text-muted-foreground flex items-center gap-2">
                          <Loader2 className="w-4 h-4 animate-spin" /> Loading...
                        </div>
                      ) : filteredClients.length > 0 ? (
                        filteredClients.map(client => (
                          <button type="button" key={client.id} onMouseDown={() => { setSelectedClient(client); setClientSearch(client.company_name); setShowDropdown(false); }}
                            className="w-full text-left px-4 py-2.5 hover:bg-muted transition-colors flex items-center gap-3 border-b border-border/50 last:border-0">
                            <Building2 className="w-4 h-4 text-primary flex-shrink-0" />
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-sm truncate">{client.company_name}</p>
                              {client.email && <p className="text-xs text-muted-foreground truncate">{client.email}</p>}
                            </div>
                          </button>
                        ))
                      ) : (
                        <div className="px-4 py-3 text-sm text-muted-foreground">No clients found.</div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="flex-1 gap-2" disabled={!selectedClient || cloneMutation.isPending}>
              {cloneMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Copy className="w-4 h-4" />}
              Clone Quote
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
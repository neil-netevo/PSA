import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import InvoiceFormModal from "@/components/invoices/InvoiceFormModal";

export default function NewInvoice() {
  const navigate = useNavigate();
  const [clients, setClients] = useState([]);

  const params = new URLSearchParams(window.location.search);
  const presetClientId = params.get("client_id");

  useEffect(() => {
    base44.entities.Client.list("company_name", 5000).then(setClients).catch(() => {});
  }, []);

  return (
    <div className="flex h-full overflow-hidden bg-background">
      <InvoiceFormModal
        invoice={presetClientId ? { client_id: presetClientId, status: "Draft" } : null}
        clients={clients}
        onClose={() => navigate("/invoices")}
        onSave={(result) => {
          if (result?.id) navigate(`/invoices/${result.id}`);
          else navigate("/invoices");
        }}
        embedded={true}
      />
    </div>
  );
}
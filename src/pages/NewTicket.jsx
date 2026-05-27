import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import TicketFormModal from "@/components/tickets/TicketFormModal";

export default function NewTicket() {
  const navigate = useNavigate();
  const [clients, setClients] = useState([]);

  // Read optional client_id from URL query param
  const params = new URLSearchParams(window.location.search);
  const presetClientId = params.get("client_id");

  useEffect(() => {
    if (presetClientId) {
      base44.entities.Client.filter({ id: presetClientId }).then(setClients).catch(() => {});
    }
  }, [presetClientId]);

  return (
    <div className="flex h-full overflow-hidden bg-background">
      <TicketFormModal
        ticket={presetClientId ? { client_id: presetClientId } : null}
        clients={clients}
        onClose={() => navigate("/tickets")}
        onSave={({ noClose } = {}) => { if (!noClose) navigate("/tickets"); }}
        embedded={true}
      />
    </div>
  );
}
import { useNavigate } from "react-router-dom";
import TicketFormModal from "@/components/tickets/TicketFormModal";

export default function NewTicket() {
  const navigate = useNavigate();

  return (
    <div className="flex h-full overflow-hidden bg-background">
      <TicketFormModal
        ticket={null}
        clients={[]}
        onClose={() => navigate("/tickets")}
        onSave={() => navigate("/tickets")}
        embedded={true}
      />
    </div>
  );
}
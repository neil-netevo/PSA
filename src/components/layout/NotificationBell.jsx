import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Bell } from "lucide-react";
import NotificationPanel from "./NotificationPanel";

export default function NotificationBell({ userEmail }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <Button variant="ghost" size="icon" className="relative" onClick={() => setOpen(o => !o)}>
        <Bell className="h-4 w-4" />
        {open && (
          <NotificationPanel 
            userEmail={userEmail} 
            anchor="right" 
            onClose={() => setOpen(false)} 
          />
        )}
      </Button>
    </div>
  );
}
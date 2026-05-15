import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Bell } from "lucide-react";
import { base44 } from "@/api/base44Client";
import NotificationPanel from "./NotificationPanel";

export default function NotificationBell({ userEmail }) {
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    const load = async () => {
      try {
        const data = await base44.entities.Notification.list("-created_date", 200);
        setUnreadCount(data.filter(n => !n.acknowledged_by).length);
      } catch {}
    };
    load();
    const unsub = base44.entities.Notification.subscribe(load);
    return () => unsub();
  }, [userEmail]);

  return (
    <div className="relative">
      <Button variant="ghost" size="icon" className="relative" onClick={() => setOpen(o => !o)}>
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 h-4 w-4 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center leading-none">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </Button>
      {open && (
        <NotificationPanel 
          userEmail={userEmail} 
          anchor="right" 
          onClose={() => setOpen(false)} 
        />
      )}
    </div>
  );
}
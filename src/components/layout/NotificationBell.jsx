import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Bell } from "lucide-react";
import { base44 } from "@/api/base44Client";
import NotificationPanel from "./NotificationPanel";

export default function NotificationBell({ userEmail }) {
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const loadTimeoutRef = useRef(null);

  useEffect(() => {
    const load = async () => {
      try {
        const data = await base44.entities.Notification.list("-created_date", 200);
        setUnreadCount(data.filter(n => !n.acknowledged_by).length);
      } catch {}
    };
    
    const debouncedLoad = () => {
      if (loadTimeoutRef.current) clearTimeout(loadTimeoutRef.current);
      loadTimeoutRef.current = setTimeout(load, 10000);
    };
    
    // Delay initial load — RightInfoPanel already fetches notifications on mount
    const initialTimer = setTimeout(load, 3000);
    const unsub = base44.entities.Notification.subscribe(debouncedLoad);
    return () => {
      unsub();
      clearTimeout(initialTimer);
      if (loadTimeoutRef.current) clearTimeout(loadTimeoutRef.current);
    };
  }, [userEmail]);

  return (
    <div className="relative inline-block">
      <button
        onClick={() => setOpen(o => !o)}
        className={`relative flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors ${unreadCount > 0 ? "bg-primary/15 text-primary hover:bg-primary/25" : "text-muted-foreground hover:bg-muted"}`}
      >
        <Bell className="h-3.5 w-3.5" />
        {unreadCount > 0 && (
          <span className="bg-primary text-primary-foreground text-[10px] font-bold rounded-full min-w-[16px] h-4 flex items-center justify-center px-1">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>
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
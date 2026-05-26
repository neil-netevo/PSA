import { useState } from "react";
import { Calendar } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";

export default function DatePickerButton({ value, onChange, placeholder = "Pick date", className = "" }) {
  const [open, setOpen] = useState(false);

  const handleSelect = (d) => {
    onChange(d ? d.toISOString().split("T")[0] : "");
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className={`h-7 text-xs px-2 gap-1 ${className}`}>
          <Calendar className="h-3.5 w-3.5" />
          {value ? new Date(value).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit" }) : placeholder}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="p-0 w-auto bg-card border-border shadow-lg" style={{ zIndex: 9999 }}>
        <CalendarComponent
          mode="single"
          selected={value ? new Date(value) : undefined}
          onSelect={handleSelect}
          initialFocus
        />
      </PopoverContent>
    </Popover>
  );
}
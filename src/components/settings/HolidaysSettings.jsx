import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, CalendarCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// UK Bank Holidays for 2025 and 2026
const UK_BANK_HOLIDAYS = [
  // 2025
  { name: "New Year's Day", date: "2025-01-01" },
  { name: "Good Friday", date: "2025-04-18" },
  { name: "Easter Monday", date: "2025-04-21" },
  { name: "Early May Bank Holiday", date: "2025-05-05" },
  { name: "Spring Bank Holiday", date: "2025-05-26" },
  { name: "Summer Bank Holiday", date: "2025-08-25" },
  { name: "Christmas Day", date: "2025-12-25" },
  { name: "Boxing Day", date: "2025-12-26" },
  // 2026
  { name: "New Year's Day", date: "2026-01-01" },
  { name: "Good Friday", date: "2026-04-03" },
  { name: "Easter Monday", date: "2026-04-06" },
  { name: "Early May Bank Holiday", date: "2026-05-04" },
  { name: "Spring Bank Holiday", date: "2026-05-25" },
  { name: "Summer Bank Holiday", date: "2026-08-31" },
  { name: "Christmas Day", date: "2026-12-25" },
  { name: "Boxing Day", date: "2026-12-28" },
];

export default function HolidaysSettings({ holidays, setHolidays }) {
  const [newHoliday, setNewHoliday] = useState({ name: "", date: "" });
  const [importing, setImporting] = useState(false);

  const addHoliday = async () => {
    if (!newHoliday.name || !newHoliday.date) return;
    const h = await base44.entities.Holiday.create(newHoliday);
    setHolidays(prev => [...prev, h]);
    setNewHoliday({ name: "", date: "" });
  };

  const deleteHoliday = async (id) => {
    await base44.entities.Holiday.delete(id);
    setHolidays(prev => prev.filter(x => x.id !== id));
  };

  const importUKBankHolidays = async () => {
    setImporting(true);
    const existing = new Set(holidays.map(h => h.date));
    const toAdd = UK_BANK_HOLIDAYS.filter(h => !existing.has(h.date));
    const created = [];
    for (const holiday of toAdd) {
      const h = await base44.entities.Holiday.create(holiday);
      created.push(h);
    }
    setHolidays(prev => [...prev, ...created]);
    setImporting(false);
  };

  const sorted = [...holidays].sort((a, b) => (a.date || "").localeCompare(b.date || ""));

  // Group by year
  const grouped = sorted.reduce((acc, h) => {
    const year = h.date?.slice(0, 4) || "Unknown";
    if (!acc[year]) acc[year] = [];
    acc[year].push(h);
    return acc;
  }, {});

  return (
    <div className="max-w-xl space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Public Holidays</h2>
          <p className="text-sm text-muted-foreground mt-0.5">Holidays are excluded from SLA business hours calculations.</p>
        </div>
        <Button
          onClick={importUKBankHolidays}
          disabled={importing}
          variant="outline"
          className="gap-2 flex-shrink-0 border-primary/30 text-primary hover:bg-primary/10"
        >
          <CalendarCheck className="h-4 w-4" />
          {importing ? "Importing..." : "Import UK Bank Holidays"}
        </Button>
      </div>

      {/* Preset preview */}
      <div className="bg-primary/5 border border-primary/15 rounded-xl p-4">
        <p className="text-xs font-semibold text-primary mb-2">UK Bank Holidays (2025–2026) — click Import above to add missing ones</p>
        <div className="grid grid-cols-2 gap-1">
          {UK_BANK_HOLIDAYS.map(h => {
            const alreadyAdded = holidays.some(x => x.date === h.date);
            return (
              <div key={h.date} className={`flex items-center gap-2 text-xs px-2 py-1 rounded ${alreadyAdded ? "text-muted-foreground line-through" : "text-foreground"}`}>
                <span className="text-muted-foreground w-24 flex-shrink-0">{h.date.slice(8)}/{h.date.slice(5,7)}/{h.date.slice(0,4)}</span>
                <span>{h.name}</span>
                {alreadyAdded && <span className="text-green-500 text-[10px]">✓</span>}
              </div>
            );
          })}
        </div>
      </div>

      {/* Add custom holiday */}
      <div className="flex gap-2">
        <Input
          value={newHoliday.name}
          onChange={e => setNewHoliday(h => ({ ...h, name: e.target.value }))}
          placeholder="Holiday name"
          className="flex-1"
        />
        <Input
          type="date"
          value={newHoliday.date}
          onChange={e => setNewHoliday(h => ({ ...h, date: e.target.value }))}
          className="w-40"
        />
        <Button onClick={addHoliday} size="sm" className="bg-primary hover:bg-primary/90 flex-shrink-0">
          <Plus className="h-4 w-4 mr-1" /> Add
        </Button>
      </div>

      {/* Existing holidays grouped by year */}
      {Object.keys(grouped).sort().map(year => (
        <div key={year}>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">{year}</p>
          <div className="space-y-1.5">
            {grouped[year].map(h => (
              <div key={h.id} className="flex items-center justify-between px-4 py-2.5 bg-card border border-border rounded-xl">
                <div>
                  <p className="text-sm font-medium text-foreground">{h.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {h.date ? new Date(h.date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : ""}
                  </p>
                </div>
                <button onClick={() => deleteHoliday(h.id)} className="text-muted-foreground hover:text-red-500 ml-4">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      ))}

      {holidays.length === 0 && (
        <p className="text-sm text-muted-foreground text-center py-6 bg-card border border-dashed border-border rounded-xl">
          No holidays added yet. Import UK Bank Holidays or add your own above.
        </p>
      )}
    </div>
  );
}
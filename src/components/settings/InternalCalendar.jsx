import { useState, useMemo, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, Calendar as CalendarIcon, Building, Store, GraduationCap, Users, CircleHelp, Sun, Banknote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

const EVENT_TYPE_CONFIG = {
  "Bank Holiday": { color: "bg-blue-500/20 text-blue-700 border-blue-500/30", icon: Banknote },
  "Office Closure": { color: "bg-purple-500/20 text-purple-700 border-purple-500/30", icon: Building },
  "Shop Closure": { color: "bg-orange-500/20 text-orange-700 border-orange-500/30", icon: Store },
  "Internal Holiday": { color: "bg-green-500/20 text-green-700 border-green-500/30", icon: Sun },
  "Training Day": { color: "bg-yellow-500/20 text-yellow-700 border-yellow-500/30", icon: GraduationCap },
  "Company Event": { color: "bg-pink-500/20 text-pink-700 border-pink-500/30", icon: Users },
  "Staff Holiday": { color: "bg-teal-500/20 text-teal-700 border-teal-500/30", icon: Users },
  "Other": { color: "bg-slate-500/20 text-slate-700 border-slate-500/30", icon: CircleHelp },
};

const UK_BANK_HOLIDAYS = [
  // 2025
  { name: "New Year's Day", date: "2025-01-01", event_type: "Bank Holiday" },
  { name: "Good Friday", date: "2025-04-18", event_type: "Bank Holiday" },
  { name: "Easter Monday", date: "2025-04-21", event_type: "Bank Holiday" },
  { name: "Early May Bank Holiday", date: "2025-05-05", event_type: "Bank Holiday" },
  { name: "Spring Bank Holiday", date: "2025-05-26", event_type: "Bank Holiday" },
  { name: "Summer Bank Holiday", date: "2025-08-25", event_type: "Bank Holiday" },
  { name: "Christmas Day", date: "2025-12-25", event_type: "Bank Holiday" },
  { name: "Boxing Day", date: "2025-12-26", event_type: "Bank Holiday" },
  // 2026
  { name: "New Year's Day", date: "2026-01-01", event_type: "Bank Holiday" },
  { name: "Good Friday", date: "2026-04-03", event_type: "Bank Holiday" },
  { name: "Easter Monday", date: "2026-04-06", event_type: "Bank Holiday" },
  { name: "Early May Bank Holiday", date: "2026-05-04", event_type: "Bank Holiday" },
  { name: "Spring Bank Holiday", date: "2026-05-25", event_type: "Bank Holiday" },
  { name: "Summer Bank Holiday", date: "2026-08-31", event_type: "Bank Holiday" },
  { name: "Christmas Day", date: "2026-12-25", event_type: "Bank Holiday" },
  { name: "Boxing Day", date: "2026-12-28", event_type: "Bank Holiday" },
];

export default function InternalCalendar() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newEvent, setNewEvent] = useState({ name: "", date: "", end_date: "", event_type: "Staff Holiday", description: "", affects_sla: true, is_recurring: false });
  const [filter, setFilter] = useState("all");
  const [view, setView] = useState("list"); // "list" or "calendar"
  const [currentMonth, setCurrentMonth] = useState(new Date().getMonth());
  const [currentYear, setCurrentYear] = useState(new Date().getFullYear());

  const loadEvents = () => {
    base44.entities.Holiday.list().then(e => {
      setEvents(e);
      setLoading(false);
    });
  };

  useEffect(() => {
    loadEvents();
  }, []);

  const addEvent = async () => {
    if (!newEvent.name || !newEvent.date) return;
    const e = await base44.entities.Holiday.create(newEvent);
    setEvents(prev => [...prev, e]);
    setNewEvent({ name: "", date: "", end_date: "", event_type: "Staff Holiday", description: "", affects_sla: true, is_recurring: false });
  };

  const deleteEvent = async (id) => {
    await base44.entities.Holiday.delete(id);
    setEvents(prev => prev.filter(x => x.id !== id));
  };

  const importUKBankHolidays = async () => {
    const existing = new Set(events.map(e => e.date));
    const toAdd = UK_BANK_HOLIDAYS.filter(h => !existing.has(h.date));
    for (const holiday of toAdd) {
      await base44.entities.Holiday.create(holiday);
    }
    loadEvents();
  };

  const filteredEvents = useMemo(() => {
    if (filter === "all") return events;
    return events.filter(e => e.event_type === filter);
  }, [events, filter]);

  const sortedEvents = useMemo(() => {
    return [...filteredEvents].sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  }, [filteredEvents]);

  // Group by year and month for list view
  const groupedEvents = useMemo(() => {
    return sortedEvents.reduce((acc, e) => {
      const year = e.date?.slice(0, 4) || "Unknown";
      const month = e.date?.slice(5, 7) || "00";
      const key = `${year}-${month}`;
      if (!acc[key]) acc[key] = [];
      acc[key].push(e);
      return acc;
    }, {});
  }, [sortedEvents]);

  // Calendar view helpers
  const getDaysInMonth = (year, month) => new Date(year, month + 1, 0).getDate();
  const getFirstDayOfMonth = (year, month) => new Date(year, month, 1).getDay();
  
  // Check if a date falls within an event's date range
  const isEventOnDate = (event, dateStr) => {
    if (!event.date) return false;
    const eventStart = new Date(event.date);
    const eventEnd = event.end_date ? new Date(event.end_date) : eventStart;
    const checkDate = new Date(dateStr);
    return checkDate >= eventStart && checkDate <= eventEnd;
  };

  const calendarDays = useMemo(() => {
    const daysInMonth = getDaysInMonth(currentYear, currentMonth);
    const firstDay = getFirstDayOfMonth(currentYear, currentMonth);
    const days = [];
    
    // Empty cells for days before first day of month
    for (let i = 0; i < firstDay; i++) {
      days.push({ type: "empty", key: `empty-${i}` });
    }
    
    // Actual days
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dayEvents = events.filter(e => isEventOnDate(e, dateStr));
      days.push({ type: "day", day, events: dayEvents, dateStr, key: dateStr });
    }
    
    return days;
  }, [currentYear, currentMonth, events]);

  const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  if (loading) return <div className="flex justify-center py-8"><div className="h-5 w-5 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Internal Calendar</h2>
          <p className="text-sm text-muted-foreground mt-0.5">Manage office holidays, bank holidays, closures, and company events.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setView(view === "list" ? "calendar" : "list")}>
            {view === "list" ? "Calendar View" : "List View"}
          </Button>
          <Button onClick={importUKBankHolidays} variant="outline" size="sm" className="border-primary/30 text-primary hover:bg-primary/10">
            <CalendarIcon className="h-4 w-4 mr-1" /> Import UK Bank Holidays
          </Button>
        </div>
      </div>

      {/* Add new event */}
      <div className="bg-card border border-border rounded-xl p-4">
        <p className="text-sm font-medium text-foreground mb-3">Add New Event</p>
        <div className="grid grid-cols-1 md:grid-cols-7 gap-3 items-end">
          <div className="md:col-span-2">
            <label className="text-xs text-muted-foreground mb-1 block">Event Name</label>
            <Input value={newEvent.name} onChange={(evt) => setNewEvent(prev => ({ ...prev, name: evt.target.value }))} placeholder="e.g. Staff Holiday" className="text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">From Date</label>
            <Input type="date" value={newEvent.date} onChange={(evt) => setNewEvent(prev => ({ ...prev, date: evt.target.value }))} className="text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">To Date</label>
            <Input type="date" value={newEvent.end_date || ""} onChange={(evt) => setNewEvent(prev => ({ ...prev, end_date: evt.target.value || "" }))} placeholder="Optional" className="text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Type</label>
            <select value={newEvent.event_type} onChange={(evt) => setNewEvent(prev => ({ ...prev, event_type: evt.target.value }))}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
              {Object.keys(EVENT_TYPE_CONFIG).map(t => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1.5 justify-end">
            <label className="flex items-center gap-1.5 text-xs text-foreground cursor-pointer">
              <input type="checkbox" checked={newEvent.affects_sla} onChange={(evt) => setNewEvent(prev => ({ ...prev, affects_sla: evt.target.checked }))} className="rounded" />
              <span>Affects SLA</span>
            </label>
          </div>
          <Button onClick={addEvent} size="sm" className="bg-primary hover:bg-primary/90">
            <Plus className="h-4 w-4 mr-1" /> Add
          </Button>
        </div>
        <div className="mt-3">
          <label className="text-xs text-muted-foreground mb-1 block">Description (optional)</label>
          <Input value={newEvent.description} onChange={(evt) => setNewEvent(prev => ({ ...prev, description: evt.target.value }))} placeholder="Additional details..." className="text-sm" />
        </div>
      </div>

      {/* Filter buttons */}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={filter === "all" ? "default" : "outline"} onClick={() => setFilter("all")}>All</Button>
        {Object.keys(EVENT_TYPE_CONFIG).map(type => (
          <Button key={type} size="sm" variant={filter === type ? "default" : "outline"} onClick={() => setFilter(type)}>
            {type}
          </Button>
        ))}
      </div>

      {view === "calendar" ? (
        /* Calendar View */
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="flex items-center justify-between mb-4">
            <Button variant="outline" size="sm" onClick={() => {
              if (currentMonth === 0) { setCurrentMonth(11); setCurrentYear(currentYear - 1); }
              else setCurrentMonth(currentMonth - 1);
            }}>← Previous</Button>
            <h3 className="text-lg font-semibold">{monthNames[currentMonth || 0]} {currentYear || new Date().getFullYear()}</h3>
            <Button variant="outline" size="sm" onClick={() => {
              if (currentMonth === 11) { setCurrentMonth(0); setCurrentYear(currentYear + 1); }
              else setCurrentMonth(currentMonth + 1);
            }}>Next →</Button>
          </div>
          
          <div className="grid grid-cols-7 gap-1">
            {dayNames.map(day => (
              <div key={day} className="text-center text-xs font-semibold text-muted-foreground py-2">{day}</div>
            ))}
            
            {calendarDays.map((item) => {
              if (item.type === "empty") {
                return <div key={item.key} className="aspect-square" />;
              }
              
              const isToday = item.dateStr === new Date().toISOString().split("T")[0];
              
              return (
                <div key={item.key} className={`aspect-square border border-border rounded-lg p-1 ${isToday ? "bg-primary/10 border-primary" : ""}`}>
                  <div className={`text-xs font-medium mb-1 ${isToday ? "text-primary" : "text-muted-foreground"}`}>{item.day}</div>
                  <div className="space-y-0.5 overflow-y-auto max-h-[80px]">
                    {item.events.map(e => {
                      const config = EVENT_TYPE_CONFIG[e.event_type] || EVENT_TYPE_CONFIG["Other"];
                      const Icon = config.icon;
                      return (
                        <div key={e.id} className={`text-[9px] px-1 py-0.5 rounded border ${config.color} truncate`} title={e.name}>
                          <div className="flex items-center gap-0.5">
                            <Icon className="h-2.5 w-2.5 flex-shrink-0" />
                            <span className="truncate">{e.name}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* List View */
        <div className="space-y-4">
          {Object.keys(groupedEvents).sort().map(key => {
            const [year, month] = key.split("-");
            const monthName = new Date(year, parseInt(month) - 1).toLocaleString("en-GB", { month: "long" });
            
            return (
              <div key={key}>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">{monthName} {year}</p>
                <div className="space-y-1.5">
                  {groupedEvents[key].map(e => {
                    const config = EVENT_TYPE_CONFIG[e.event_type] || EVENT_TYPE_CONFIG["Other"];
                    const Icon = config.icon;
                    
                    return (
                      <div key={e.id} className="flex items-center justify-between px-4 py-2.5 bg-card border border-border rounded-xl">
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${config.color}`}>
                            <Icon className="h-5 w-5" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-sm font-medium text-foreground">{e.name}</p>
                              <Badge className={`text-xs border ${config.color}`}>{e.event_type}</Badge>
                              {e.affects_sla && (
                                <Badge variant="outline" className="text-xs border-blue-500/30 text-blue-600">Affects SLA</Badge>
                              )}
                              {e.is_recurring && (
                                <Badge variant="outline" className="text-xs border-green-500/30 text-green-600">Annual</Badge>
                              )}
                              {e.end_date && (
                                <Badge variant="outline" className="text-xs border-teal-500/30 text-teal-600">Date Range</Badge>
                              )}
                            </div>
                            {e.description && <p className="text-xs text-muted-foreground mt-0.5 truncate">{e.description}</p>}
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {e.date ? new Date(e.date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : ""}
                              {e.end_date && ` - ${new Date(e.end_date + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`}
                            </p>
                          </div>
                        </div>
                        <button onClick={() => deleteEvent(e.id)} className="text-muted-foreground hover:text-red-500 ml-4 flex-shrink-0">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          
          {events.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-6 bg-card border border-dashed border-border rounded-xl">
              No events added yet. Import UK Bank Holidays or add your own above.
            </p>
          )}
        </div>
      )}

      {/* Legend */}
      <div className="bg-muted/30 rounded-lg p-3 border border-border">
        <h3 className="text-xs font-semibold text-muted-foreground mb-2">Event Types</h3>
        <div className="flex flex-wrap gap-3 text-xs">
          {Object.entries(EVENT_TYPE_CONFIG).map(([type, config]) => {
            const Icon = config.icon;
            return (
              <span key={type} className="flex items-center gap-1.5">
                <div className={`w-3 h-3 rounded ${config.color.split(" ")[0]}`} />
                <Icon className="h-3.5 w-3.5" />
                {type}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
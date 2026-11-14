import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { X, Save, Loader2, MapPin, Calendar, Clock, User, Ticket, Lock, Bell, Car, AlertTriangle } from "lucide-react";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";

const TYPE_COLORS = {
  "Residential Site": "bg-green-100 text-green-800 border-green-300",
  "Business Site": "bg-blue-100 text-blue-800 border-blue-300",
  "Remote": "bg-purple-100 text-purple-800 border-purple-300",
  "Private": "bg-slate-200 text-slate-800 border-slate-400 dark:bg-slate-700 dark:text-slate-100 dark:border-slate-500",
};

const REMIND = [[0, "No reminder"], [5, "5 minutes"], [10, "10 minutes"], [15, "15 minutes"], [30, "30 minutes"], [60, "1 hour"], [120, "2 hours"]];
const ON_SITE = ["Residential Site", "Business Site"];
const hm = (iso) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

const TYPES = [
  { label: "Residential Site", icon: "🏠" },
  { label: "Business Site", icon: "🏢" },
  { label: "Remote", icon: "💻" },
  { label: "Private", icon: "🔒" },
];

export default function AppointmentModal({ appointment, onClose, onSave, defaultStart }) {
  const toLocal = (iso) => {
    if (!iso) return "";
    const d = new Date(iso);
    const offset = d.getTimezoneOffset();
    const local = new Date(d.getTime() - offset * 60000);
    return local.toISOString().slice(0, 16);
  };

  const getDefaultEnd = (start) => {
    if (!start) return "";
    const d = new Date(start);
    d.setHours(d.getHours() + 1);
    return d.toISOString().slice(0, 16);
  };

  const defaultStartLocal = defaultStart ? toLocal(defaultStart) : toLocal(new Date().toISOString());

  const [form, setForm] = useState(() => {
    if (appointment?.id) {
      // Editing existing appointment — convert times to local
      return {
        ...appointment,
        start_time: toLocal(appointment.start_time),
        end_time: toLocal(appointment.end_time),
      };
    }
    // New appointment — start with defaults, then merge any pre-filled fields
    // (e.g. client_id, ticket_id, assigned_to, title passed from ticket/client page)
    return {
      title: "",
      appointment_type: "Business Site",
      start_time: defaultStartLocal,
      end_time: getDefaultEnd(defaultStartLocal),
      description: "",
      client_id: "",
      ticket_id: "",
      assigned_to: "",
      address: "",
      status: "Scheduled",
      notify_client: true,
      reminder_minutes: 60,
      travel_from: "auto",
      ...(appointment || {}),
    };
  });

  const [saving, setSaving] = useState(false);
  const [client, setClient] = useState(null);
  const [users, setUsers] = useState([]);
  const [linkedTickets, setLinkedTickets] = useState([]);

  // Match the same display-name format used by AssignToField so stored
  // assigned_to values (capitalized names) align with dropdown options.
  const capitalize = (str) => str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : "";
  const getDisplayName = (u) => {
    const name = u.full_name || u.email || "";
    return name.split(" ").map(capitalize).join(" ");
  };

  useEffect(() => {
    base44.auth.me().then(me => {
      if (me && !appointment) setForm(f => ({ ...f, assigned_to: f.assigned_to || getDisplayName(me) || "" }));
    }).catch(() => {});
    base44.functions.invoke("getUsers", {})
      .then(res => setUsers(res.data?.users || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (form.client_id) {
      base44.entities.Client.filter({ id: form.client_id }).then(r => setClient(r[0] || null)).catch(() => {});
      base44.entities.Ticket.filter({ client_id: form.client_id }).then(r => setLinkedTickets(r.filter(t => t.status !== "Resolved"))).catch(() => {});
    } else {
      setClient(null);
      setLinkedTickets([]);
    }
  }, [form.client_id]);

  // Auto-fill address from client when type is Residential or Business
  useEffect(() => {
    if (client && !appointment && (form.appointment_type === "Residential Site" || form.appointment_type === "Business Site")) {
      const addr = [client.address_line1, client.address_line2, client.city, client.postcode].filter(Boolean).join(", ");
      if (addr) setForm(f => ({ ...f, address: f.address || addr }));
    }
  }, [client, form.appointment_type]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const isPrivate = form.appointment_type === "Private";
  const drives = (ON_SITE.includes(form.appointment_type) || isPrivate) && !!String(form.address || "").trim();

  // Driving time with the traffic expected then (worked out on the server, see shared/travel.ts).
  const [trip, setTrip] = useState(null);
  const [tripLoading, setTripLoading] = useState(false);
  useEffect(() => {
    if (!drives || !form.start_time) { setTrip(null); return; }
    const timer = setTimeout(() => {
      setTripLoading(true);
      base44.functions.invoke("appointmentTravel", { op: "plan", appointment: {
        ...form, id: appointment?.id,
        start_time: new Date(form.start_time).toISOString(),
        end_time: form.end_time ? new Date(form.end_time).toISOString() : undefined,
      } })
        .then(r => setTrip(r.data)).catch(e => setTrip({ error: e?.response?.data?.error || e.message }))
        .finally(() => setTripLoading(false));
    }, 700);
    return () => clearTimeout(timer);
  }, [drives, form.address, form.start_time, form.appointment_type, form.travel_from, form.travel_from_address, form.assigned_to, form.status]);

  // Private time is yours: no client, ticket or client messages — but it still blocks the diary.
  const pickType = (label) => setForm(f => label === "Private"
    ? { ...f, appointment_type: label, client_id: "", ticket_id: "", notify_client: false, title: f.title || "Private" }
    : { ...f, appointment_type: label, notify_client: f.appointment_type === "Private" ? true : f.notify_client, title: f.title === "Private" ? "" : f.title });

  const save = async () => {
    if (!form.title || !form.start_time || !form.end_time) return;
    setSaving(true);
    const { closes_shop: _unused, ...rest } = form;
    const data = {
      ...rest,
      ...(rest.appointment_type === "Private" ? { client_id: "", ticket_id: "", notify_client: false } : {}),
      start_time: new Date(form.start_time).toISOString(),
      end_time: new Date(form.end_time).toISOString(),
    };
    const prev = appointment?.id ? appointment : null;
    const ms = (v) => (v ? new Date(v).getTime() : 0);
    const timeChanged = !!prev && (ms(prev.start_time) !== ms(data.start_time) || ms(prev.end_time) !== ms(data.end_time));
    // A new time re-arms the reminders (engineer 1 hour, client morning-of and 30 minutes).
    if (timeChanged) Object.assign(data, { reminder_sent: false, client_morning_note_sent: false, client_soon_reminder_sent: false });
    if (prev && Number(prev.reminder_minutes ?? 60) !== Number(data.reminder_minutes ?? 60)) data.reminder_sent = false;
    data.reminder_minutes = Number(data.reminder_minutes ?? 60);

    // What to tell the client, if anything.
    let kind = null;
    if (!prev || prev.client_id !== data.client_id) kind = "booked";
    else if (data.status === "Cancelled" && prev.status !== "Cancelled") kind = "cancelled";
    else if (timeChanged || (prev.address || "") !== (data.address || "") || (prev.assigned_to || "") !== (data.assigned_to || "")) kind = "changed";
    if (kind !== "cancelled" && ["Cancelled", "Completed"].includes(data.status)) kind = null;
    if (ms(data.start_time) < Date.now() - 10 * 60000) kind = null; // past appointments: just record them

    let saved;
    try {
      saved = prev ? await base44.entities.Appointment.update(prev.id, data) : await base44.entities.Appointment.create(data);
      const id = saved?.id || prev?.id;
      // Save the drive now so the calendar shows "leave by" straight away (the 5-minute job keeps it up to date).
      if (id && drives) await base44.functions.invoke("appointmentTravel", { op: "check", appointment_id: id, live: false }).catch(() => {});
      if (kind && id && data.client_id && data.notify_client !== false) {
        await base44.functions.invoke("sendAppointmentNotification", { appointment_id: id, kind, channel: "both" }).catch(() => {});
      }
    } finally {
      setSaving(false);
    }
    onSave();
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-lg shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-border flex-shrink-0">
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            <Calendar className="h-4 w-4 text-blue-500" />
            {appointment ? "Edit Appointment" : "New Appointment"}
          </h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 px-5 py-4 space-y-4">
          {/* Type pills */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Type</label>
            <div className="grid grid-cols-2 gap-2">
              {TYPES.map(({ label, icon }) => (
                <button key={label} onClick={() => pickType(label)}
                  className={`py-2 rounded-lg border text-sm font-medium transition-colors ${form.appointment_type === label ? TYPE_COLORS[label] : "bg-background border-border text-muted-foreground hover:text-foreground"}`}>
                  {icon} {label}
                </button>
              ))}
            </div>
          </div>

          {isPrivate && (
            <p className="flex items-start gap-2 p-2.5 bg-muted/50 border border-border rounded-lg text-xs text-muted-foreground">
              <Lock className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
              Your own time — dentist, school run, a day off. No client and no messages are sent, but the time shows as busy so nothing gets booked over it.
            </p>
          )}

          {/* Title */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Title *</label>
            <Input value={form.title} onChange={e => set("title", e.target.value)} placeholder="Appointment title" className="bg-background" />
          </div>

          {/* Start / End */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block flex items-center gap-1"><Clock className="h-3 w-3" /> Start *</label>
              <Input type="datetime-local" value={form.start_time} onChange={e => {
                set("start_time", e.target.value);
                if (!form.end_time || new Date(form.end_time) <= new Date(e.target.value)) {
                  const d = new Date(e.target.value);
                  d.setHours(d.getHours() + 1);
                  set("end_time", d.toISOString().slice(0, 16));
                }
              }} className="bg-background text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block flex items-center gap-1"><Clock className="h-3 w-3" /> End *</label>
              <Input type="datetime-local" value={form.end_time} onChange={e => set("end_time", e.target.value)} className="bg-background text-sm" />
            </div>
          </div>

          {/* Reminder */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 flex items-center gap-1"><Bell className="h-3 w-3" /> Remind me</label>
            <select value={Number(form.reminder_minutes ?? 60)} onChange={e => set("reminder_minutes", Number(e.target.value))}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5">
              {REMIND.map(([v, l]) => <option key={v} value={v}>{v ? `${l} before ${drives ? "I need to leave" : "it starts"}` : l}</option>)}
            </select>
          </div>

          {/* Client */}
          {!isPrivate && <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Client</label>
            <ClientSearchPicker selectedClient={client} onSelect={c => { set("client_id", c?.id || ""); }} />
          </div>}

          {/* Linked Ticket */}
          {!isPrivate && linkedTickets.length > 0 && (
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 flex items-center gap-1 block"><Ticket className="h-3 w-3" /> Linked Ticket</label>
              <select value={form.ticket_id} onChange={e => {
                const tid = e.target.value;
                const t = linkedTickets.find(t => t.id === tid);
                set("ticket_id", tid);
                // Pull the assigned engineer from the selected ticket
                if (t?.assigned_to) set("assigned_to", t.assigned_to);
              }}
                className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5">
                <option value="">— None —</option>
                {linkedTickets.map(t => (
                  <option key={t.id} value={t.id}>#{t.ticket_number} — {t.title}</option>
                ))}
              </select>
            </div>
          )}

          {/* Assigned To */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 flex items-center gap-1 block"><User className="h-3 w-3" /> {isPrivate ? "Whose diary" : "Assigned Engineer"}</label>
            <select value={form.assigned_to} onChange={e => set("assigned_to", e.target.value)}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5">
              <option value="">— Unassigned —</option>
              {users.map(u => <option key={u.id} value={getDisplayName(u)}>{getDisplayName(u)}</option>)}
            </select>
          </div>

          {/* Address (not shown for Remote) */}
          {form.appointment_type !== "Remote" && form.appointment_type !== "Shop" && (
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 flex items-center gap-1 block"><MapPin className="h-3 w-3" /> {isPrivate ? "Where (optional)" : "Address"}</label>
              <Input value={form.address} onChange={e => set("address", e.target.value)} placeholder={isPrivate ? "Only you see this" : "Visit address"} className="bg-background" />
            </div>
          )}

          {/* Driving */}
          {drives && (
            <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-2">
              <div className="flex items-center gap-2">
                <Car className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                <label className="text-xs font-medium text-muted-foreground">Travelling from</label>
                <select value={form.travel_from || "auto"} onChange={e => set("travel_from", e.target.value)}
                  className="ml-auto rounded-md bg-background border border-input text-foreground text-sm px-2 py-1">
                  <option value="auto">Auto (previous visit, else home)</option>
                  <option value="home">Home</option>
                  <option value="previous">Previous appointment</option>
                  <option value="custom">Another address…</option>
                </select>
              </div>
              {form.travel_from === "custom" && (
                <Input value={form.travel_from_address || ""} onChange={e => set("travel_from_address", e.target.value)} placeholder="Address or postcode you'll be leaving from" className="bg-background h-8 text-sm" />
              )}
              <div className="text-sm">
                {tripLoading ? (
                  <span className="text-muted-foreground flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking the drive…</span>
                ) : trip?.error ? (
                  <span className="text-amber-700 dark:text-amber-400 flex gap-1.5"><AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" /> {trip.error}</span>
                ) : trip?.leave_by ? (
                  <div className="space-y-1">
                    <p className="text-foreground"><strong>Leave by {hm(trip.leave_by)}</strong> — {trip.travel_minutes} min from {trip.origin_label}{trip.travel_km ? `, ${trip.travel_km} km` : ""}</p>
                    <p className="text-xs text-muted-foreground">
                      {trip.travel_delay_minutes ? `Includes ${trip.travel_delay_minutes} min of traffic expected at that time. ` : "Traffic expected to be clear. "}
                      Allows {trip.buffer} min to arrive. Live traffic is checked on the day and you'll be warned if it changes.
                    </p>
                    {trip.conflict_minutes > 0 && (
                      <p className="text-red-600 flex gap-1.5 text-xs font-medium"><AlertTriangle className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />
                        Not enough time after {trip.origin_label}: you'd arrive about {trip.conflict_minutes} min late. Move this later or finish earlier.</p>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          )}

          {/* Status */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Status</label>
            <select value={form.status} onChange={e => set("status", e.target.value)}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5">
              {["Scheduled", "Confirmed", "In Progress", "Completed", "Cancelled"].map(s => <option key={s}>{s}</option>)}
            </select>
          </div>

          {/* Client messages */}
          {form.client_id && !isPrivate && (
            <label className="flex items-start gap-2.5 p-2.5 bg-muted/50 border border-border rounded-lg cursor-pointer hover:bg-muted">
              <input type="checkbox" checked={form.notify_client !== false} onChange={e => set("notify_client", e.target.checked)} className="rounded w-4 h-4 mt-0.5" />
              <div>
                <p className="text-sm text-foreground font-medium">Message the client</p>
                <p className="text-xs text-muted-foreground">
                  {client && !client.email && !client.mobile
                    ? "This client has no email or mobile number, so nothing can be sent."
                    : `By ${[client?.email && "email", client?.mobile && "SMS"].filter(Boolean).join(" and ") || "email/SMS"}: when booked, changed or cancelled, on the morning, and 30 minutes before.`}
                </p>
              </div>
            </label>
          )}

          {/* Description */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Notes</label>
            <textarea value={form.description || ""} onChange={e => set("description", e.target.value)}
              rows={3} placeholder="Additional notes..."
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring" />
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-border flex-shrink-0">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving || !form.title || !form.start_time || !form.end_time}
            className="bg-blue-600 hover:bg-blue-700 gap-1.5">
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {saving ? "Saving..." : appointment ? "Update" : "Create"}
          </Button>
        </div>
      </div>
    </div>
  );
}
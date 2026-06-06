import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Loader2, CheckCircle2, Clock, AlertCircle, Wrench } from 'lucide-react';

const STATUS_COLORS = {
  'Booked In':     { bg: 'bg-blue-50',   border: 'border-blue-200',   text: 'text-blue-700',   icon: Clock },
  'In Progress':   { bg: 'bg-orange-50', border: 'border-orange-200', text: 'text-orange-700', icon: Wrench },
  'Awaiting Part': { bg: 'bg-yellow-50', border: 'border-yellow-200', text: 'text-yellow-700', icon: Clock },
  'Ready':         { bg: 'bg-green-50',  border: 'border-green-200',  text: 'text-green-700',  icon: CheckCircle2 },
  'Completed':     { bg: 'bg-green-50',  border: 'border-green-200',  text: 'text-green-700',  icon: CheckCircle2 },
  'Cancelled':     { bg: 'bg-red-50',    border: 'border-red-200',    text: 'text-red-700',    icon: AlertCircle },
};

export default function TicketStatus() {
  const ticketId = window.location.pathname.split('/ticket-status/')[1];
  const [ticket, setTicket] = useState(null);
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [companyName, setCompanyName] = useState('Repair Shop');
  const [logoUrl, setLogoUrl] = useState('');

  useEffect(() => {
    if (!ticketId) { setError('No ticket ID provided.'); setLoading(false); return; }

    Promise.all([
      base44.entities.Ticket.get(ticketId),
      base44.asServiceRole ? base44.asServiceRole.entities.AppSetting.filter({ category: 'company' }) : Promise.resolve([]),
    ]).then(([ticketData, settings]) => {
      if (!ticketData) { setError('Ticket not found.'); setLoading(false); return; }
      const tickets = [ticketData];
      setTicket(ticketData);
      if (settings && settings.length) {
        const co = {};
        settings.forEach(s => { co[s.key] = s.value; });
        if (co.company_name) setCompanyName(co.company_name);
        if (co.company_logo_url) setLogoUrl(co.company_logo_url);
      }
      // Load public ticket notes
      return base44.entities.TicketNote.filter({ ticket_id: ticketData.id });
    }).then(ticketNotes => {
      if (ticketNotes) {
        const publicNotes = ticketNotes.filter(n => n.is_public || n.note_type === 'public');
        setNotes(publicNotes);
      }
      setLoading(false);
    }).catch(err => {
      setError('Unable to load ticket details.');
      setLoading(false);
    });
  }, [ticketId]);

  const statusStyle = ticket ? (STATUS_COLORS[ticket.status] || { bg: 'bg-slate-50', border: 'border-slate-200', text: 'text-slate-700', icon: Clock }) : null;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 flex flex-col">
      {/* Header */}
      <div className="bg-[#1e3a5f] text-white px-6 py-4 flex items-center gap-3">
        {logoUrl
          ? <img src={logoUrl} className="max-h-10 max-w-[120px] object-contain" alt="logo" />
          : <span className="text-lg font-bold">{companyName}</span>
        }
        <span className="ml-auto text-sm opacity-70">Repair Status</span>
      </div>

      <div className="flex-1 flex items-start justify-center p-4 pt-8">
        <div className="w-full max-w-lg">
          {loading && (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
            </div>
          )}

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center">
              <AlertCircle className="h-10 w-10 text-red-400 mx-auto mb-2" />
              <p className="text-red-700 font-medium">{error}</p>
            </div>
          )}

          {ticket && statusStyle && (
            <div className="space-y-4">
              {/* Status Card */}
              <div className={`${statusStyle.bg} ${statusStyle.border} border-2 rounded-2xl p-6 text-center`}>
                <statusStyle.icon className={`h-12 w-12 mx-auto mb-3 ${statusStyle.text}`} />
                <p className="text-sm font-semibold text-slate-500 uppercase tracking-wide mb-1">Current Status</p>
                <p className={`text-2xl font-bold ${statusStyle.text}`}>{ticket.status}</p>
              </div>

              {/* Ticket Info */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-xs text-slate-500 uppercase tracking-wide">Ticket</p>
                    <p className="font-bold text-slate-800 text-lg">{ticket.ticket_number || '—'}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-500 uppercase tracking-wide">Priority</p>
                    <p className="font-semibold text-slate-700">{ticket.priority || 'Normal'}</p>
                  </div>
                </div>
                <div className="border-t border-slate-100 pt-3">
                  <p className="text-xs text-slate-500 uppercase tracking-wide mb-1">Description</p>
                  <p className="text-sm text-slate-700 leading-relaxed">{ticket.description || ticket.title || '—'}</p>
                </div>
              </div>

              {/* Public Notes */}
              {notes.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500 uppercase tracking-wide mb-3">Updates from the shop</p>
                  <div className="space-y-3">
                    {notes.map(note => (
                      <div key={note.id} className="border-l-4 border-blue-300 pl-3">
                        <p className="text-sm text-slate-700 leading-relaxed">{note.content || note.body || note.note}</p>
                        <p className="text-xs text-slate-400 mt-1">
                          {new Date(note.created_date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-center text-xs text-slate-400 pb-4">{companyName} · Thank you for your patience</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
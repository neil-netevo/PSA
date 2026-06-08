import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Plus, Search, Clock, Loader2, ExternalLink, Trash2, LogIn, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDate } from '@/lib/utils';

const STATUS_COLORS = {
  pending_approval: 'bg-orange-100 text-orange-700',
  awaiting_confirmation: 'bg-blue-100 text-blue-700',
  processed: 'bg-green-100 text-green-700',
  rejected: 'bg-red-100 text-red-700',
};

export default function BookingsList() {
  const navigate = useNavigate();
  const [view, setView] = useState('landing'); // 'landing' | 'in' | 'out'
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('pending_approval');
  const [selected, setSelected] = useState([]);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    base44.entities.BookingIn.list('-created_date', 200)
      .then(b => { setBookings(b); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  const filtered = bookings.filter(b => {
    const matchStatus = filter === 'all' || b.status === filter;
    const q = search.toLowerCase();
    const matchSearch = !q || (b.booking_ref || '').toLowerCase().includes(q) ||
      (b.customer_name || '').toLowerCase().includes(q) ||
      (b.customer_phone || '').toLowerCase().includes(q) ||
      (b.asset_name || '').toLowerCase().includes(q);
    return matchStatus && matchSearch;
  });

  const toggleSelect = (id, e) => {
    e.stopPropagation();
    setSelected(prev => prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]);
  };

  const toggleSelectAll = () => {
    setSelected(prev => prev.length === filtered.length ? [] : filtered.map(b => b.id));
  };

  const handleDeleteSelected = async () => {
    if (!window.confirm(`Delete ${selected.length} booking(s)? This cannot be undone.`)) return;
    setDeleting(true);
    await Promise.all(selected.map(id => base44.entities.BookingIn.delete(id)));
    setBookings(prev => prev.filter(b => !selected.includes(b.id)));
    setSelected([]);
    setDeleting(false);
  };

  const counts = {
    all: bookings.length,
    pending_approval: bookings.filter(b => b.status === 'pending_approval').length,
    processed: bookings.filter(b => b.status === 'processed').length,
  };

  if (view === 'landing') {
    return (
      <div className="p-4 sm:p-6 max-w-2xl mx-auto mt-16">
        <h1 className="text-3xl font-bold text-foreground text-center mb-2">Bookings</h1>
        <p className="text-muted-foreground text-center mb-10">Select a booking type to continue</p>
        <div className="grid grid-cols-2 gap-6">
          <button
            onClick={() => setView('in')}
            className="flex flex-col items-center justify-center gap-4 p-10 rounded-2xl border-2 border-border bg-card hover:border-primary hover:bg-primary/5 transition-all shadow-sm"
          >
            <LogIn className="h-14 w-14 text-primary" />
            <div className="text-center">
              <p className="text-xl font-bold text-foreground">Booking In</p>
              <p className="text-sm text-muted-foreground mt-1">Queue & approve device intake</p>
            </div>
          </button>
          <button
            onClick={() => navigate('/booking-out')}
            className="flex flex-col items-center justify-center gap-4 p-10 rounded-2xl border-2 border-border bg-card hover:border-green-500 hover:bg-green-50 transition-all shadow-sm"
          >
            <LogOut className="h-14 w-14 text-green-600" />
            <div className="text-center">
              <p className="text-xl font-bold text-foreground">Booking Out</p>
              <p className="text-sm text-muted-foreground mt-1">Collect device & take payment</p>
            </div>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6 gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <button onClick={() => setView('landing')} className="text-muted-foreground hover:text-foreground text-sm flex items-center gap-1">
            ← Bookings
          </button>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Booking-In Queue</h1>
            <p className="text-sm text-muted-foreground mt-0.5">{counts.pending_approval} awaiting approval</p>
          </div>
        </div>
        <div className="flex gap-2">
          {selected.length > 0 && (
            <Button variant="destructive" onClick={handleDeleteSelected} disabled={deleting} className="gap-2">
              {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Delete ({selected.length})
            </Button>
          )}
          <Button onClick={() => window.open('/booking-in', '_blank')} className="gap-2">
            <Plus className="h-4 w-4" /> New Booking
          </Button>
        </div>
      </div>

      <div className="flex gap-2 mb-4 flex-wrap">
        {[['pending_approval', '⏳ Pending'], ['processed', '✓ Processed'], ['all', 'All']].map(([key, label]) => (
          <button key={key} onClick={() => setFilter(key)}
            className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${filter === key ? 'bg-primary text-white' : 'bg-card border border-border text-muted-foreground hover:text-foreground'}`}>
            {label} ({counts[key] || bookings.filter(b => b.status === key).length || bookings.length})
          </button>
        ))}
        <div className="relative ml-auto">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search bookings..." className="pl-9 h-9 w-56" />
        </div>
      </div>

      {loading
        ? <div className="flex items-center justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>
        : filtered.length === 0
          ? <div className="text-center py-16 text-muted-foreground">
              <Clock className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p className="text-lg font-medium">No bookings found</p>
            </div>
          : (
            <div className="bg-card border border-border rounded-xl overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-muted">
                  <tr className="border-b border-border">
                    <th className="px-4 py-3 w-10">
                      <input type="checkbox" checked={selected.length === filtered.length && filtered.length > 0}
                        onChange={toggleSelectAll} className="rounded cursor-pointer" />
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Ref</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Customer</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Device</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Priority</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Status</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Date</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground"></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(b => (
                    <tr key={b.id} className={`border-b border-border hover:bg-muted/40 cursor-pointer ${selected.includes(b.id) ? 'bg-blue-50 dark:bg-blue-950/30' : ''}`} onClick={() => navigate(`/bookings/${b.id}`)}>
                      <td className="px-4 py-3" onClick={e => toggleSelect(b.id, e)}>
                        <input type="checkbox" checked={selected.includes(b.id)} onChange={() => {}} className="rounded cursor-pointer" />
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-foreground">{b.booking_ref || '—'}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-foreground">{b.customer_name || '—'}</p>
                        <p className="text-xs text-muted-foreground">{b.customer_phone}</p>
                      </td>
                      <td className="px-4 py-3 text-foreground">{b.asset_name || '—'}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                          b.priority === 'Urgent' ? 'bg-red-100 text-red-700' :
                          b.priority === 'High' ? 'bg-orange-100 text-orange-700' :
                          'bg-green-100 text-green-700'
                        }`}>{b.priority || 'Normal'}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS_COLORS[b.status] || 'bg-slate-100 text-slate-600'}`}>
                          {(b.status || '').replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(b.created_date)}</td>
                      <td className="px-4 py-3">
                        {b.ticket_id && (
                          <Button size="sm" variant="ghost" className="h-7 px-2" onClick={e => { e.stopPropagation(); navigate(`/tickets/${b.ticket_id}`); }}>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
      }
    </div>
  );
}
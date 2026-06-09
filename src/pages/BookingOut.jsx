import { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { Search, CheckCircle2, CreditCard, Plus, Trash2, Printer, Star, PackageCheck, ChevronRight, X, FileText, MessageSquare, ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const STEP_LOOKUP   = 'lookup';
const STEP_PAYMENT  = 'payment';
const STEP_CONFIRM  = 'confirm';
const STEP_DONE     = 'done';

const DEFAULT_METHODS = ['Cash', 'Card', 'BACS', 'Cheque', 'Square', 'SumUp', 'Klarna', 'PayPal', 'On Account'];

const PRESET_ACCESSORY_LABELS = {
  charger: 'Charger',
  mouse: 'Mouse',
  keyboard: 'Keyboard',
  cables: 'Cables',
  power_supply: 'Power Supply',
  stylus: 'Stylus / Pen',
  laptop_bag: 'Laptop Bag',
  backpack: 'Backpack',
  plastic_bag: 'Plastic Bag',
  other_bag: 'Other Bag',
};

function getAccessoryLabel(key) {
  return PRESET_ACCESSORY_LABELS[key] || key;
}

export default function BookingOut() {
  const [step, setStep]             = useState(STEP_LOOKUP);
  const [ticketRef, setTicketRef]   = useState('');
  const [searching, setSearching]   = useState(false);
  const [searchError, setSearchError] = useState('');

  // loaded data
  const [ticket, setTicket]         = useState(null);
  const [invoice, setInvoice]       = useState(null);
  const [allNotes, setAllNotes]     = useState([]);
  const [booking, setBooking]       = useState(null);
  const [collectionNotes, setCollectionNotes] = useState('');

  // payment
  const [paymentMethods, setPaymentMethods] = useState(DEFAULT_METHODS);
  const [payments, setPayments]     = useState([{ method: '', amount: '' }]);
  const [payError, setPayError]     = useState('');

  // UI state
  const [printing, setPrinting]     = useState(false);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [showNotes, setShowNotes]   = useState(false);

  const inputRef = useRef(null);

  // Accept a pre-loaded ticket (from deep link e.g. ?ticket_id=xxx)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const preloadId = params.get('ticket_id');
    if (preloadId) {
      setSearching(true);
      loadTicketById(preloadId).finally(() => setSearching(false));
    }
  }, []);

  useEffect(() => {
    // Load configured payment methods
    base44.entities.AppSetting.filter({ key: 'payment_methods' }).then(res => {
      if (res?.length) {
        try { setPaymentMethods(JSON.parse(res[0].value)); } catch {}
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (step === STEP_LOOKUP) setTimeout(() => inputRef.current?.focus(), 100);
  }, [step]);

  const loadTicketData = async (found) => {
    setTicket(found);

    // Load linked invoice, notes, and BookingIn in parallel
    const [invs, notes, bk] = await Promise.all([
      base44.entities.Invoice.filter({ ticket_id: found.id }),
      base44.entities.TicketNote.filter({ ticket_id: found.id }),
      found.booking_in_id
        ? base44.entities.BookingIn.get(found.booking_in_id).catch(() => null)
        : found.booking_ref
          ? base44.entities.BookingIn.filter({ booking_ref: found.booking_ref }).then(r => r[0] || null)
          : Promise.resolve(null),
    ]);

    const inv = invs.filter(i => i.status !== 'Cancelled').sort((a, b) => new Date(b.created_date) - new Date(a.created_date))[0] || null;
    setInvoice(inv);
    setBooking(bk);

    const isReadyForCollection = found.status === 'Ready for Collection';

    // Match notes explicitly tagged with a ready-for-collection workflow status
    const explicitCollectionNotes = notes.filter(n => {
      const ws = (n.workflow_status || '').toLowerCase().replace(/[_\s]/g, '');
      return ws === 'readyforcollection';
    });

    // If no explicitly tagged notes exist, fall back to public notes (or all notes if ticket is RFC)
    const collectionNotesList = explicitCollectionNotes.length > 0
      ? explicitCollectionNotes
      : isReadyForCollection
        ? notes.filter(n => n.note_type === 'public' || n.is_public)
        : [];

    setCollectionNotes(collectionNotesList.map(n => n.content).join('\n\n'));
    setAllNotes(notes.filter(n => n.content && !collectionNotesList.find(c => c.id === n.id)));
    setStep(STEP_PAYMENT);
  };

  const loadTicketById = async (ticketId) => {
    const found = await base44.entities.Ticket.get(ticketId).catch(() => null);
    if (!found) { setSearchError('Ticket not found.'); return; }
    await loadTicketData(found);
  };

  const handleSearch = async () => {
    const ref = ticketRef.trim().toUpperCase();
    if (!ref) return;
    setSearching(true);
    setSearchError('');
    try {
      const [ticketsByNum, ticketsByBookingRef] = await Promise.all([
        base44.entities.Ticket.filter({ ticket_number: ref }),
        base44.entities.Ticket.filter({ booking_ref: ref }),
      ]);
      const found = [...ticketsByNum, ...ticketsByBookingRef][0];
      if (!found) {
        setSearchError(`No ticket found for reference "${ref}".`);
        setSearching(false);
        return;
      }
      await loadTicketData(found);
      setSearching(false);
    } catch (e) {
      setSearchError('Error searching. Please try again.');
      setSearching(false);
    }
  };

  // --- Payment helpers ---
  const outstanding = (() => {
    if (!invoice) return 0;
    const total = invoice.total || 0;
    const paid  = invoice.amount_paid || 0;
    return Math.max(0, total - paid);
  })();

  const totalEntered = payments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
  const isFullyPaid  = invoice ? totalEntered >= outstanding - 0.001 : true; // if no invoice, just proceed

  const addPaymentLine = () => setPayments(p => [...p, { method: '', amount: '' }]);
  const removePaymentLine = (i) => setPayments(p => p.filter((_, idx) => idx !== i));
  const updatePayment = (i, field, val) => setPayments(p => p.map((x, idx) => idx === i ? { ...x, [field]: val } : x));

  const handlePaymentNext = () => {
    if (invoice && outstanding > 0) {
      const invalid = payments.some(p => !p.method);
      if (invalid) { setPayError('Please select a payment method for each line.'); return; }
      if (totalEntered < outstanding - 0.001) { setPayError(`Amount entered (£${totalEntered.toFixed(2)}) is less than the outstanding balance (£${outstanding.toFixed(2)})`); return; }
    }
    setPayError('');
    setStep(STEP_CONFIRM);
  };

  const handleConfirmAndPrint = async () => {
    setPrinting(true);
    try {
      // Record payments on invoice
      if (invoice && outstanding > 0) {
        const existingPayments = invoice.payments || [];
        const newPaymentEntries = payments
          .filter(p => p.method && parseFloat(p.amount) > 0)
          .map(p => ({
            method: p.method,
            amount: parseFloat(p.amount),
            date: new Date().toISOString(),
            note: 'Booking Out',
          }));
        const allPayments = [...existingPayments, ...newPaymentEntries];
        const newAmountPaid = allPayments.reduce((s, p) => s + (p.amount || 0), 0);
        const newStatus = newAmountPaid >= (invoice.total || 0) - 0.001 ? 'Paid' : 'Partial';
        await base44.entities.Invoice.update(invoice.id, {
          payments: allPayments,
          amount_paid: newAmountPaid,
          status: newStatus,
        });
      }

      // Mark ticket as collected / closed if it was ready_for_collection
      if (ticket && ticket.status === 'Ready for Collection') {
        await base44.entities.Ticket.update(ticket.id, { status: 'Completed', resolved_date: new Date().toISOString() });
      }

      // Print receipt
      const res = await base44.functions.invoke('generateBookingOutReceipt', {
        ticket_id: ticket.id,
        payments: payments.filter(p => p.method && parseFloat(p.amount) > 0),
      });
      const html = res.data?.html;
      if (html) {
        const win = window.open('', '_blank');
        win.document.write(html);
        win.document.close();
        setTimeout(() => win.print(), 500);
      }

      setStep(STEP_DONE);
    } catch (e) {
      alert('Error processing booking out: ' + e.message);
    }
    setPrinting(false);
  };

  const reset = (navigateAway = false) => {
    setStep(STEP_LOOKUP);
    setTicketRef('');
    setTicket(null);
    setInvoice(null);
    setBooking(null);
    setAllNotes([]);
    setCollectionNotes('');
    setPayments([{ method: '', amount: '' }]);
    setPayError('');
    setSearchError('');
    setShowInvoiceModal(false);
    setShowNotes(false);
    window.history.replaceState({}, '', window.location.pathname);
    if (navigateAway) window.history.back();
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-indigo-50 p-4 sm:p-8 flex items-start justify-center">
      <div className="w-full max-w-xl">

        {/* Header */}
        <div className="text-center mb-8 relative">
          {step !== STEP_DONE && (
            <button
              onClick={() => {
                if (step === STEP_CONFIRM) {
                  if (window.confirm('Are you sure you want to cancel this booking out? No payment will be recorded.')) {
                    reset(true);
                  }
                } else {
                  reset(true);
                }
              }}
              className="absolute right-0 top-0 flex items-center gap-1.5 text-sm text-slate-400 hover:text-red-500 transition-colors font-medium"
            >
              <X className="h-4 w-4" /> Close
            </button>
          )}
          <div className="inline-flex items-center gap-2 bg-indigo-600 text-white px-5 py-2 rounded-full text-sm font-bold mb-4">
            <PackageCheck className="h-4 w-4" /> BOOKING OUT
          </div>
          <h1 className="text-3xl font-black text-slate-800">Device Collection</h1>
          <p className="text-slate-500 mt-1">Process payment and hand back the device</p>
        </div>

        {/* Progress indicator */}
        <div className="flex items-center justify-center gap-2 mb-8">
          {[STEP_LOOKUP, STEP_PAYMENT, STEP_CONFIRM, STEP_DONE].map((s, i) => (
            <div key={s} className="flex items-center gap-2">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-colors ${
                step === s ? 'bg-indigo-600 text-white' :
                [STEP_LOOKUP, STEP_PAYMENT, STEP_CONFIRM, STEP_DONE].indexOf(step) > i ? 'bg-green-500 text-white' :
                'bg-slate-200 text-slate-400'
              }`}>{[STEP_LOOKUP, STEP_PAYMENT, STEP_CONFIRM, STEP_DONE].indexOf(step) > i ? '✓' : i + 1}</div>
              {i < 3 && <div className="w-8 h-0.5 bg-slate-200" />}
            </div>
          ))}
        </div>

        <div className="bg-white rounded-3xl shadow-xl border border-slate-100 p-6 sm:p-8">

          {/* ── STEP 1: Lookup ── */}
          {step === STEP_LOOKUP && (
            <div>
              <h2 className="text-xl font-bold text-slate-800 mb-1">Find Ticket</h2>
              <p className="text-slate-500 text-sm mb-6">Enter the ticket number or booking reference</p>
              <div className="relative mb-3">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
                <input
                  ref={inputRef}
                  value={ticketRef}
                  onChange={e => setTicketRef(e.target.value.toUpperCase())}
                  onKeyDown={e => e.key === 'Enter' && handleSearch()}
                  placeholder="e.g. WS-1234 or BK-5678"
                  className="w-full border-2 border-slate-200 rounded-2xl pl-12 pr-4 py-5 text-xl bg-slate-50 focus:outline-none focus:border-indigo-400 font-mono tracking-widest uppercase"
                />
              </div>
              {searchError && <p className="text-red-500 text-sm mb-3">{searchError}</p>}
              <Button onClick={handleSearch} disabled={searching || !ticketRef.trim()}
                className="w-full h-14 text-lg rounded-2xl bg-indigo-600 hover:bg-indigo-700 font-bold">
                {searching ? 'Searching...' : 'Find Ticket →'}
              </Button>
            </div>
          )}

          {/* ── STEP 2: Payment ── */}
          {step === STEP_PAYMENT && ticket && (
            <div>
              <h2 className="text-xl font-bold text-slate-800 mb-4">Payment</h2>

              {/* Ticket summary */}
              <div className="bg-slate-50 rounded-2xl p-4 mb-5">
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <p className="text-xs text-slate-400 font-semibold uppercase tracking-wide">Ticket</p>
                    <p className="text-lg font-black text-slate-800 font-mono">{ticket.ticket_number}</p>
                  </div>
                  <span className={`text-xs font-bold px-3 py-1 rounded-full ${
                    ticket.status === 'Ready for Collection' ? 'bg-green-100 text-green-700' :
                    'bg-slate-100 text-slate-600'
                  }`}>{ticket.status}</span>
                </div>
                <p className="text-sm font-semibold text-slate-700 truncate">{ticket.title}</p>
                {ticket.description && <p className="text-xs text-slate-500 mt-1 line-clamp-2">{ticket.description}</p>}
              </div>

              {/* Invoice / balance */}
              {invoice ? (
                <button onClick={() => setShowInvoiceModal(true)} className="w-full text-left border-2 border-indigo-100 rounded-2xl p-4 mb-5 bg-indigo-50 hover:bg-indigo-100 transition-colors">
                  <div className="flex justify-between text-sm mb-1 items-center">
                    <span className="text-slate-600 flex items-center gap-1.5"><FileText className="h-4 w-4 text-indigo-500" />Invoice {invoice.invoice_number}</span>
                    <span className="text-xs text-indigo-600 font-semibold underline">View details →</span>
                  </div>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-slate-500">Total</span>
                    <span className="font-bold text-slate-800">£{(invoice.total || 0).toFixed(2)}</span>
                  </div>
                  {(invoice.amount_paid || 0) > 0 && (
                    <div className="flex justify-between text-sm mb-1">
                      <span className="text-slate-500">Already paid</span>
                      <span className="text-green-600 font-semibold">-£{(invoice.amount_paid || 0).toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-black border-t border-indigo-200 pt-2 mt-2">
                    <span className="text-indigo-700">Outstanding</span>
                    <span className={outstanding > 0 ? 'text-red-600' : 'text-green-600'}>
                      £{outstanding.toFixed(2)}
                    </span>
                  </div>
                </button>
              ) : (
                <div className="bg-green-50 border border-green-200 rounded-2xl p-4 mb-5 text-sm text-green-700 font-medium">
                  ✓ No invoice found — no payment required.
                </div>
              )}

              {/* Important Collection Notes — always visible */}
              {collectionNotes && (
                <div className="bg-red-50 border-2 border-red-300 rounded-2xl p-4 mb-5">
                  <p className="text-xs font-bold text-red-700 uppercase tracking-wide mb-2">⚠️ Important Collection Notes</p>
                  <p className="text-sm text-red-900 whitespace-pre-wrap">{collectionNotes}</p>
                </div>
              )}

              {/* Other notes — collapsible */}
              {allNotes.length > 0 && (
                <div className="mb-5">
                  <button onClick={() => setShowNotes(v => !v)} className="w-full flex items-center justify-between px-4 py-3 rounded-2xl border-2 border-slate-200 bg-slate-50 hover:bg-slate-100 transition-colors text-sm font-semibold text-slate-600">
                    <span className="flex items-center gap-2"><MessageSquare className="h-4 w-4 text-slate-400" />Other Notes ({allNotes.length})</span>
                    {showNotes ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                  {showNotes && (
                    <div className="mt-2 space-y-2 max-h-64 overflow-y-auto">
                      {allNotes.map((n, i) => (
                        <div key={i} className="bg-white border border-slate-200 rounded-xl p-3">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-bold text-slate-500 uppercase">{n.note_type || 'note'}</span>
                            <span className="text-xs text-slate-400">{n.author_name || ''} · {new Date(n.created_date).toLocaleDateString('en-GB')}</span>
                          </div>
                          <p className="text-sm text-slate-700 whitespace-pre-wrap">{n.content}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Payment lines */}
              {invoice && outstanding > 0 && (
                <div className="mb-5">
                  <p className="text-sm font-bold text-slate-600 mb-3">Payment Method(s)</p>
                  <div className="space-y-3">
                    {payments.map((p, i) => (
                      <div key={i} className="flex gap-2 items-center">
                        <select
                          value={p.method}
                          onChange={e => updatePayment(i, 'method', e.target.value)}
                          className="flex-1 border-2 border-slate-200 rounded-xl px-3 py-3 text-sm bg-white focus:border-indigo-400 focus:outline-none"
                        >
                          <option value="">Select method…</option>
                          {paymentMethods.map(m => <option key={m} value={m}>{m}</option>)}
                        </select>
                        <div className="relative w-32">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-semibold">£</span>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={p.amount}
                            onChange={e => updatePayment(i, 'amount', e.target.value)}
                            placeholder={i === 0 && payments.length === 1 ? outstanding.toFixed(2) : '0.00'}
                            className="w-full border-2 border-slate-200 rounded-xl pl-7 pr-3 py-3 text-sm focus:border-indigo-400 focus:outline-none"
                          />
                        </div>
                        {payments.length > 1 && (
                          <button onClick={() => removePaymentLine(i)} className="text-slate-400 hover:text-red-500 p-1">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  <button onClick={addPaymentLine} className="mt-2 flex items-center gap-1 text-indigo-600 text-sm font-semibold hover:underline">
                    <Plus className="h-4 w-4" /> Add another payment method
                  </button>

                  {/* Running total */}
                  <div className="mt-3 flex justify-between text-sm font-bold bg-slate-50 rounded-xl px-4 py-2">
                    <span className="text-slate-600">Total entered</span>
                    <span className={totalEntered >= outstanding - 0.001 ? 'text-green-600' : 'text-red-500'}>
                      £{totalEntered.toFixed(2)}
                    </span>
                  </div>
                  {totalEntered > outstanding + 0.001 && (
                    <div className="mt-2 text-center text-amber-600 text-sm font-semibold bg-amber-50 rounded-xl px-4 py-2">
                      Change due: £{(totalEntered - outstanding).toFixed(2)}
                    </div>
                  )}
                </div>
              )}

              {payError && <p className="text-red-500 text-sm mb-3">{payError}</p>}

              <div className="flex gap-3">
                <Button variant="outline" onClick={() => setStep(STEP_LOOKUP)} className="h-12 px-5 rounded-2xl">← Back</Button>
                <Button onClick={handlePaymentNext}
                  className="flex-1 h-12 text-base rounded-2xl font-bold bg-indigo-600 hover:bg-indigo-700">
                  {invoice && outstanding > 0 ? 'Confirm Payment →' : 'Continue →'}
                </Button>
              </div>
            </div>
          )}

          {/* ── STEP 3: Confirm / Accessories ── */}
          {step === STEP_CONFIRM && ticket && (
            <div>
              <div className="flex items-center gap-2 mb-2">
                <CheckCircle2 className="h-6 w-6 text-green-500" />
                <h2 className="text-xl font-bold text-slate-800">Ready to Hand Back</h2>
              </div>
              <p className="text-slate-500 text-sm mb-5">Please check the following items are returned with the device.</p>

              {/* Accessories from ticket custom fields (Items Left with Asset) */}
              {(() => {
                const ticketAccessories = ticket.custom_fields?.accessories || {};
                const items = ticketAccessories.accessories || [];
                const bag = ticketAccessories.bag || '';
                const notes = ticketAccessories.notes || '';
                const allItems = [
                  ...items.map(getAccessoryLabel),
                  ...(bag ? [getAccessoryLabel(bag)] : []),
                ];
                // Also include items from BookingIn accessories (legacy)
                const bookingItems = booking ? (booking.accessories || []) : [];
                const combined = [...new Set([...allItems, ...bookingItems])];
                if (combined.length === 0 && !notes) return null;
                return (
                  <div className="bg-amber-50 border-2 border-amber-200 rounded-2xl p-4 mb-4">
                    <p className="text-xs font-bold text-amber-700 uppercase tracking-wide mb-2">📦 Items Left With Device</p>
                    <ul className="space-y-1">
                      {combined.map((a, i) => (
                        <li key={i} className="flex items-center gap-2 text-sm text-amber-900 font-medium">
                          <ChevronRight className="h-4 w-4 text-amber-500 flex-shrink-0" />
                          {a}
                        </li>
                      ))}
                    </ul>
                    {notes && <p className="text-xs text-amber-700 mt-2 italic">{notes}</p>}
                  </div>
                );
              })()}

              {/* Important Collection Notes — always visible */}
              {collectionNotes && (
                <div className="bg-red-50 border-2 border-red-300 rounded-2xl p-4 mb-4">
                  <p className="text-xs font-bold text-red-700 uppercase tracking-wide mb-2">⚠️ Important Collection Notes</p>
                  <p className="text-sm text-red-900 whitespace-pre-wrap">{collectionNotes}</p>
                </div>
              )}

              {/* Other notes toggle */}
              {allNotes.length > 0 && (
                <div className="mb-4">
                  <button onClick={() => setShowNotes(v => !v)} className="w-full flex items-center justify-between px-4 py-3 rounded-2xl border-2 border-slate-200 bg-slate-50 hover:bg-slate-100 transition-colors text-sm font-semibold text-slate-600">
                    <span className="flex items-center gap-2"><MessageSquare className="h-4 w-4 text-slate-400" />View Notes & Comments ({allNotes.length})</span>
                    {showNotes ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                  {showNotes && (
                    <div className="mt-2 space-y-2 max-h-48 overflow-y-auto">
                      {allNotes.map((n, i) => (
                        <div key={i} className="bg-white border border-slate-200 rounded-xl p-3">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-bold text-slate-500 uppercase">{n.note_type || 'note'}</span>
                            <span className="text-xs text-slate-400">{n.author_name || ''} · {new Date(n.created_date).toLocaleDateString('en-GB')}</span>
                          </div>
                          <p className="text-sm text-slate-700 whitespace-pre-wrap">{n.content}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Payment summary */}
              {invoice && outstanding > 0 && (
                <div className="bg-green-50 border-2 border-green-200 rounded-2xl p-4 mb-4">
                  <p className="text-xs font-bold text-green-700 uppercase tracking-wide mb-2">💳 Payment Received</p>
                  {payments.filter(p => p.method).map((p, i) => (
                    <div key={i} className="flex justify-between text-sm font-medium text-green-800">
                      <span>{p.method}</span>
                      <span>£{parseFloat(p.amount || 0).toFixed(2)}</span>
                    </div>
                  ))}
                  {totalEntered > outstanding + 0.001 && (
                    <div className="flex justify-between text-sm font-bold text-amber-700 border-t border-green-300 mt-2 pt-2">
                      <span>Change Due</span>
                      <span>£{(totalEntered - outstanding).toFixed(2)}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="flex gap-3">
                <Button variant="outline" onClick={() => setStep(STEP_PAYMENT)} className="h-12 px-5 rounded-2xl">← Back</Button>
                <Button onClick={handleConfirmAndPrint} disabled={printing}
                  className="flex-1 h-12 text-base rounded-2xl font-bold bg-green-600 hover:bg-green-700 flex items-center justify-center gap-2">
                  <Printer className="h-5 w-5" />
                  {printing ? 'Processing...' : 'Complete & Print Receipt'}
                </Button>
              </div>
            </div>
          )}

          {/* ── STEP 4: Done ── */}
          {step === STEP_DONE && (
            <div className="text-center">
              <div className="flex justify-center mb-4">
                <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center">
                  <CheckCircle2 className="h-12 w-12 text-green-500" />
                </div>
              </div>
              <h2 className="text-2xl font-black text-slate-800 mb-2">Device Handed Back!</h2>
              <p className="text-slate-500 mb-2">Ticket <span className="font-mono font-bold text-slate-700">{ticket?.ticket_number}</span> has been completed.</p>
              {invoice && <p className="text-green-600 font-semibold mb-6">✓ Payment recorded</p>}

              <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 mb-6 flex items-center gap-3">
                <Star className="h-5 w-5 text-indigo-400 flex-shrink-0" />
                <p className="text-sm text-indigo-700">Don't forget to ask the customer to leave a review!</p>
              </div>

              <Button onClick={reset} className="w-full h-14 text-lg rounded-2xl font-bold bg-indigo-600 hover:bg-indigo-700">
                Process Next Collection
              </Button>
            </div>
          )}

        </div>
      </div>

      {/* Invoice Detail Modal */}
      {showInvoiceModal && invoice && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={() => setShowInvoiceModal(false)}>
          <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-6 border-b">
              <div>
                <h2 className="text-xl font-black text-slate-800">Invoice {invoice.invoice_number}</h2>
                <p className="text-sm text-slate-500 mt-0.5">{new Date(invoice.invoice_date || invoice.created_date).toLocaleDateString('en-GB')}</p>
              </div>
              <button onClick={() => setShowInvoiceModal(false)} className="text-slate-400 hover:text-slate-600 p-2">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {/* Status */}
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Status</span>
                <span className={`text-xs font-bold px-3 py-1 rounded-full ${invoice.status === 'Paid' ? 'bg-green-100 text-green-700' : invoice.status === 'Overdue' ? 'bg-red-100 text-red-700' : 'bg-indigo-100 text-indigo-700'}`}>{invoice.status}</span>
              </div>

              {/* Line items */}
              {invoice.items && invoice.items.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wide mb-2">Items</p>
                  <div className="space-y-2">
                    {invoice.items.map((item, i) => (
                      <div key={i} className="flex items-start justify-between gap-2 py-2 border-b border-slate-100 last:border-0">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-slate-800">{item.description || item.name}</p>
                          {item.quantity > 1 && <p className="text-xs text-slate-400">Qty: {item.quantity}</p>}
                        </div>
                        <p className="text-sm font-bold text-slate-700 flex-shrink-0">£{((item.unit_price || 0) * (item.quantity || 1)).toFixed(2)}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Totals */}
              <div className="bg-slate-50 rounded-2xl p-4 space-y-2">
                {invoice.subtotal != null && (
                  <div className="flex justify-between text-sm text-slate-600">
                    <span>Subtotal</span><span>£{(invoice.subtotal || 0).toFixed(2)}</span>
                  </div>
                )}
                {invoice.vat_amount > 0 && (
                  <div className="flex justify-between text-sm text-slate-600">
                    <span>VAT</span><span>£{(invoice.vat_amount || 0).toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-black text-slate-800 border-t border-slate-200 pt-2">
                  <span>Total</span><span>£{(invoice.total || 0).toFixed(2)}</span>
                </div>
                {(invoice.amount_paid || 0) > 0 && (
                  <div className="flex justify-between text-sm text-green-600 font-semibold">
                    <span>Paid</span><span>-£{(invoice.amount_paid || 0).toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-black border-t border-slate-200 pt-2">
                  <span className="text-indigo-700">Outstanding</span>
                  <span className={outstanding > 0 ? 'text-red-600' : 'text-green-600'}>£{outstanding.toFixed(2)}</span>
                </div>
              </div>

              {/* Notes on invoice */}
              {invoice.notes && (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3">
                  <p className="text-xs font-bold text-amber-600 mb-1">Notes</p>
                  <p className="text-sm text-amber-900 whitespace-pre-wrap">{invoice.notes}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
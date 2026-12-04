import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { ArrowLeft, CheckCircle2, Printer, Mail, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import BookingApprovalSection from '@/components/booking/BookingApprovalSection';
import { useToast } from '@/components/ui/use-toast';
import { printTicketLabel } from '@/utils/labelPrinting';

// Labels printed for a new booking: one for the device, one for the bag/paperwork
const BOOKING_LABEL_COPIES = 2;

const SECTIONS = [
  { id: 'problem', label: 'Problem Description', emoji: '🔧' },
  { id: 'device', label: 'Device & Damage', emoji: '💻' },
  { id: 'accessories', label: 'Accessories', emoji: '🔌' },
  { id: 'customer', label: 'Customer Details', emoji: '👤' },
  { id: 'priority', label: 'Priority & Terms', emoji: '⚡' },
];

export default function BookingApproval() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [emailSending, setEmailSending] = useState(false);
  const [editingSection, setEditingSection] = useState(null);
  const [sectionsApproved, setSectionsApproved] = useState({});
  const [bookingSettings, setBookingSettings] = useState({});

  useEffect(() => {
    Promise.all([
      base44.functions.invoke('getBookingByRef', { booking_id: id }),
      base44.functions.invoke('getBookingSettings', {}),
    ]).then(([bookingRes, settingsRes]) => {
      setBooking(bookingRes.data?.booking);
      setSectionsApproved(bookingRes.data?.booking?.sections_approved || {});
      setBookingSettings(settingsRes.data?.settings || {});
      setLoading(false);
    }).catch(() => setLoading(false));
  }, [id]);

  const approveSection = async (sectionId) => {
    const newApprovals = { ...sectionsApproved, [sectionId]: true };
    setSectionsApproved(newApprovals);
    await base44.functions.invoke('saveBookingIn', {
      booking_id: booking.id,
      data: { sections_approved: newApprovals },
    });
  };

  const saveEdit = async (sectionData) => {
    const oldData = { ...booking };
    await base44.functions.invoke('saveBookingIn', {
      booking_id: booking.id,
      data: sectionData,
    });
    // Record in audit log
    const changedFields = Object.keys(sectionData).filter(k => JSON.stringify(sectionData[k]) !== JSON.stringify(oldData[k]));
    if (changedFields.length > 0) {
      await base44.functions.invoke('recordAuditLog', {
        event: { type: 'update', entity_name: 'BookingIn', entity_id: booking.id },
        data: { ...oldData, ...sectionData },
        old_data: oldData,
      });
    }
    setBooking(prev => ({ ...prev, ...sectionData }));
    setEditingSection(null);
    toast({ title: 'Section updated' });
  };

  const allApproved = SECTIONS.every(s => sectionsApproved[s.id]);

  const handleProcess = async () => {
    setProcessing(true);
    const res = await base44.functions.invoke('processBookingIn', { booking_id: booking.id });
    if (res.data?.success) {
      toast({ title: `Booking processed! Ticket ${res.data.ticket_number} created.` });
      setBooking(prev => ({ ...prev, status: 'processed', ticket_id: res.data.ticket_id }));
      await printBookingLabels(res.data.ticket_id);
    } else {
      toast({ title: 'Error: ' + (res.data?.error || 'Unknown'), variant: 'destructive' });
    }
    setProcessing(false);
  };

  const [printingLabels, setPrintingLabels] = useState(false);
  const printBookingLabels = async (ticketId) => {
    if (!ticketId) return;
    setPrintingLabels(true);
    try {
      const ticket = await base44.entities.Ticket.get(ticketId);
      const client = ticket.client_id ? await base44.entities.Client.get(ticket.client_id).catch(() => null) : null;
      const direct = await printTicketLabel(ticket, client, { copies: BOOKING_LABEL_COPIES });
      if (direct) toast({ title: `${BOOKING_LABEL_COPIES} labels sent to the label printer` });
    } catch (e) {
      toast({ title: 'Labels not printed: ' + (e?.response?.data?.error || e.message), variant: 'destructive' });
    } finally {
      setPrintingLabels(false);
    }
  };

  const handlePrintReceipt = async () => {
    const res = await base44.functions.invoke('generateBookingReceipt', { booking_id: booking.id });
    if (res.data?.html) {
      const w = window.open('', '_blank');
      w.document.write(res.data.html);
      w.document.close();
      w.print();
    }
  };

  const handleEmailReceipt = async () => {
    if (!booking.customer_email) {
      toast({ title: 'No email address on record', variant: 'destructive' });
      return;
    }
    setEmailSending(true);
    await base44.functions.invoke('sendBookingReceipt', { booking_id: booking.id, email_to: booking.customer_email });
    toast({ title: `Receipt emailed to ${booking.customer_email}` });
    setEmailSending(false);
  };

  if (loading) return <div className="flex items-center justify-center h-full"><div className="animate-spin h-8 w-8 border-b-2 border-primary rounded-full" /></div>;
  if (!booking) return <div className="p-8 text-center text-muted-foreground">Booking not found.</div>;

  return (
    <div className="max-w-3xl mx-auto p-4 sm:p-6">
      <div className="flex items-center gap-3 mb-6">
        <Button variant="ghost" size="sm" onClick={() => navigate('/bookings')} className="h-8 w-8 p-0">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-xl font-bold text-foreground">Booking Approval</h1>
          <p className="text-sm text-muted-foreground font-mono">{booking.booking_ref}</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span className={`text-xs px-3 py-1 rounded-full font-semibold ${
            booking.status === 'processed' ? 'bg-green-100 text-green-700' :
            booking.status === 'pending_approval' ? 'bg-orange-100 text-orange-700' :
            'bg-blue-100 text-blue-700'
          }`}>{booking.status?.replace('_', ' ').toUpperCase()}</span>
        </div>
      </div>

      {/* Progress bar */}
      <div className="flex gap-1.5 mb-6">
        {SECTIONS.map(s => (
          <div key={s.id} className={`h-2 flex-1 rounded-full transition-all ${sectionsApproved[s.id] ? 'bg-green-500' : 'bg-slate-200'}`} />
        ))}
      </div>

      {/* Sections */}
      <div className="space-y-3 mb-6">
        {SECTIONS.map(section => (
          <BookingApprovalSection
            key={section.id}
            section={section}
            booking={booking}
            isApproved={sectionsApproved[section.id]}
            isEditing={editingSection === section.id}
            isLocked={booking.status === 'processed'}
            bookingSettings={bookingSettings}
            onApprove={() => approveSection(section.id)}
            onEdit={() => setEditingSection(section.id)}
            onCancelEdit={() => setEditingSection(null)}
            onSaveEdit={saveEdit}
          />
        ))}
      </div>

      {/* Client Portal QR Code */}
      {booking.customer_email && (
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 mb-4 flex items-center gap-4">
          <img
            src={`https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=${encodeURIComponent(`${window.location.origin}/portal?email=${encodeURIComponent(booking.customer_email)}`)}`}
            alt="Client Portal QR"
            className="w-24 h-24 rounded-xl border border-slate-200 flex-shrink-0"
          />
          <div>
            <p className="font-semibold text-slate-700 text-sm">Client Portal QR Code</p>
            <p className="text-xs text-slate-500 mt-0.5 break-all">{`${window.location.origin}/portal?email=${encodeURIComponent(booking.customer_email)}`}</p>
          </div>
        </div>
      )}

      {/* Actions */}
      {booking.status === 'processed' ? (
        <div className="bg-green-50 border-2 border-green-300 rounded-2xl p-5">
          <p className="text-green-700 font-bold text-lg mb-3">✓ Booking Processed</p>
          {booking.ticket_id && (
            <Button variant="outline" onClick={() => navigate(`/tickets/${booking.ticket_id}`)} className="mr-2">
              View Ticket →
            </Button>
          )}
          <Button variant="outline" onClick={handlePrintReceipt}><Printer className="h-4 w-4 mr-1" /> Print Receipt</Button>
          {booking.ticket_id && (
            <Button variant="outline" className="ml-2" onClick={() => printBookingLabels(booking.ticket_id)} disabled={printingLabels}>
              {printingLabels ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Printer className="h-4 w-4 mr-1" />}
              Print {BOOKING_LABEL_COPIES} Labels
            </Button>
          )}
          {booking.customer_email && (
            <Button variant="outline" className="ml-2" onClick={handleEmailReceipt} disabled={emailSending}>
              {emailSending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Mail className="h-4 w-4 mr-1" />}
              Email Receipt
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {allApproved ? (
            <div className="bg-blue-50 border-2 border-blue-300 rounded-2xl p-5">
              <p className="font-semibold text-blue-800 mb-3">All sections approved — ready to process!</p>
              <div className="flex gap-3 flex-wrap">
                <Button onClick={handleProcess} disabled={processing} className="bg-green-600 hover:bg-green-700 h-12 px-6 text-base font-bold rounded-xl">
                  {processing ? <Loader2 className="h-5 w-5 animate-spin mr-2" /> : <CheckCircle2 className="h-5 w-5 mr-2" />}
                  Process to System
                </Button>
                <Button variant="outline" onClick={handlePrintReceipt} className="h-12">
                  <Printer className="h-4 w-4 mr-2" /> Print Receipt
                </Button>
                {booking.customer_email && (
                  <Button variant="outline" onClick={handleEmailReceipt} disabled={emailSending} className="h-12">
                    {emailSending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Mail className="h-4 w-4 mr-1" />}
                    Email Receipt
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <p className="text-center text-muted-foreground py-3">
              Approve all {SECTIONS.length - Object.keys(sectionsApproved).length} remaining sections to process this booking.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
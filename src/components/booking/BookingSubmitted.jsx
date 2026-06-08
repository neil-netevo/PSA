import { useState, useEffect } from 'react';
import { CheckCircle2, Mail, Printer, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { base44 } from '@/api/base44Client';

export default function BookingSubmitted({ bookingRef, bookingId, bookingData }) {
  const customerEmail = bookingData?.customer_email || '';
  const portalTarget = customerEmail
    ? `${window.location.origin}/portal?email=${encodeURIComponent(customerEmail)}`
    : (bookingRef || bookingId || '');
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(portalTarget)}`;

  const [emailInput, setEmailInput] = useState(bookingData?.customer_email || '');
  const [emailSent, setEmailSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deletePasswordError, setDeletePasswordError] = useState('');

  const noStorageConsent = bookingData?.gdpr_storage_consent === false;

  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'Enter' && !deleteConfirm) {
        window.location.reload();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [deleteConfirm]);

  const handleSendEmail = async () => {
    if (!emailInput.trim() || !bookingId) return;
    setSending(true);
    setEmailError('');
    try {
      const res = await base44.functions.invoke('sendBookingReceipt', {
        booking_id: bookingId,
        email_to: emailInput.trim(),
      });
      if (res.data?.success) {
        setEmailSent(true);
      } else {
        setEmailError(res.data?.error || 'Failed to send email.');
      }
    } catch (e) {
      setEmailError('Failed to send email. Please ask staff to email your receipt.');
    }
    setSending(false);
  };

  const handlePrint = async () => {
    if (!bookingId) return;
    try {
      const res = await base44.functions.invoke('generateBookingReceipt', { booking_id: bookingId });
      const html = res.data?.html;
      if (html) {
        const win = window.open('', '_blank');
        win.document.write(html);
        win.document.close();
        win.print();
      }
    } catch (e) {
      alert('Could not generate receipt. Please ask staff for assistance.');
    }
  };

  const handleDelete = async () => {
    if (!bookingId) return;
    setDeletePasswordError('');
    // Verify staff password before deleting
    try {
      const user = await base44.auth.me();
      if (!user) { setDeletePasswordError('Not authenticated.'); return; }
      const res = await base44.functions.invoke('verifyStaffPassword', {
        email: user.email,
        password: deletePassword,
      });
      if (!res.data?.verified) {
        setDeletePasswordError(res.data?.error || 'Incorrect password. Please try again.');
        return;
      }
    } catch (_e) {
      setDeletePasswordError('Could not verify password. Please ask staff for assistance.');
      return;
    }
    setDeleting(true);
    try {
      await base44.entities.BookingIn.delete(bookingId);
      setDeleted(true);
    } catch (e) {
      alert('Could not delete booking data. Please ask staff.');
    }
    setDeleting(false);
  };

  if (deleted) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl shadow-xl border border-slate-100 p-8 text-center">
          <Trash2 className="h-16 w-16 text-slate-400 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-slate-800 mb-2">Data Deleted</h1>
          <p className="text-slate-500 mb-6">Your booking data has been removed from our system. Please retain your printed receipt for reference.</p>
          <Button onClick={() => window.location.reload()} className="w-full h-14 text-lg rounded-2xl bg-slate-700 hover:bg-slate-800 font-bold">
            Done
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-50 to-blue-50 flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-3xl shadow-xl border border-green-100 p-8 text-center">
        <div className="flex justify-center mb-4">
          <CheckCircle2 className="h-20 w-20 text-green-500" />
        </div>
        <h1 className="text-3xl font-bold text-slate-800 mb-2">Booking Received!</h1>
        <p className="text-slate-500 text-lg mb-6">A member of staff will be with you shortly to complete the check-in.</p>

        <div className="bg-slate-50 rounded-2xl p-5 mb-5">
          <p className="text-sm text-slate-500 mb-1">Your booking reference</p>
          <p className="text-3xl font-black text-slate-800 tracking-widest">{bookingRef || '—'}</p>
          <div className="flex justify-center mt-4">
            <img src={qrUrl} alt="QR Code" className="w-32 h-32 rounded-xl" />
          </div>
          <p className="text-xs text-slate-400 mt-2">{customerEmail ? 'Scan to access your Client Portal' : 'Keep this reference handy'}</p>
        </div>

        {/* Email receipt */}
        {!emailSent ? (
          <div className="mb-4">
            <p className="text-sm font-semibold text-slate-600 mb-2 text-left">Email your receipt:</p>
            <div className="flex gap-2">
              <Input
                value={emailInput}
                onChange={e => setEmailInput(e.target.value)}
                placeholder="your@email.com"
                type="email"
                className="h-12 rounded-xl border-2 flex-1"
              />
              <Button onClick={handleSendEmail} disabled={sending || !emailInput.trim()}
                className="h-12 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 flex items-center gap-2">
                <Mail className="h-4 w-4" />{sending ? '...' : 'Send'}
              </Button>
            </div>
            {emailError && <p className="text-red-500 text-xs mt-1 text-left">{emailError}</p>}
          </div>
        ) : (
          <div className="mb-4 bg-green-50 border border-green-200 rounded-xl p-3 text-sm text-green-700 font-medium">
            ✓ Receipt emailed to {emailInput}
          </div>
        )}

        {/* Print button */}
        <Button variant="outline" onClick={handlePrint} className="w-full h-12 rounded-xl mb-3 flex items-center justify-center gap-2">
          <Printer className="h-4 w-4" /> Print Receipt
        </Button>

        {/* No consent — show delete option */}
        {noStorageConsent && (
          <div className="mt-4 border-2 border-amber-300 rounded-2xl p-4 bg-amber-50">
            <p className="text-sm text-amber-800 font-semibold mb-3">
              You did not consent to data storage. Please print your receipt above, then delete your booking data below.
            </p>
            {!deleteConfirm ? (
              <Button onClick={() => setDeleteConfirm(true)} variant="outline"
                className="w-full h-12 rounded-xl border-red-400 text-red-600 hover:bg-red-50 flex items-center justify-center gap-2">
                <Trash2 className="h-4 w-4" /> Delete My Data
              </Button>
            ) : (
              <div>
                <p className="text-sm text-red-700 mb-2 font-medium">A staff member must enter their password to confirm deletion.</p>
                <Input
                  type="password"
                  value={deletePassword}
                  onChange={e => { setDeletePassword(e.target.value); setDeletePasswordError(''); }}
                  placeholder="Staff password"
                  className="h-12 rounded-xl border-2 mb-2"
                />
                {deletePasswordError && <p className="text-red-600 text-xs mb-2">{deletePasswordError}</p>}
                <div className="flex gap-2">
                  <Button onClick={() => { setDeleteConfirm(false); setDeletePassword(''); setDeletePasswordError(''); }} variant="outline" className="flex-1 h-12 rounded-xl">Cancel</Button>
                  <Button onClick={handleDelete} disabled={deleting || !deletePassword.trim()}
                    className="flex-1 h-12 rounded-xl bg-red-600 hover:bg-red-700 font-bold">
                    {deleting ? 'Deleting...' : 'Confirm Delete'}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        <Button onClick={() => window.location.reload()} className="w-full h-14 text-lg rounded-2xl bg-blue-600 hover:bg-blue-700 font-bold mt-4">
          Start New Booking
          <span className="ml-2 text-sm font-normal opacity-75">(or press Enter)</span>
        </Button>
      </div>
    </div>
  );
}
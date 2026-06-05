import { CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function BookingSubmitted({ bookingRef, bookingId }) {
  const qrData = encodeURIComponent(bookingRef || bookingId || '');
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${qrData}`;

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-50 to-blue-50 flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-3xl shadow-xl border border-green-100 p-8 text-center">
        <div className="flex justify-center mb-4">
          <CheckCircle2 className="h-20 w-20 text-green-500" />
        </div>
        <h1 className="text-3xl font-bold text-slate-800 mb-2">Booking Received!</h1>
        <p className="text-slate-500 text-lg mb-6">A member of staff will be with you shortly to complete the check-in.</p>

        <div className="bg-slate-50 rounded-2xl p-5 mb-6">
          <p className="text-sm text-slate-500 mb-1">Your booking reference</p>
          <p className="text-3xl font-black text-slate-800 tracking-widest">{bookingRef || '—'}</p>
          <div className="flex justify-center mt-4">
            <img src={qrUrl} alt="QR Code" className="w-32 h-32 rounded-xl" />
          </div>
          <p className="text-xs text-slate-400 mt-2">Keep this reference handy</p>
        </div>

        <Button onClick={() => window.location.reload()} className="w-full h-14 text-lg rounded-2xl bg-blue-600 hover:bg-blue-700 font-bold">
          Start New Booking
        </Button>
      </div>
    </div>
  );
}
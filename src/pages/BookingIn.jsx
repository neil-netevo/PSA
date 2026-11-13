import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import BookingProgressCards from '@/components/booking/BookingProgressCards';
import BookingStepProblem from '@/components/booking/BookingStepProblem';
import BookingStepDevice from '@/components/booking/BookingStepDevice';
import BookingStepAccessories from '@/components/booking/BookingStepAccessories';
import BookingStepCustomer from '@/components/booking/BookingStepCustomer';
import BookingStepPriorityTC from '@/components/booking/BookingStepPriorityTC';
import BookingSubmitted from '@/components/booking/BookingSubmitted';

export default function BookingIn() {
  const [currentStep, setCurrentStep] = useState(0);
  const [completedSteps, setCompletedSteps] = useState([]);
  const [bookingData, setBookingData] = useState({});
  const [bookingId, setBookingId] = useState(null);
  const [bookingRef, setBookingRef] = useState(null);
  const [settings, setSettings] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const [finalBookingData, setFinalBookingData] = useState(null);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  useEffect(() => {
    base44.functions.invoke('getBookingSettings', {})
      .then(r => setSettings(r.data?.settings || {}))
      .catch(() => setSettings({}));
  }, []);

  const completeStep = async (stepIndex, stepData) => {
    const merged = { ...bookingData, ...stepData };
    setBookingData(merged);
    if (!completedSteps.includes(stepIndex)) {
      setCompletedSteps(prev => [...prev, stepIndex]);
    }

    // Auto-save progress
    try {
      const res = await base44.functions.invoke('saveBookingIn', {
        booking_id: bookingId || undefined,
        data: { ...merged, status: 'pending_approval' },
      });
      if (!bookingId && res.data?.booking?.id) {
        setBookingId(res.data.booking.id);
        setBookingRef(res.data.booking_ref);
      }
    } catch (_e) { /* non-blocking */ }

    if (stepIndex < 4) {
      setCurrentStep(stepIndex + 1);
    }
  };

  const handleFinalSubmit = async (tcData) => {
    const { signature, ...rest } = tcData;
    const finalData = { ...bookingData, ...rest, tc_signature: signature || null };
    const res = await base44.functions.invoke('saveBookingIn', {
      booking_id: bookingId || undefined,
      data: { ...finalData, status: 'pending_approval' },
    });
    const id = bookingId || res.data?.booking?.id;
    const ref = bookingRef || res.data?.booking_ref;
    if (!completedSteps.includes(4)) setCompletedSteps(prev => [...prev, 4]);
    setBookingId(id);
    setBookingRef(ref);
    setFinalBookingData(finalData);
    setSubmitted(true);
  };

  const handleCancel = async () => {
    // Delete draft booking if one was created
    if (bookingId) {
      try { await base44.entities.BookingIn.delete(bookingId); } catch (_e) {}
    }
    window.location.reload();
  };

  if (submitted) {
    return <BookingSubmitted bookingRef={bookingRef} bookingId={bookingId} bookingData={finalBookingData || bookingData} />;
  }

  return (
    <div className="keep-light min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 p-4 sm:p-6 light" style={{ colorScheme: 'light' }}>
      <div className="max-w-3xl mx-auto">
        {/* Header */}
        <div className="text-center mb-6 relative">
          <h1 className="text-3xl sm:text-4xl font-bold text-slate-800">Book Your Repair</h1>
          <p className="text-slate-500 mt-1 text-lg">Tell us about your device and issue</p>
          {/* Cancel button */}
          <div className="mt-3">
            {!showCancelConfirm ? (
              <button
                onClick={() => setShowCancelConfirm(true)}
                className="text-sm text-red-400 hover:text-red-600 underline"
              >
                Cancel & Clear All Data
              </button>
            ) : (
              <div className="inline-flex items-center gap-3 bg-red-50 border border-red-200 rounded-2xl px-4 py-2">
                <span className="text-sm text-red-700 font-medium">Are you sure? All data will be lost.</span>
                <button onClick={handleCancel} className="text-sm font-bold text-red-600 hover:text-red-800 bg-red-100 hover:bg-red-200 px-3 py-1 rounded-xl">Yes, Cancel</button>
                <button onClick={() => setShowCancelConfirm(false)} className="text-sm text-slate-500 hover:text-slate-700">Keep Going</button>
              </div>
            )}
          </div>
        </div>

        {/* Progress Cards */}
        <div className="mb-8">
          <BookingProgressCards
            currentStep={currentStep}
            completedSteps={completedSteps}
            onStepClick={setCurrentStep}
          />
        </div>

        {/* Step Content — use key={currentStep} REMOVED so state persists; pass full bookingData so each step restores its fields */}
        <div className="bg-white rounded-3xl shadow-lg border border-slate-100 p-4 sm:p-8 text-slate-800">
          {currentStep === 0 && (
            <BookingStepProblem
              key="step-problem"
              data={bookingData}
              settings={settings}
              onComplete={(d) => completeStep(0, d)}
            />
          )}
          {currentStep === 1 && (
            <BookingStepCustomer
              key="step-customer"
              data={bookingData}
              settings={settings}
              onComplete={(d) => completeStep(1, d)}
              onBack={() => setCurrentStep(0)}
            />
          )}
          {currentStep === 2 && (
            <BookingStepDevice
              key="step-device"
              data={bookingData}
              settings={settings}
              onComplete={(d) => completeStep(2, d)}
              onBack={() => setCurrentStep(1)}
            />
          )}
          {currentStep === 3 && (
            <BookingStepAccessories
              key="step-accessories"
              data={bookingData}
              settings={settings}
              onComplete={(d) => completeStep(3, d)}
              onBack={() => setCurrentStep(2)}
            />
          )}
          {currentStep === 4 && (
            <BookingStepPriorityTC
              key="step-priority"
              data={bookingData}
              settings={settings}
              onComplete={handleFinalSubmit}
              onBack={() => setCurrentStep(3)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
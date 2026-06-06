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

  useEffect(() => {
    base44.functions.invoke('getBookingSettings', {})
      .then(r => setSettings(r.data?.settings || {}))
      .catch(() => setSettings({}));
  }, []);

  const updateData = (stepData) => {
    setBookingData(prev => ({ ...prev, ...stepData }));
  };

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

  if (submitted) {
    return <BookingSubmitted bookingRef={bookingRef} bookingId={bookingId} bookingData={finalBookingData || bookingData} />;
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 p-4 sm:p-6">
      <div className="max-w-3xl mx-auto">
        {/* Header */}
        <div className="text-center mb-6">
          <h1 className="text-3xl sm:text-4xl font-bold text-slate-800">Book Your Repair</h1>
          <p className="text-slate-500 mt-1 text-lg">Tell us about your device and issue</p>
        </div>

        {/* Progress Cards */}
        <div className="mb-8">
          <BookingProgressCards
            currentStep={currentStep}
            completedSteps={completedSteps}
            onStepClick={setCurrentStep}
          />
        </div>

        {/* Step Content */}
        <div className="bg-white rounded-3xl shadow-lg border border-slate-100 p-4 sm:p-8">
          {currentStep === 0 && (
            <BookingStepProblem
              data={bookingData}
              settings={settings}
              onComplete={(d) => completeStep(0, d)}
            />
          )}
          {currentStep === 1 && (
            <BookingStepCustomer
              data={bookingData}
              settings={settings}
              onComplete={(d) => completeStep(1, d)}
              onBack={() => setCurrentStep(0)}
            />
          )}
          {currentStep === 2 && (
            <BookingStepDevice
              data={bookingData}
              settings={settings}
              onComplete={(d) => completeStep(2, d)}
              onBack={() => setCurrentStep(1)}
            />
          )}
          {currentStep === 3 && (
            <BookingStepAccessories
              data={bookingData}
              settings={settings}
              onComplete={(d) => completeStep(3, d)}
              onBack={() => setCurrentStep(2)}
            />
          )}
          {currentStep === 4 && (
            <BookingStepPriorityTC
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
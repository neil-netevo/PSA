import { useState } from 'react';
import { AlertTriangle, Zap, Clock, ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import SignaturePad from './SignaturePad';

const PRIORITY_OPTIONS = [
  { value: 'Normal', label: 'Normal', icon: Clock, color: 'green', desc: 'Standard turnaround', extra: 0 },
  { value: 'High', label: 'High', icon: Zap, color: 'orange', desc: "We'll prioritise your repair", extra: 0 },
  { value: 'Urgent', label: 'Urgent', icon: AlertTriangle, color: 'red', desc: 'Next available slot', extra: null },
];

export default function BookingStepPriorityTC({ data, settings, onComplete, onBack }) {
  const urgentCharge = settings?.urgent_extra_charge ?? 30;
  const tcText = settings?.tc_text || '';
  const [priority, setPriority] = useState(data.priority || 'Normal');
  const [tcAccepted, setTcAccepted] = useState(false);
  const [showTC, setShowTC] = useState(false);
  const [signatureData, setSignatureData] = useState(data.signature || null);

  // GDPR consents
  const [gdprStorageConsent, setGdprStorageConsent] = useState(true);
  const [gdprPhone, setGdprPhone] = useState(false);
  const [gdprEmail, setGdprEmail] = useState(false);
  const [gdprSMS, setGdprSMS] = useState(false);
  const [gdprNewsletter, setGdprNewsletter] = useState(false);
  // Free remote support agent on the device (Netevo Essentials). Ticked by default; the customer can untick.
  const [installEssentials, setInstallEssentials] = useState(data.install_essentials ?? true);

  PRIORITY_OPTIONS[2].extra = urgentCharge;

  const selectedOption = PRIORITY_OPTIONS.find(p => p.value === priority);

  const handleSubmit = () => {
    if (!tcAccepted || !signatureData) return;
    onComplete({
      signature: signatureData,
      priority,
      priority_extra_charge: selectedOption?.extra || 0,
      tc_accepted: true,
      tc_accepted_at: new Date().toISOString(),
      gdpr_storage_consent: gdprStorageConsent,
      gdpr_contact_phone: gdprPhone,
      gdpr_contact_email: gdprEmail,
      gdpr_contact_sms: gdprSMS,
      gdpr_newsletter: gdprNewsletter,
      install_essentials: installEssentials,
    });
  };

  return (
    <div>
      <h2 className="text-2xl sm:text-3xl font-bold text-slate-800 mb-2">Priority & Terms</h2>
      <p className="text-slate-500 mb-6 text-lg">How urgent is your repair?</p>

      <div className="grid grid-cols-3 gap-3 mb-6">
        {PRIORITY_OPTIONS.map(opt => {
          const Icon = opt.icon;
          const isSelected = priority === opt.value;
          const colorClasses = {
            green: isSelected ? 'border-green-500 bg-green-50 text-green-700' : 'border-slate-200 text-slate-600',
            orange: isSelected ? 'border-orange-500 bg-orange-50 text-orange-700' : 'border-slate-200 text-slate-600',
            red: isSelected ? 'border-red-500 bg-red-50 text-red-700' : 'border-slate-200 text-slate-600',
          };
          return (
            <button key={opt.value} type="button" onClick={() => setPriority(opt.value)}
              className={`flex flex-col items-center py-5 px-3 rounded-2xl border-2 transition-all ${colorClasses[opt.color]}`}>
              <Icon className="h-8 w-8 mb-2" />
              <span className="text-base font-bold">{opt.label}</span>
              <span className="text-xs mt-1 text-center leading-tight opacity-80">{opt.desc}</span>
              {opt.extra > 0 && (
                <span className="mt-2 text-xs font-bold bg-red-100 text-red-700 px-2 py-0.5 rounded-full">+£{opt.extra}</span>
              )}
              {opt.extra === 0 && opt.value !== 'Normal' && (
                <span className="mt-2 text-xs opacity-60">No extra charge</span>
              )}
            </button>
          );
        })}
      </div>

      {priority === 'Urgent' && urgentCharge > 0 && (
        <div className="bg-red-50 border-2 border-red-200 rounded-2xl p-4 mb-5 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-red-500 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-red-700">Urgent Priority Selected</p>
            <p className="text-red-600 text-sm mt-0.5">An additional <strong>£{urgentCharge}</strong> priority charge will be added to your repair invoice.</p>
          </div>
        </div>
      )}

      {/* GDPR Section */}
      <div className="border-2 border-slate-200 rounded-2xl p-5 mb-5 space-y-4">
        <h3 className="font-bold text-slate-700 text-lg">Data & Privacy</h3>

        {/* Storage consent */}
        <GdprCheck
          checked={gdprStorageConsent}
          onChange={setGdprStorageConsent}
          label="I consent to my personal data being stored on your system for the purpose of managing my repair."
          required
        />

        {!gdprStorageConsent && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-sm text-amber-800">
            <strong>Note:</strong> Without data storage consent, your booking details cannot be retained after this session. You will be given the option to print a copy and your data will be deleted.
          </div>
        )}

        <div className="pt-2 border-t border-slate-100">
          <p className="text-sm font-semibold text-slate-600 mb-3">We would also like to contact you by: (optional)</p>
          <div className="grid grid-cols-2 gap-2">
            <GdprCheck checked={gdprPhone} onChange={setGdprPhone} label="Telephone" />
            <GdprCheck checked={gdprEmail} onChange={setGdprEmail} label="Email" />
            <GdprCheck checked={gdprSMS} onChange={setGdprSMS} label="SMS / Text" />
            <GdprCheck checked={gdprNewsletter} onChange={setGdprNewsletter} label="Newsletter" />
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100">
          <GdprCheck checked={installEssentials} onChange={setInstallEssentials}
            label="Install free remote support on my device. It adds a small icon by the clock so I can ask for help; staff can only see or control my screen when I click Accept. I can remove it at any time." />
        </div>
      </div>

      {/* T&Cs */}
      <div className="border-2 border-slate-200 rounded-2xl overflow-hidden mb-5">
        <button type="button" onClick={() => setShowTC(v => !v)}
          className="w-full flex items-center justify-between px-5 py-4 bg-slate-50 font-semibold text-slate-700 text-lg">
          <span>Terms &amp; Conditions</span>
          {showTC ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
        </button>
        {showTC && (
          <div className="p-5 max-h-64 overflow-y-auto">
            <pre className="text-sm text-slate-600 whitespace-pre-wrap font-sans leading-relaxed">{tcText || 'No terms have been configured. Please ask staff for details.'}</pre>
          </div>
        )}
      </div>

      <label className="flex items-start gap-4 cursor-pointer mb-6">
        <div onClick={() => setTcAccepted(v => !v)}
          className={`mt-0.5 h-7 w-7 flex-shrink-0 rounded-lg border-2 flex items-center justify-center transition-all cursor-pointer ${tcAccepted ? 'bg-blue-600 border-blue-600' : 'border-slate-300 bg-white'}`}>
          {tcAccepted && <span className="text-white text-lg font-bold">✓</span>}
        </div>
        <span className="text-base text-slate-700 leading-relaxed">
          I have read and agree to the <button type="button" onClick={() => setShowTC(true)} className="text-blue-600 underline font-medium">Terms &amp; Conditions</button>.
        </span>
      </label>

      {/* Signature section — shown after T&Cs accepted */}
      {tcAccepted && (
        <div className="border-2 border-blue-200 rounded-2xl p-5 mb-5 bg-blue-50">
          <h3 className="font-bold text-slate-700 text-lg mb-1">Customer Signature</h3>
          <p className="text-slate-500 text-sm mb-4">Please sign below to confirm you have read and agreed to the Terms &amp; Conditions.</p>
          <SignaturePad
            signed={!!signatureData}
            onSign={setSignatureData}
            onClear={() => setSignatureData(null)}
          />
          {signatureData && (
            <p className="mt-2 text-green-600 text-sm font-semibold">✓ Signature captured</p>
          )}
        </div>
      )}

      <div className="flex gap-3 mt-2">
        <Button variant="outline" onClick={onBack} className="h-14 px-6 text-sm sm:text-lg rounded-2xl">← Back</Button>
        <Button onClick={handleSubmit} disabled={!tcAccepted || !signatureData}
          className="flex-1 h-14 text-base sm:text-xl rounded-2xl font-bold bg-green-600 hover:bg-green-700 disabled:opacity-50">
          Submit Booking ✓
        </Button>
      </div>
    </div>
  );
}

function GdprCheck({ checked, onChange, label, required }) {
  return (
    <label className="flex items-start gap-3 cursor-pointer">
      <div onClick={() => onChange(!checked)}
        className={`mt-0.5 h-6 w-6 flex-shrink-0 rounded-md border-2 flex items-center justify-center transition-all cursor-pointer ${checked ? 'bg-blue-600 border-blue-600' : 'border-slate-300 bg-white'}`}>
        {checked && <span className="text-white text-sm font-bold">✓</span>}
      </div>
      <span className="text-sm text-slate-700 leading-snug">
        {label}
        {required && <span className="text-red-500 ml-1">*</span>}
      </span>
    </label>
  );
}
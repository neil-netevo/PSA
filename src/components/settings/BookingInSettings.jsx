import { useState, useEffect } from 'react';
import { Plus, Trash2, Save, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { base44 } from '@/api/base44Client';
import { useToast } from '@/components/ui/use-toast';

const DEFAULT_DAMAGE = ['Screen Cracked', 'Battery Dead', 'No Power', 'Overheating', 'Liquid Damage',
  'Physical Damage', 'Virus/Malware', "Won't Boot", 'Data Loss', 'Keyboard Fault',
  'Charging Issue', 'Speaker Fault', 'Camera Fault', 'Touchpad Fault', 'Slow Performance'];

const DEFAULT_ACCESSORIES = ['Charger', 'Mouse', 'Laptop Bag', 'Plastic Bag', 'Case / Cover', 'Keyboard', 'Power Cable', 'USB Dongle'];

const DEFAULT_TC = `TERMS & CONDITIONS OF REPAIR

1. ACCEPTANCE: By submitting this booking, you agree to these terms and conditions.

2. ESTIMATES: All estimates are non-binding. If the repair cost exceeds the estimate, you will be contacted before work proceeds.

3. DATA: We take no responsibility for loss of data. Please ensure you have backed up your data before leaving your device with us.

4. COLLECTION: Devices left uncollected for 60 days may be subject to a storage charge or disposal.

5. LIABILITY: Our liability is limited to the repair cost paid. We are not liable for any consequential or indirect loss.

6. PAYMENT: Payment is due on collection. We accept cash and card payments.

7. WARRANTY: All repairs carry a 30-day warranty against the same fault returning.

8. PERSONAL DATA: Your personal data will be processed in accordance with our Privacy Policy.`;

export default function BookingInSettings() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [transcriptionEnabled, setTranscriptionEnabled] = useState(true);
  const [urgentCharge, setUrgentCharge] = useState(30);
  const [damageTypes, setDamageTypes] = useState([]);
  const [newDamage, setNewDamage] = useState('');
  const [accessoriesList, setAccessoriesList] = useState([]);
  const [newAccessory, setNewAccessory] = useState('');
  const [tcText, setTcText] = useState(DEFAULT_TC);
  const [receiptCodeType, setReceiptCodeType] = useState('qr');
  const [existingSettings, setExistingSettings] = useState([]);

  useEffect(() => {
    base44.entities.AppSetting.filter({ category: 'booking_in' })
      .then(settings => {
        setExistingSettings(settings);
        const getVal = (key, def) => {
          const s = settings.find(s => s.key === key);
          if (!s) return def;
          try { return JSON.parse(s.value); } catch { return s.value; }
        };
        setTranscriptionEnabled(getVal('transcription_enabled', true));
        setUrgentCharge(getVal('urgent_extra_charge', 30));
        setDamageTypes(getVal('damage_types', DEFAULT_DAMAGE));
        setAccessoriesList(getVal('accessories_list', DEFAULT_ACCESSORIES));
        setTcText(getVal('tc_text', DEFAULT_TC));
        setReceiptCodeType(getVal('receipt_code_type', 'qr'));
        setLoading(false);
      })
      .catch(() => {
        setDamageTypes(DEFAULT_DAMAGE);
        setAccessoriesList(DEFAULT_ACCESSORIES);
        setLoading(false);
      });
  }, []);

  const saveSetting = async (key, value) => {
    const existing = existingSettings.find(s => s.key === key);
    const strValue = typeof value === 'string' ? value : JSON.stringify(value);
    if (existing?.id) {
      await base44.entities.AppSetting.update(existing.id, { value: strValue });
    } else {
      const created = await base44.entities.AppSetting.create({ key, value: strValue, category: 'booking_in' });
      setExistingSettings(prev => [...prev, created]);
    }
  };

  const handleSaveAll = async () => {
    setSaving(true);
    await Promise.all([
      saveSetting('transcription_enabled', transcriptionEnabled),
      saveSetting('urgent_extra_charge', urgentCharge),
      saveSetting('damage_types', damageTypes),
      saveSetting('accessories_list', accessoriesList),
      saveSetting('tc_text', tcText),
      saveSetting('receipt_code_type', receiptCodeType),
    ]);
    setSaving(false);
    toast({ title: 'Booking-In settings saved' });
  };

  if (loading) return <div className="flex items-center justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-lg font-semibold text-foreground mb-1">Booking-In Settings</h2>
        <p className="text-sm text-muted-foreground">Configure the customer booking-in process.</p>
      </div>

      {/* General */}
      <div className="bg-card border border-border rounded-xl p-5 space-y-4">
        <h3 className="font-semibold text-foreground">General</h3>
        <div className="flex items-center justify-between">
          <div>
            <p className="font-medium text-foreground">Voice Transcription</p>
            <p className="text-sm text-muted-foreground">Allow customers to dictate descriptions using their microphone</p>
          </div>
          <button onClick={() => setTranscriptionEnabled(v => !v)}
            className={`relative w-12 h-6 rounded-full transition-colors ${transcriptionEnabled ? 'bg-blue-500' : 'bg-slate-300'}`}>
            <span className={`absolute top-0.5 h-5 w-5 bg-white rounded-full shadow transition-transform ${transcriptionEnabled ? 'translate-x-6' : 'translate-x-0.5'}`} />
          </button>
        </div>
        <div>
          <label className="text-sm font-medium text-foreground mb-1 block">Urgent Priority Extra Charge (£)</label>
          <Input type="number" min="0" value={urgentCharge} onChange={e => setUrgentCharge(Number(e.target.value))} className="w-32 h-9" />
          <p className="text-xs text-muted-foreground mt-1">Set to 0 to disable the extra charge</p>
        </div>
      </div>

      {/* Damage Types */}
      <div className="bg-card border border-border rounded-xl p-5">
        <h3 className="font-semibold text-foreground mb-4">Damage Types</h3>
        <div className="flex flex-wrap gap-2 mb-3">
          {damageTypes.map((d, i) => (
            <span key={i} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
              {d}
              <button onClick={() => setDamageTypes(prev => prev.filter((_, j) => j !== i))} className="text-red-400 hover:text-red-600">
                <Trash2 className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
        <div className="flex gap-2">
          <Input value={newDamage} onChange={e => setNewDamage(e.target.value)} onKeyDown={e => e.key === 'Enter' && newDamage.trim() && (setDamageTypes(prev => [...prev, newDamage.trim()]), setNewDamage(''))} placeholder="Add damage type..." className="h-9" />
          <Button size="sm" variant="outline" onClick={() => { if (newDamage.trim()) { setDamageTypes(prev => [...prev, newDamage.trim()]); setNewDamage(''); } }}><Plus className="h-4 w-4" /></Button>
        </div>
      </div>

      {/* Accessories */}
      <div className="bg-card border border-border rounded-xl p-5">
        <h3 className="font-semibold text-foreground mb-4">Accessories List</h3>
        <div className="flex flex-wrap gap-2 mb-3">
          {accessoriesList.map((a, i) => (
            <span key={i} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 text-sm">
              {a}
              <button onClick={() => setAccessoriesList(prev => prev.filter((_, j) => j !== i))} className="text-slate-400 hover:text-slate-600">
                <Trash2 className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
        <div className="flex gap-2">
          <Input value={newAccessory} onChange={e => setNewAccessory(e.target.value)} onKeyDown={e => e.key === 'Enter' && newAccessory.trim() && (setAccessoriesList(prev => [...prev, newAccessory.trim()]), setNewAccessory(''))} placeholder="Add accessory..." className="h-9" />
          <Button size="sm" variant="outline" onClick={() => { if (newAccessory.trim()) { setAccessoriesList(prev => [...prev, newAccessory.trim()]); setNewAccessory(''); } }}><Plus className="h-4 w-4" /></Button>
        </div>
      </div>

      {/* Receipt Code Type */}
      <div className="bg-card border border-border rounded-xl p-5 space-y-3">
        <h3 className="font-semibold text-foreground">Receipt Code Type</h3>
        <p className="text-sm text-muted-foreground">Choose whether the booking receipt shows a QR code or barcode. Scanning takes the customer to their ticket status.</p>
        <div className="flex gap-3">
          {[['qr', 'QR Code'], ['barcode', 'Barcode']].map(([val, label]) => (
            <button key={val} type="button" onClick={() => setReceiptCodeType(val)}
              className={`px-5 py-2.5 rounded-xl border-2 font-medium text-sm transition-all ${receiptCodeType === val ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-border text-muted-foreground'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* T&Cs */}
      <div className="bg-card border border-border rounded-xl p-5">
        <h3 className="font-semibold text-foreground mb-2">Terms &amp; Conditions Text</h3>
        <p className="text-sm text-muted-foreground mb-3">This text is shown to customers during the booking-in process.</p>
        <textarea value={tcText} onChange={e => setTcText(e.target.value)} rows={12}
          className="w-full border border-input rounded-xl p-3 text-sm bg-background resize-y font-mono" />
      </div>

      <Button onClick={handleSaveAll} disabled={saving} className="gap-2">
        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        Save All Settings
      </Button>
    </div>
  );
}
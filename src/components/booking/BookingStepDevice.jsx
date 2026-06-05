import { useState, useEffect } from 'react';
import { Search, Upload, X, Camera } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { base44 } from '@/api/base44Client';

const CONDITIONS = ['Excellent', 'Good', 'Fair', 'Damaged', 'Faulty'];

export default function BookingStepDevice({ data, settings, onComplete, onBack }) {
  const [assetSearch, setAssetSearch] = useState('');
  const [assetResults, setAssetResults] = useState([]);
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [deviceName, setDeviceName] = useState(data.asset_name || '');
  const [deviceType, setDeviceType] = useState(data.asset_type || '');
  const [make, setMake] = useState(data.asset_make || '');
  const [model, setModel] = useState(data.asset_model || '');
  const [serial, setSerial] = useState(data.asset_serial || '');
  const [condition, setCondition] = useState(data.asset_condition || '');
  const [damageItems, setDamageItems] = useState(data.damage_items || []);
  const [damageNotes, setDamageNotes] = useState(data.damage_notes || '');
  const [photos, setPhotos] = useState(data.damage_photos || []);
  const [uploading, setUploading] = useState(false);

  const damageTypes = settings?.damage_types || [];

  useEffect(() => {
    if (assetSearch.length < 2) { setAssetResults([]); return; }
    const timer = setTimeout(async () => {
      try {
        const assets = await base44.entities.Asset.list('-created_date', 200);
        const q = assetSearch.toLowerCase();
        setAssetResults(assets.filter(a =>
          (a.name || '').toLowerCase().includes(q) ||
          (a.serial_number || '').toLowerCase().includes(q) ||
          (a.model || '').toLowerCase().includes(q)
        ).slice(0, 6));
      } catch (_e) { setAssetResults([]); }
    }, 300);
    return () => clearTimeout(timer);
  }, [assetSearch]);

  const selectExistingAsset = (asset) => {
    setSelectedAsset(asset);
    setDeviceName(asset.name);
    setDeviceType(asset.asset_type || '');
    setMake(asset.manufacturer || '');
    setModel(asset.model || '');
    setSerial(asset.serial_number || '');
    setAssetSearch('');
    setAssetResults([]);
  };

  const toggleDamage = (item) => {
    setDamageItems(prev => prev.includes(item) ? prev.filter(d => d !== item) : [...prev, item]);
  };

  const handlePhotoUpload = async (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    setUploading(true);
    for (const file of files) {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      setPhotos(prev => [...prev, file_url]);
    }
    setUploading(false);
  };

  const handleSubmit = () => {
    if (!deviceName.trim() || !condition) return;
    onComplete({
      asset_id: selectedAsset?.id || null,
      asset_name: deviceName,
      asset_type: deviceType,
      asset_make: make,
      asset_model: model,
      asset_serial: serial,
      asset_condition: condition,
      damage_items: damageItems,
      damage_notes: damageNotes,
      damage_photos: photos,
    });
  };

  return (
    <div>
      <h2 className="text-2xl sm:text-3xl font-bold text-slate-800 mb-2">About Your Device</h2>
      <p className="text-slate-500 mb-6 text-lg">Search for your device or enter its details.</p>

      {/* Asset search */}
      <div className="mb-5">
        <label className="text-sm font-semibold text-slate-600 mb-2 block">Search Existing Devices</label>
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
          <input
            value={assetSearch}
            onChange={e => setAssetSearch(e.target.value)}
            placeholder="Type device name or serial number..."
            className="w-full border-2 border-slate-200 rounded-2xl pl-12 pr-4 py-4 text-lg bg-slate-50 focus:outline-none focus:border-blue-400"
          />
        </div>
        {assetResults.length > 0 && (
          <div className="mt-2 border-2 border-slate-200 rounded-2xl overflow-hidden shadow-lg">
            {assetResults.map(a => (
              <button key={a.id} onClick={() => selectExistingAsset(a)}
                className="w-full text-left px-4 py-3 hover:bg-blue-50 border-b border-slate-100 last:border-0">
                <div className="font-semibold text-slate-800">{a.name}</div>
                <div className="text-sm text-slate-500">{[a.manufacturer, a.model].filter(Boolean).join(' ')} {a.serial_number ? `· S/N: ${a.serial_number}` : ''}</div>
              </button>
            ))}
          </div>
        )}
        {selectedAsset && (
          <div className="mt-2 flex items-center gap-2 bg-green-50 border border-green-200 rounded-xl px-4 py-2">
            <span className="text-green-700 font-medium text-sm">✓ {selectedAsset.name} selected</span>
            <button onClick={() => { setSelectedAsset(null); setDeviceName(''); }} className="ml-auto text-slate-400 hover:text-slate-600"><X className="h-4 w-4" /></button>
          </div>
        )}
      </div>

      <div className="border-t border-slate-100 pt-5 space-y-4">
        <p className="text-sm font-semibold text-slate-600">Or enter device details manually:</p>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="text-sm font-medium text-slate-600 mb-1 block">Device Name *</label>
            <Input value={deviceName} onChange={e => setDeviceName(e.target.value)} placeholder="e.g. Dell Laptop, iPhone 14, HP Printer" className="h-14 text-lg rounded-xl border-2" />
          </div>
          <div>
            <label className="text-sm font-medium text-slate-600 mb-1 block">Make / Brand</label>
            <Input value={make} onChange={e => setMake(e.target.value)} placeholder="Dell, Apple, HP..." className="h-12 rounded-xl border-2" />
          </div>
          <div>
            <label className="text-sm font-medium text-slate-600 mb-1 block">Model</label>
            <Input value={model} onChange={e => setModel(e.target.value)} placeholder="XPS 15, MacBook Pro..." className="h-12 rounded-xl border-2" />
          </div>
          <div className="col-span-2">
            <label className="text-sm font-medium text-slate-600 mb-1 block">Serial Number (if known)</label>
            <Input value={serial} onChange={e => setSerial(e.target.value)} placeholder="Optional" className="h-12 rounded-xl border-2 font-mono" />
          </div>
        </div>
      </div>

      {/* Condition */}
      <div className="mt-5">
        <label className="text-sm font-semibold text-slate-600 mb-3 block">Device Condition *</label>
        <div className="grid grid-cols-5 gap-2">
          {CONDITIONS.map(c => (
            <button key={c} type="button" onClick={() => setCondition(c)}
              className={`py-3 px-2 rounded-2xl border-2 text-center text-sm font-semibold transition-all ${condition === c ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}>
              {c}
            </button>
          ))}
        </div>
      </div>

      {/* Damage checkboxes */}
      {damageTypes.length > 0 && (
        <div className="mt-5">
          <label className="text-sm font-semibold text-slate-600 mb-3 block">Damage / Issues (select all that apply)</label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {damageTypes.map(d => (
              <button key={d} type="button" onClick={() => toggleDamage(d)}
                className={`py-3 px-4 rounded-2xl border-2 text-sm font-medium text-left transition-all ${damageItems.includes(d) ? 'border-red-400 bg-red-50 text-red-700' : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}>
                {damageItems.includes(d) ? '✓ ' : ''}{d}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Damage notes */}
      <div className="mt-4">
        <label className="text-sm font-medium text-slate-600 mb-1 block">Additional Damage Notes</label>
        <textarea
          value={damageNotes}
          onChange={e => setDamageNotes(e.target.value)}
          placeholder="Any other damage or issues not listed above..."
          className="w-full border-2 border-slate-200 rounded-2xl p-4 text-base resize-none bg-slate-50 focus:outline-none focus:border-blue-400 min-h-[80px]"
          rows={3}
        />
      </div>

      {/* Photos */}
      <div className="mt-4">
        <label className="text-sm font-semibold text-slate-600 mb-2 block flex items-center gap-2"><Camera className="h-4 w-4" /> Damage Photos (optional)</label>
        <label className="cursor-pointer">
          <input type="file" multiple accept="image/*" capture="environment" onChange={handlePhotoUpload} className="hidden" />
          <div className="border-2 border-dashed border-slate-300 rounded-2xl p-6 text-center hover:border-blue-400 hover:bg-blue-50 transition-all">
            <Upload className="h-8 w-8 text-slate-400 mx-auto mb-2" />
            <p className="text-slate-500 font-medium">{uploading ? 'Uploading...' : 'Tap to add photos'}</p>
          </div>
        </label>
        {photos.length > 0 && (
          <div className="flex gap-2 mt-2 flex-wrap">
            {photos.map((url, i) => (
              <div key={i} className="relative">
                <img src={url} alt={`damage ${i + 1}`} className="h-20 w-20 object-cover rounded-xl border-2 border-slate-200" />
                <button onClick={() => setPhotos(prev => prev.filter((_, j) => j !== i))}
                  className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full h-5 w-5 text-xs flex items-center justify-center">✕</button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex gap-3 mt-6">
        <Button variant="outline" onClick={onBack} className="h-14 px-6 text-lg rounded-2xl">← Back</Button>
        <Button onClick={handleSubmit} disabled={!deviceName.trim() || !condition}
          className="flex-1 h-14 text-xl rounded-2xl font-bold bg-blue-600 hover:bg-blue-700">
          Next: Accessories →
        </Button>
      </div>
    </div>
  );
}
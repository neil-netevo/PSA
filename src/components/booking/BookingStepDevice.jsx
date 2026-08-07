import { useState, useEffect, useRef } from 'react';
import { Search, X, ChevronDown, Eye, EyeOff, Camera, Loader2, Sparkles, Monitor, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { base44 } from '@/api/base44Client';

export default function BookingStepDevice({ data, settings, onComplete, onBack }) {
  const [manufacturers, setManufacturers] = useState([]);
  const [assetSearch, setAssetSearch] = useState('');
  const [assetResults, setAssetResults] = useState([]);
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [deviceName, setDeviceName] = useState(data.asset_name || '');
  const [deviceType, setDeviceType] = useState(data.asset_type || '');
  const [make, setMake] = useState(data.asset_make || '');
  const [model, setModel] = useState(data.asset_model || '');
  const [serial, setSerial] = useState(data.asset_serial || '');
  const [devicePassword, setDevicePassword] = useState(data.device_password || '');
  const [showPassword, setShowPassword] = useState(false);
  const [showMakeDropdown, setShowMakeDropdown] = useState(false);
  const [labelPhoto, setLabelPhoto] = useState(null);
  const [scanningLabel, setScanningLabel] = useState(false);
  const [clientAssets, setClientAssets] = useState([]);
  const [loadingClientAssets, setLoadingClientAssets] = useState(false);
  const makeRef = useRef(null);
  const assetTimer = useRef(null);

  useEffect(() => {
    base44.entities.DeviceManufacturer.list()
      .then(list => setManufacturers(list.map(m => m.name).sort()))
      .catch(() => {});
  }, []);

  // Fetch assets for known client automatically
  useEffect(() => {
    if (!data.client_id) { setClientAssets([]); return; }
    setLoadingClientAssets(true);
    base44.entities.Asset.filter({ client_id: data.client_id })
      .then(assets => setClientAssets(assets))
      .catch(() => setClientAssets([]))
      .finally(() => setLoadingClientAssets(false));
  }, [data.client_id]);

  useEffect(() => {
    const handler = (e) => { if (makeRef.current && !makeRef.current.contains(e.target)) setShowMakeDropdown(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleAssetSearch = (val) => {
    setAssetSearch(val);
    clearTimeout(assetTimer.current);
    if (val.length < 2) { setAssetResults([]); return; }
    assetTimer.current = setTimeout(async () => {
      const assets = await base44.entities.Asset.list('-created_date', 200);
      const q = val.toLowerCase();
      setAssetResults(assets.filter(a =>
        (a.name || '').toLowerCase().includes(q) ||
        (a.serial_number || '').toLowerCase().includes(q) ||
        (a.model || '').toLowerCase().includes(q)
      ).slice(0, 6));
    }, 300);
  };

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

  const handleSubmit = () => {
    if (!deviceName.trim()) return;
    onComplete({
      asset_id: selectedAsset?.id || null,
      asset_name: deviceName,
      asset_type: deviceType,
      asset_make: make,
      asset_model: model,
      asset_serial: serial,
      device_password: devicePassword,
    });
  };

  const handleLabelPhoto = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setScanningLabel(true);
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    setLabelPhoto(file_url);
    const result = await base44.integrations.Core.InvokeLLM({
      prompt: 'This is a photo of a device label or sticker. Extract the make/brand, model name, and serial number. Return only those three fields. If a field is not visible, return null.',
      file_urls: [file_url],
      response_json_schema: {
        type: 'object',
        properties: {
          make: { type: 'string' },
          model: { type: 'string' },
          serial: { type: 'string' },
        }
      }
    });
    if (result.make) setMake(result.make);
    if (result.model) setModel(result.model);
    if (result.serial) setSerial(result.serial);
    if (result.make || result.model) {
      const combined = [result.make, result.model].filter(Boolean).join(' ');
      if (!deviceName) setDeviceName(combined);
    }
    setScanningLabel(false);
  };

  const filteredMakes = manufacturers.filter(m =>
    !make || m.toLowerCase().includes(make.toLowerCase())
  );

  return (
    <div>
      <h2 className="text-2xl sm:text-3xl font-bold text-slate-800 mb-2">About Your Device</h2>
      <p className="text-slate-500 mb-6 text-lg">Search for your device or enter its details.</p>

      {/* Known client's assets — quick pick */}
      {data.client_id && (loadingClientAssets || clientAssets.length > 0) && (
        <div className="mb-5 bg-blue-50 border-2 border-blue-200 rounded-2xl p-4">
          <div className="flex items-center gap-2 mb-3">
            <Monitor className="h-5 w-5 text-blue-600" />
            <p className="text-sm font-bold text-blue-800">Your Registered Devices</p>
            {loadingClientAssets && <Loader2 className="h-4 w-4 animate-spin text-blue-500 ml-auto" />}
          </div>
          {!loadingClientAssets && clientAssets.length > 0 && (
            <div className="space-y-2">
              {clientAssets.map(a => (
                <button key={a.id} type="button" onClick={() => selectExistingAsset(a)}
                  className={`w-full text-left flex items-center gap-3 px-4 py-3 rounded-xl border-2 transition-colors ${
                    selectedAsset?.id === a.id
                      ? 'border-green-400 bg-green-50'
                      : 'border-slate-200 bg-white hover:border-blue-400 hover:bg-blue-50'
                  }`}>
                  <Monitor className="h-5 w-5 text-slate-400 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-slate-800 truncate">{a.name}</div>
                    <div className="text-sm text-slate-500 truncate">
                      {[a.manufacturer, a.model].filter(Boolean).join(' ')}
                      {a.serial_number ? ` · S/N: ${a.serial_number}` : ''}
                    </div>
                  </div>
                  {selectedAsset?.id === a.id && <CheckCircle2 className="h-5 w-5 text-green-600 flex-shrink-0" />}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Asset search */}
      <div className="mb-5">
        <label className="text-sm font-semibold text-slate-600 mb-2 block">Search Existing Devices</label>
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
          <input value={assetSearch} onChange={e => handleAssetSearch(e.target.value)}
            placeholder="Type device name or serial number..."
            className="w-full border-2 border-slate-200 rounded-2xl pl-12 pr-4 py-4 text-lg bg-slate-50 focus:outline-none focus:border-blue-400 text-black" />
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

        {/* Label photo scan */}
        <div className="col-span-2">
          <label className="text-sm font-semibold text-slate-600 mb-2 block flex items-center gap-2">
            <Camera className="h-4 w-4 text-blue-500" /> Scan Device Label (AI auto-fill)
          </label>
          <label className="cursor-pointer block">
            <input type="file" accept="image/*" capture="environment" onChange={handleLabelPhoto} className="hidden" disabled={scanningLabel} />
            <div className={`border-2 border-dashed rounded-2xl p-4 text-center transition-all ${scanningLabel ? 'border-blue-300 bg-blue-50' : 'border-slate-300 hover:border-blue-400 hover:bg-blue-50'}`}>
              {scanningLabel ? (
                <div className="flex items-center justify-center gap-2 text-blue-600 font-medium">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  AI is reading the label...
                </div>
              ) : labelPhoto ? (
                <div className="flex items-center gap-3">
                  <img src={labelPhoto} alt="label" className="h-14 w-20 object-cover rounded-lg border border-slate-200" />
                  <div className="text-left">
                    <p className="text-sm font-semibold text-green-700 flex items-center gap-1"><Sparkles className="h-4 w-4" /> Details filled from label</p>
                    <p className="text-xs text-slate-500">Tap to scan a different label</p>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-1 py-1">
                  <Camera className="h-7 w-7 text-slate-400" />
                  <p className="text-slate-500 font-medium text-sm">Tap to photograph the device label</p>
                  <p className="text-xs text-slate-400">AI will extract make, model & serial number</p>
                </div>
              )}
            </div>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="text-sm font-medium text-slate-600 mb-1 block">Device Name *</label>
            <Input value={deviceName} onChange={e => setDeviceName(e.target.value)}
              placeholder="e.g. Dell Laptop, iPhone 14, HP Printer" className="h-14 text-lg rounded-xl border-2 text-black bg-white" />
          </div>

          <div className="col-span-2">
            <label className="text-sm font-medium text-slate-600 mb-1 block">Device Type</label>
            <select value={deviceType} onChange={e => setDeviceType(e.target.value)}
              className="w-full h-12 rounded-xl border-2 border-slate-200 px-4 text-base bg-slate-50 focus:outline-none focus:border-blue-400 text-black">
              <option value="">Select type...</option>
              {["Desktop", "Laptop", "Server", "Network Device", "Printer", "Mobile", "Tablet", "Monitor", "Phone System", "Other"].map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>

          <div ref={makeRef} className="relative">
            <label className="text-sm font-medium text-slate-600 mb-1 block">Make / Brand</label>
            <div className="relative">
              <input
                value={make}
                onChange={e => { setMake(e.target.value); setShowMakeDropdown(true); }}
                onFocus={() => setShowMakeDropdown(true)}
                placeholder="Select or type..."
                className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-base bg-slate-50 focus:outline-none focus:border-blue-400 pr-10 text-black"
              />
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
            </div>
            {showMakeDropdown && filteredMakes.length > 0 && (
              <div className="absolute z-20 top-full left-0 right-0 mt-1 bg-white border-2 border-slate-200 rounded-xl shadow-xl max-h-52 overflow-y-auto">
                {filteredMakes.map(m => (
                  <button key={m} type="button"
                    onClick={() => { setMake(m); setShowMakeDropdown(false); }}
                    className="w-full text-left px-4 py-3 hover:bg-blue-50 border-b border-slate-100 last:border-0 text-base font-medium text-slate-700">
                    {m}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="text-sm font-medium text-slate-600 mb-1 block">Model</label>
            <Input value={model} onChange={e => setModel(e.target.value)}
              placeholder="XPS 15, MacBook Pro..." className="h-12 rounded-xl border-2 text-black bg-white" />
          </div>

          <div className="col-span-2">
            <label className="text-sm font-medium text-slate-600 mb-1 block">Serial Number (if known)</label>
            <Input value={serial} onChange={e => setSerial(e.target.value)}
              placeholder="Optional" className="h-12 rounded-xl border-2 font-mono text-black bg-white" />
          </div>

          <div className="col-span-2">
            <label className="text-sm font-medium text-slate-600 mb-1 block flex items-center gap-2">
              🔐 Device Password / PIN <span className="text-xs text-slate-400 font-normal">(stored securely in vault)</span>
            </label>
            <div className="relative">
              <Input
                type={showPassword ? 'text' : 'password'}
                value={devicePassword}
                onChange={e => setDevicePassword(e.target.value)}
                placeholder="Optional — leave blank if not applicable"
                className="h-12 rounded-xl border-2 font-mono pr-12 text-black bg-white"
              />
              <button type="button" onClick={() => setShowPassword(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex gap-3 mt-6">
        <Button variant="outline" onClick={onBack} className="h-14 px-6 text-lg rounded-2xl">← Back</Button>
        <Button onClick={handleSubmit} disabled={!deviceName.trim()}
          className="flex-1 h-14 text-xl rounded-2xl font-bold bg-blue-600 hover:bg-blue-700">
          Items Left →
        </Button>
      </div>
    </div>
  );
}
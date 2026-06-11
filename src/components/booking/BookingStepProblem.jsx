import { useState } from 'react';
import { Mic, Upload, Camera, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import AudioRecorder from './AudioRecorder';
import { base44 } from '@/api/base44Client';
import PhotoLightbox from '@/components/shared/PhotoLightbox';

const CONDITIONS = ['Excellent', 'Good', 'Fair', 'Damaged', 'Faulty'];

export default function BookingStepProblem({ data, settings, onComplete }) {
  const [description, setDescription] = useState(data.problem_description || '');
  const [condition, setCondition] = useState(data.asset_condition || '');
  const [damageItems, setDamageItems] = useState(data.damage_items || []);
  const [damageNotes, setDamageNotes] = useState(data.damage_notes || '');
  const [photos, setPhotos] = useState(data.damage_photos || []);
  const [uploading, setUploading] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(null);
  const transcribeEnabled = settings?.transcription_enabled !== false;
  const damageTypes = settings?.damage_types || [];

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
    if (!description.trim() || !condition) return;
    onComplete({ problem_description: description, asset_condition: condition, damage_items: damageItems, damage_notes: damageNotes, damage_photos: photos });
  };

  return (
    <div>
      <h2 className="text-2xl sm:text-3xl font-bold text-slate-800 mb-2">What's the problem?</h2>
      <p className="text-slate-500 mb-6 text-lg">Describe the issue and condition of your device.</p>

      <textarea
        value={description}
        onChange={e => setDescription(e.target.value)}
        placeholder="e.g. My laptop won't turn on, the screen is cracked, it's running very slow..."
        className="w-full border-2 border-slate-200 rounded-2xl p-5 text-lg resize-none focus:outline-none focus:border-blue-400 min-h-[140px] bg-slate-50 text-black"
        rows={5}
      />

      {transcribeEnabled && (
        <div className="mt-4 p-4 bg-blue-50 rounded-2xl border border-blue-100">
          <p className="text-sm text-blue-600 font-medium mb-3 flex items-center gap-2">
            <Mic className="h-4 w-4" /> Prefer to speak? Use your voice instead:
          </p>
          <AudioRecorder
            label="Tap to Record"
            onTranscription={(text) => setDescription(prev => prev ? `${prev}\n${text}` : text)}
          />
        </div>
      )}

      {/* Condition */}
      <div className="mt-6">
        <label className="text-sm font-semibold text-slate-600 mb-3 block">Device Condition *</label>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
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
        <textarea value={damageNotes} onChange={e => setDamageNotes(e.target.value)}
          placeholder="Any other damage or issues not listed above..."
          className="w-full border-2 border-slate-200 rounded-2xl p-4 text-base resize-none bg-slate-50 focus:outline-none focus:border-blue-400 min-h-[80px] text-black"
          rows={3} />
      </div>

      {/* Photos */}
      <div className="mt-4">
        <label className="text-sm font-semibold text-slate-600 mb-2 block flex items-center gap-2"><Camera className="h-4 w-4" /> Damage Photos (optional)</label>
        <label className="cursor-pointer">
          <input type="file" multiple accept="image/*" capture="environment" onChange={handlePhotoUpload} className="hidden" />
          <div className="border-2 border-dashed border-slate-300 rounded-2xl p-5 text-center hover:border-blue-400 hover:bg-blue-50 transition-all">
            <Upload className="h-7 w-7 text-slate-400 mx-auto mb-1" />
            <p className="text-slate-500 font-medium text-sm">{uploading ? 'Uploading...' : 'Tap to add photos'}</p>
          </div>
        </label>
        {photos.length > 0 && (
          <div className="flex gap-2 mt-2 flex-wrap">
            {photos.map((url, i) => (
              <div key={i} className="relative">
                <img src={url} alt={`damage ${i + 1}`} onClick={() => setLightboxIndex(i)}
                  className="h-20 w-20 object-cover rounded-xl border-2 border-slate-200 cursor-zoom-in" />
                <button onClick={() => setPhotos(prev => prev.filter((_, j) => j !== i))}
                  className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full h-5 w-5 text-xs flex items-center justify-center">✕</button>
              </div>
            ))}
          </div>
        )}
        {lightboxIndex !== null && (
          <PhotoLightbox photos={photos} initialIndex={lightboxIndex} onClose={() => setLightboxIndex(null)} />
        )}
      </div>

      <Button
        onClick={handleSubmit}
        disabled={!description.trim() || !condition}
        className="w-full mt-6 h-16 text-xl rounded-2xl font-bold bg-blue-600 hover:bg-blue-700"
      >
        Your Details →
      </Button>
    </div>
  );
}
import { useState } from 'react';
import { Mic } from 'lucide-react';
import { Button } from '@/components/ui/button';
import AudioRecorder from './AudioRecorder';

export default function BookingStepProblem({ data, settings, onComplete }) {
  const [description, setDescription] = useState(data.problem_description || '');
  const transcribeEnabled = settings?.transcription_enabled !== false;

  const handleSubmit = () => {
    if (!description.trim()) return;
    onComplete({ problem_description: description });
  };

  return (
    <div>
      <h2 className="text-2xl sm:text-3xl font-bold text-slate-800 mb-2">What's the problem?</h2>
      <p className="text-slate-500 mb-6 text-lg">Describe the issue with your device in as much detail as possible.</p>

      <textarea
        value={description}
        onChange={e => setDescription(e.target.value)}
        placeholder="e.g. My laptop won't turn on, the screen is cracked, it's running very slow..."
        className="w-full border-2 border-slate-200 rounded-2xl p-5 text-lg resize-none focus:outline-none focus:border-blue-400 min-h-[160px] bg-slate-50"
        rows={6}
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

      <Button
        onClick={handleSubmit}
        disabled={!description.trim()}
        className="w-full mt-6 h-16 text-xl rounded-2xl font-bold bg-blue-600 hover:bg-blue-700"
      >
        Next: Device Details →
      </Button>
    </div>
  );
}
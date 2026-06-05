import { useState, useRef } from 'react';
import { Mic, Square, Loader2, Play, Pause, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';

export default function AudioRecorder({ onTranscription, label = "Record Audio", className = "" }) {
  const [state, setState] = useState('idle');
  const [audioUrl, setAudioUrl] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const audioRef = useRef(null);

  const startRecording = async () => {
    setError('');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
    const mediaRecorder = new MediaRecorder(stream, { mimeType });
    mediaRecorderRef.current = mediaRecorder;
    chunksRef.current = [];

    mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
    mediaRecorder.onstop = async () => {
      const blob = new Blob(chunksRef.current, { type: mimeType });
      const localUrl = URL.createObjectURL(blob);
      setAudioUrl(localUrl);
      setState('transcribing');
      const ext = mimeType.includes('webm') ? 'webm' : 'mp4';
      const file = new File([blob], `recording.${ext}`, { type: mimeType });
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      const text = await base44.integrations.Core.TranscribeAudio({ audio_url: file_url });
      onTranscription(typeof text === 'string' ? text : text?.text || '');
      setState('done');
      stream.getTracks().forEach(t => t.stop());
    };

    mediaRecorder.start();
    setState('recording');
  };

  const stopRecording = () => {
    mediaRecorderRef.current?.stop();
  };

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (playing) {
      audioRef.current.pause();
      setPlaying(false);
    } else {
      audioRef.current.play();
      setPlaying(true);
      audioRef.current.onended = () => setPlaying(false);
    }
  };

  const reset = () => {
    setAudioUrl(null);
    setState('idle');
    setPlaying(false);
  };

  return (
    <div className={`flex items-center gap-3 flex-wrap ${className}`}>
      {state === 'idle' && (
        <Button type="button" variant="outline" size="lg" onClick={startRecording} className="h-14 px-6 gap-2 text-base border-2 border-red-200 text-red-600 hover:bg-red-50">
          <Mic className="h-5 w-5" /> {label}
        </Button>
      )}
      {state === 'recording' && (
        <Button type="button" variant="destructive" size="lg" onClick={stopRecording} className="h-14 px-6 gap-2 text-base animate-pulse">
          <Square className="h-5 w-5" /> Stop Recording
        </Button>
      )}
      {state === 'transcribing' && (
        <Button type="button" disabled size="lg" className="h-14 px-6 gap-2 text-base">
          <Loader2 className="h-5 w-5 animate-spin" /> Transcribing...
        </Button>
      )}
      {state === 'done' && audioUrl && (
        <div className="flex items-center gap-2">
          <audio ref={audioRef} src={audioUrl} />
          <Button type="button" variant="outline" size="sm" onClick={togglePlay} className="h-10 gap-2">
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {playing ? 'Pause' : 'Play'}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={reset} className="h-10 gap-1 text-muted-foreground">
            <RotateCcw className="h-3.5 w-3.5" /> Re-record
          </Button>
          <span className="text-sm text-green-600 font-medium">✓ Transcribed</span>
        </div>
      )}
      {error && <p className="text-sm text-red-500">{error}</p>}
    </div>
  );
}
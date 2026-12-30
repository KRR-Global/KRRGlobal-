import React, { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Mic, MicOff, Signal, Video, X } from 'lucide-react';
import type { VideoQualityPreset } from './types';

interface PreJoinDeviceCheckProps {
  title: string;
  mode: 'LIVEKIT' | 'WEBRTC_DIRECT';
  defaultQuality: VideoQualityPreset;
  language: 'en' | 'fr';
  onConfirm: (opts: {
    audioEnabled: boolean;
    videoEnabled: boolean;
    audioDeviceId: string;
    videoDeviceId: string;
    quality: VideoQualityPreset;
  }) => void;
  onCancel: () => void;
}

export const PreJoinDeviceCheck: React.FC<PreJoinDeviceCheckProps> = ({
  title,
  mode,
  defaultQuality,
  language,
  onConfirm,
  onCancel,
}) => {
  const isFr = language === 'fr';
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [videoEnabled, setVideoEnabled] = useState(defaultQuality !== 'AUDIO_ONLY');
  const [quality, setQuality] = useState<VideoQualityPreset>(defaultQuality || 'AUTO');
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDeviceId, setAudioDeviceId] = useState('');
  const [videoDeviceId, setVideoDeviceId] = useState('');
  const [micLevel, setMicLevel] = useState(0);
  const [deviceWarning, setDeviceWarning] = useState('');

  useEffect(() => {
    let active = true;
    let audioCtx: AudioContext | null = null;
    let rafId = 0;

    async function startPreview() {
      try {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
        }
        setDeviceWarning('');
        if (!navigator.mediaDevices?.getUserMedia) {
          setDeviceWarning(
            isFr
              ? 'Aperçu caméra/micro non disponible dans ce navigateur. Vous pouvez quand même rejoindre en mode écoute.'
              : 'Camera/microphone preview is unavailable in this browser. You can still join in listen mode.'
          );
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: audioEnabled ? (audioDeviceId ? { deviceId: { exact: audioDeviceId } } : true) : false,
          video: videoEnabled
            ? {
                ...(videoDeviceId ? { deviceId: { exact: videoDeviceId } } : {}),
                width: quality === 'LOW' ? { ideal: 320 } : quality === 'HD' ? { ideal: 1280 } : { ideal: 640 },
                height: quality === 'LOW' ? { ideal: 240 } : quality === 'HD' ? { ideal: 720 } : { ideal: 480 },
              }
            : false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }

        const devs = await navigator.mediaDevices.enumerateDevices();
        if (active) {
          setAudioDevices(devs.filter((d) => d.kind === 'audioinput'));
          setVideoDevices(devs.filter((d) => d.kind === 'videoinput'));
        }

        if (audioEnabled && stream.getAudioTracks().length > 0) {
          audioCtx = new AudioContext();
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 256;
          const src = audioCtx.createMediaStreamSource(stream);
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (!active) return;
            analyser.getByteFrequencyData(data);
            const avg = data.reduce((a, b) => a + b, 0) / data.length;
            setMicLevel(Math.min(100, Math.round(avg * 1.8)));
            rafId = requestAnimationFrame(tick);
          };
          tick();
        } else {
          setMicLevel(0);
        }
      } catch (err) {
        if (!active) return;
        setDeviceWarning(
          isFr
            ? `Accès caméra/micro refusé ou indisponible (${(err as Error).message}). Vous pouvez rejoindre sans média.`
            : `Camera/microphone access denied or unavailable (${(err as Error).message}). You can still join without media.`
        );
      }
    }

    if (audioEnabled || videoEnabled) {
      void startPreview();
    } else {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      setMicLevel(0);
    }

    return () => {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      if (audioCtx) audioCtx.close().catch(() => {});
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [audioEnabled, videoEnabled, audioDeviceId, videoDeviceId, quality, isFr]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 bg-slate-50">
          <div>
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Video className="w-5 h-5 text-emerald-700" />
              {isFr ? 'Vérification avant de rejoindre' : 'Ready to Join Classroom?'}
            </h3>
            <p className="text-xs text-slate-600 mt-0.5 truncate max-w-md">{title}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
              {mode === 'LIVEKIT' ? 'LiveKit SFU' : isFr ? 'WebRTC Direct' : 'Direct WebRTC'}
            </span>
            <button
              type="button"
              onClick={onCancel}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div className="relative aspect-video w-full rounded-xl bg-slate-900 overflow-hidden flex items-center justify-center">
            {videoEnabled ? (
              <video ref={videoRef} autoPlay muted playsInline className="h-full w-full object-cover scale-x-[-1]" />
            ) : (
              <div className="text-center text-slate-300">
                <CameraOff className="w-12 h-12 mx-auto mb-2 opacity-60" />
                <p className="text-sm font-medium">{isFr ? 'Caméra désactivée (économie de données)' : 'Camera Off (Data Saver Mode)'}</p>
              </div>
            )}

            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-3 bg-slate-900/80 px-4 py-2 rounded-full">
              <button
                type="button"
                onClick={() => setAudioEnabled((v) => !v)}
                className={`p-2.5 rounded-full transition ${
                  audioEnabled ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
                }`}
                title={isFr ? 'Micro' : 'Microphone'}
              >
                {audioEnabled ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !videoEnabled;
                  setVideoEnabled(next);
                  if (!next) setQuality('AUDIO_ONLY');
                  else if (quality === 'AUDIO_ONLY') setQuality('AUTO');
                }}
                className={`p-2.5 rounded-full transition ${
                  videoEnabled ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
                }`}
                title={isFr ? 'Caméra' : 'Camera'}
              >
                {videoEnabled ? <Camera className="w-5 h-5" /> : <CameraOff className="w-5 h-5" />}
              </button>
              <div className="w-20 h-2 bg-slate-700 rounded-full overflow-hidden">
                <div className="h-full bg-emerald-400 transition-all" style={{ width: `${micLevel}%` }} />
              </div>
            </div>
          </div>

          {deviceWarning && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              {deviceWarning}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isFr ? 'Microphone' : 'Microphone'}
              </label>
              <select
                value={audioDeviceId}
                onChange={(e) => setAudioDeviceId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
              >
                <option value="">{isFr ? 'Micro par défaut' : 'Default microphone'}</option>
                {audioDevices.map((d, idx) => (
                  <option key={d.deviceId || idx} value={d.deviceId}>
                    {d.label || `Mic ${idx + 1}`}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isFr ? 'Caméra' : 'Camera'}
              </label>
              <select
                value={videoDeviceId}
                onChange={(e) => setVideoDeviceId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
              >
                <option value="">{isFr ? 'Caméra par défaut' : 'Default camera'}</option>
                {videoDevices.map((d, idx) => (
                  <option key={d.deviceId || idx} value={d.deviceId}>
                    {d.label || `Camera ${idx + 1}`}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                <Signal className="w-3.5 h-3.5" />
                {isFr ? 'Qualité / Réseau' : 'Bandwidth Mode'}
              </label>
              <select
                value={quality}
                onChange={(e) => {
                  const q = e.target.value as VideoQualityPreset;
                  setQuality(q);
                  if (q === 'AUDIO_ONLY') setVideoEnabled(false);
                }}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
              >
                <option value="AUTO">{isFr ? 'Auto (recommandé)' : 'Auto (Recommended)'}</option>
                <option value="LOW">{isFr ? 'Basse débit (3G / économique)' : 'Low Bandwidth (Data Saver)'}</option>
                <option value="AUDIO_ONLY">{isFr ? 'Audio uniquement' : 'Audio Only'}</option>
                <option value="HD">{isFr ? 'HD (Wi-Fi / Fibre)' : 'HD (Fast Wi-Fi)'}</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              {isFr ? 'Annuler' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={() =>
                onConfirm({
                  audioEnabled,
                  videoEnabled: quality === 'AUDIO_ONLY' ? false : videoEnabled,
                  audioDeviceId,
                  videoDeviceId,
                  quality,
                })
              }
              className="px-6 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-sm font-bold text-white shadow-sm"
            >
              {isFr ? 'Entrer dans la classe' : 'Enter Classroom'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

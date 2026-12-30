import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  HardDrive,
  Mic,
  MonitorUp,
  Pause,
  Play,
  Send,
  Square,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiFormData, apiJson } from '../../api';
import type { AbsentStudentRecipient, ClassroomRecording } from './types';

interface DeviceLessonRecorderModalProps {
  classroomId: number;
  classroomTitle: string;
  language: 'en' | 'fr';
  /** Optional pre-existing recording to jump straight to "Send to Absent Students". */
  existingRecording?: ClassroomRecording | null;
  /** Optional live stream already acquired inside LiveClassroomRoom (avoids re-prompting camera). */
  liveStream?: MediaStream | null;
  onClose: () => void;
  onSaved?: () => void;
}

type CaptureMode = 'camera' | 'screen' | 'audio';

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

function pickMimeType(mode: CaptureMode): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates =
    mode === 'audio'
      ? ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
      : [
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm',
          'video/mp4',
        ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function getFileExtFromMime(mime: string, fallback: 'webm' | 'mp4' | 'ogg'): string {
  const m = mime.toLowerCase();
  if (m.includes('mp4')) return 'mp4';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  if (m.includes('wav')) return 'wav';
  if (m.includes('webm')) return 'webm';
  return fallback;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const DeviceLessonRecorderModal: React.FC<DeviceLessonRecorderModalProps> = ({
  classroomId,
  classroomTitle,
  language,
  existingRecording = null,
  liveStream = null,
  onClose,
  onSaved,
}) => {
  const isFr = language === 'fr';
  const [step, setStep] = useState<'record' | 'preview' | 'send' | 'done'>(
    existingRecording ? 'send' : 'record'
  );
  const [captureMode, setCaptureMode] = useState<CaptureMode>('camera');
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recordedBytes, setRecordedBytes] = useState(0);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedMime, setRecordedMime] = useState('video/webm');
  const [recordedUrl, setRecordedUrl] = useState('');
  const [downloadedOnce, setDownloadedOnce] = useState(false);
  const [title, setTitle] = useState(
    existingRecording?.title || `${classroomTitle} — ${new Date().toISOString().slice(0, 10)}`
  );
  const [uploadedRec, setUploadedRec] = useState<ClassroomRecording | null>(existingRecording);
  const [uploading, setUploading] = useState(false);

  const [absentStudents, setAbsentStudents] = useState<AbsentStudentRecipient[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [includePartial, setIncludePartial] = useState(true);
  const [notifyParents, setNotifyParents] = useState(true);
  const [note, setNote] = useState('');
  const [loadingAbsent, setLoadingAbsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<{ sentCount: number; parentNotifiedCount: number } | null>(null);

  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ownedTracksRef = useRef<MediaStreamTrack[]>([]);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cleanupStreams = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    ownedTracksRef.current.forEach((t) => t.stop());
    ownedTracksRef.current = [];
    streamRef.current = null;
    if (previewVideoRef.current) previewVideoRef.current.srcObject = null;
  }, []);

  useEffect(() => {
    return () => {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore cleanup stop errors
        }
      }
      cleanupStreams();
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
  }, [cleanupStreams, recordedUrl]);

  const loadAbsentStudents = useCallback(async () => {
    setLoadingAbsent(true);
    setError('');
    try {
      const res = await apiJson<{ students: AbsentStudentRecipient[] }>(
        `/api/virtual-classrooms/${classroomId}/absent-students`
      );
      const list = res.students || [];
      setAbsentStudents(list);
      const defaultSelected = list
        .filter((s) => s.attendance_status === 'ABSENT' || (includePartial && s.attendance_status === 'PARTIAL'))
        .map((s) => s.user_id);
      setSelectedIds(defaultSelected);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoadingAbsent(false);
    }
  }, [classroomId, includePartial]);

  useEffect(() => {
    if (step === 'send') {
      void loadAbsentStudents();
    }
  }, [step, loadAbsentStudents]);

  const startRecording = async () => {
    setError('');
    setStatusMsg('');
    if (typeof MediaRecorder === 'undefined') {
      setError(
        isFr
          ? 'Votre navigateur ne prend pas en charge l’enregistrement direct. Utilisez le bouton « Importer un fichier ».'
          : 'Your browser does not support direct recording. Please use "Choose File from Device" instead.'
      );
      return;
    }
    try {
      cleanupStreams();
      const tracks: MediaStreamTrack[] = [];
      let composite: MediaStream;

      if (captureMode === 'camera') {
        if (liveStream && liveStream.getTracks().some((t) => t.readyState === 'live')) {
          composite = new MediaStream(liveStream.getTracks());
        } else {
          const cam = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 854 }, height: { ideal: 480 }, frameRate: { ideal: 24 } },
            audio: { echoCancellation: true, noiseSuppression: true },
          });
          tracks.push(...cam.getTracks());
          composite = cam;
        }
      } else if (captureMode === 'screen') {
        const disp = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 15 } },
          audio: true,
        });
        tracks.push(...disp.getTracks());
        const combinedTracks = [...disp.getVideoTracks()];
        if (disp.getAudioTracks().length > 0) {
          combinedTracks.push(...disp.getAudioTracks());
        }
        try {
          const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
          tracks.push(...mic.getTracks());
          combinedTracks.push(...mic.getAudioTracks());
        } catch {
          // Proceed with display audio or video-only if mic denied
        }
        composite = new MediaStream(combinedTracks);
        disp.getVideoTracks()[0]?.addEventListener('ended', () => {
          if (recorderRef.current && recorderRef.current.state !== 'inactive') {
            recorderRef.current.stop();
          }
        });
      } else {
        const aud = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
        tracks.push(...aud.getTracks());
        composite = aud;
      }

      ownedTracksRef.current = tracks;
      streamRef.current = composite;
      if (previewVideoRef.current && captureMode !== 'audio') {
        previewVideoRef.current.srcObject = composite;
      }

      const mimeType = pickMimeType(captureMode);
      const recorder = new MediaRecorder(
        composite,
        mimeType
          ? {
              mimeType,
              videoBitsPerSecond: captureMode === 'audio' ? undefined : 650_000,
              audioBitsPerSecond: 64_000,
            }
          : undefined
      );
      recorderRef.current = recorder;
      chunksRef.current = [];
      setRecordedBytes(0);
      setElapsedSec(0);
      setIsPaused(false);
      setDownloadedOnce(false);
      const finalMime = recorder.mimeType || mimeType || (captureMode === 'audio' ? 'audio/webm' : 'video/webm');
      setRecordedMime(finalMime);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
          setRecordedBytes((prev) => prev + ev.data.size);
        }
      };

      recorder.onstop = () => {
        cleanupStreams();
        setIsRecording(false);
        setIsPaused(false);
        if (!chunksRef.current.length) return;
        const blob = new Blob(chunksRef.current, { type: finalMime });
        if (recordedUrl) URL.revokeObjectURL(recordedUrl);
        const url = URL.createObjectURL(blob);
        setRecordedBlob(blob);
        setRecordedUrl(url);
        setRecordedBytes(blob.size);
        setStep('preview');
      };

      recorder.start(1000);
      setIsRecording(true);
      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      cleanupStreams();
      setError(
        `${isFr ? 'Impossible de démarrer la capture' : 'Could not start recording'}: ${(err as Error).message}`
      );
    }
  };

  const togglePause = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      setIsPaused(true);
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    } else if (rec.state === 'paused') {
      rec.resume();
      setIsPaused(false);
      timerRef.current = window.setInterval(() => setElapsedSec((prev) => prev + 1), 1000);
    }
  };

  const stopRecording = () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('video/') && !file.type.startsWith('audio/')) {
      setError(isFr ? 'Veuillez choisir un fichier vidéo ou audio.' : 'Please choose a video or audio file.');
      return;
    }
    setError('');
    if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    setRecordedBlob(file);
    setRecordedMime(file.type || 'video/webm');
    setRecordedBytes(file.size);
    setRecordedUrl(URL.createObjectURL(file));
    setTitle(file.name.replace(/\.[^.]+$/, '') || `${classroomTitle} — Lesson`);
    setDownloadedOnce(true);
    setStep('preview');
  };

  const saveToDevice = () => {
    if (!recordedBlob) return;
    const ext = getFileExtFromMime(recordedMime, 'webm');
    const safeTitle = (title.trim() || `lesson-${classroomId}`)
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .slice(0, 60);
    const filename = `${safeTitle}.${ext}`;
    const a = document.createElement('a');
    const url = recordedUrl || URL.createObjectURL(recordedBlob);
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setDownloadedOnce(true);
    setStatusMsg(
      isFr
        ? `Fichier téléchargé sur votre appareil : ${filename}`
        : `Saved to your device: ${filename}`
    );
  };

  const uploadRecording = async (goToSend: boolean) => {
    if (!recordedBlob) return;
    if (recordedBlob.size > MAX_UPLOAD_BYTES) {
      setError(
        isFr
          ? 'Ce fichier dépasse 50 Mo. Enregistrez-le sur votre appareil puis importez une version plus courte ou en mode Audio uniquement.'
          : 'This file is over the 50 MB upload limit. Save it to your device first, or record a shorter clip / use Audio Only.'
      );
      return;
    }
    setUploading(true);
    setError('');
    setStatusMsg('');
    try {
      const ext = getFileExtFromMime(recordedMime, 'webm');
      const safeTitle = (title.trim() || `lesson-${classroomId}`)
        .replace(/[^a-zA-Z0-9._-]+/g, '-')
        .slice(0, 60);
      const fd = new FormData();
      fd.append('file', recordedBlob, `${safeTitle}.${ext}`);
      fd.append('title', title.trim() || `${classroomTitle} - Recording`);
      fd.append('duration_seconds', String(Math.max(1, Math.round(elapsedSec))));
      fd.append('available_to_students', '1');

      const res = await apiFormData<{ recording: ClassroomRecording }>(
        `/api/virtual-classrooms/${classroomId}/recordings/upload`,
        fd
      );
      setUploadedRec(res.recording);
      onSaved?.();
      if (goToSend) {
        setStep('send');
      } else {
        setStatusMsg(isFr ? 'Enregistrement ajouté à la classe.' : 'Recording uploaded to this class.');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const handleSendToAbsent = async () => {
    if (!uploadedRec) return;
    if (selectedIds.length === 0) {
      setError(isFr ? 'Sélectionnez au moins un élève.' : 'Select at least one student to send this recording to.');
      return;
    }
    setSending(true);
    setError('');
    try {
      const res = await apiJson<{ sentCount: number; parentNotifiedCount: number }>(
        `/api/virtual-classrooms/${classroomId}/recordings/${uploadedRec.id}/send-to-absent`,
        {
          method: 'POST',
          body: JSON.stringify({
            student_user_ids: selectedIds,
            include_partial: includePartial,
            notify_parents: notifyParents,
            message: note.trim(),
          }),
        }
      );
      setSendResult({ sentCount: res.sentCount, parentNotifiedCount: res.parentNotifiedCount });
      setStep('done');
      onSaved?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  const toggleStudent = (uid: number) => {
    setSelectedIds((prev) => (prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]));
  };

  const isAudioBlob = recordedMime.toLowerCase().startsWith('audio/');

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-emerald-900 px-5 py-4 text-white">
          <div>
            <h3 className="text-base font-bold flex items-center gap-2">
              <HardDrive className="w-5 h-5 text-emerald-300" />
              {isFr ? 'Enregistrer & envoyer aux absents' : 'Record to Device & Send to Absent Students'}
            </h3>
            <p className="text-xs text-emerald-100 mt-0.5 truncate max-w-md">{classroomTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-emerald-100 hover:bg-white/15"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Indicator */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-2.5 text-[11px] font-bold">
          <span className={step === 'record' ? 'text-emerald-800' : 'text-slate-400'}>
            1. {isFr ? 'Enregistrer' : 'Record / Pick File'}
          </span>
          <span className="text-slate-300">→</span>
          <span className={step === 'preview' ? 'text-emerald-800' : 'text-slate-400'}>
            2. {isFr ? 'Sauver sur l’appareil' : 'Save to Device & Upload'}
          </span>
          <span className="text-slate-300">→</span>
          <span className={step === 'send' || step === 'done' ? 'text-emerald-800' : 'text-slate-400'}>
            3. {isFr ? 'Envoyer aux absents' : 'Send to Absent Students'}
          </span>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800">
              {error}
            </div>
          )}
          {statusMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
              {statusMsg}
            </div>
          )}

          {/* STEP 1: RECORD */}
          {step === 'record' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {([
                  {
                    id: 'camera' as CaptureMode,
                    icon: <Camera className="w-5 h-5" />,
                    title: isFr ? 'Caméra + Audio' : 'Camera + Audio',
                    desc: isFr ? 'Idéal pour expliquer face caméra' : 'Best for explaining face-to-face',
                  },
                  {
                    id: 'screen' as CaptureMode,
                    icon: <MonitorUp className="w-5 h-5" />,
                    title: isFr ? 'Écran + Audio' : 'Screen + Audio',
                    desc: isFr ? 'Tableau, PDF ou diapositives' : 'Slides, notes, or whiteboard',
                  },
                  {
                    id: 'audio' as CaptureMode,
                    icon: <Mic className="w-5 h-5" />,
                    title: isFr ? 'Audio seul' : 'Audio Only',
                    desc: isFr ? 'Très léger pour faible connexion' : 'Smallest file for slow internet',
                  },
                ]).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isRecording}
                    onClick={() => setCaptureMode(opt.id)}
                    className={`rounded-xl border p-3 text-left transition ${
                      captureMode === opt.id
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-700/20'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-sm">
                      {opt.icon} {opt.title}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600">{opt.desc}</p>
                  </button>
                ))}
              </div>

              <div className="relative aspect-video rounded-xl overflow-hidden bg-slate-900 border border-slate-300 flex items-center justify-center">
                {captureMode !== 'audio' ? (
                  <video ref={previewVideoRef} autoPlay muted playsInline className="w-full h-full object-contain" />
                ) : (
                  <div className="text-center text-slate-200 p-6">
                    <Mic className={`w-12 h-12 mx-auto ${isRecording && !isPaused ? 'text-red-400 animate-pulse' : 'text-emerald-400'}`} />
                    <p className="mt-2 text-sm font-semibold">
                      {isRecording
                        ? isPaused
                          ? isFr ? 'Enregistrement en pause' : 'Audio recording paused'
                          : isFr ? 'Enregistrement audio en cours...' : 'Recording voice lesson...'
                        : isFr ? 'Prêt à enregistrer l’audio' : 'Ready to record audio'}
                    </p>
                  </div>
                )}

                {isRecording && (
                  <div className="absolute top-3 left-3 flex items-center gap-2 rounded-lg bg-red-600 px-3 py-1 text-xs font-bold text-white shadow">
                    <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
                    {isPaused ? 'PAUSED' : 'REC'} · {formatDuration(elapsedSec)} · {formatBytes(recordedBytes)}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  {!isRecording ? (
                    <button
                      type="button"
                      onClick={() => void startRecording()}
                      className="flex items-center gap-2 rounded-xl bg-red-600 hover:bg-red-700 px-5 py-2.5 text-sm font-bold text-white shadow"
                    >
                      <Play className="w-4 h-4" />
                      {isFr ? 'Démarrer l’enregistrement' : 'Start Recording'}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={togglePause}
                        className="flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 px-4 py-2.5 text-sm font-bold text-slate-950"
                      >
                        {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                        {isPaused ? (isFr ? 'Reprendre' : 'Resume') : (isFr ? 'Pause' : 'Pause')}
                      </button>
                      <button
                        type="button"
                        onClick={stopRecording}
                        className="flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-5 py-2.5 text-sm font-bold text-white"
                      >
                        <Square className="w-4 h-4" />
                        {isFr ? 'Arrêter & prévisualiser' : 'Stop & Preview'}
                      </button>
                    </>
                  )}
                </div>

                {!isRecording && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="video/*,audio/*"
                      onChange={handleFilePicked}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700"
                    >
                      <Upload className="w-4 h-4" />
                      {isFr ? 'Importer depuis l’appareil' : 'Choose File from Device'}
                    </button>
                  </>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                {isFr
                  ? 'Votre vidéo/audio est enregistrée localement dans votre navigateur. Vous pouvez ensuite la sauvegarder sur votre appareil ET l’envoyer aux élèves absents.'
                  : 'Video and audio are recorded directly on your device first. You can download a permanent offline copy AND upload it for absent students.'}
              </p>
            </div>
          )}

          {/* STEP 2: PREVIEW & SAVE TO DEVICE */}
          {step === 'preview' && recordedBlob && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {isFr ? 'Titre de la leçon enregistrée' : 'Recording Title'}
                </label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-950">
                {isAudioBlob ? (
                  <div className="p-6 text-center space-y-3 bg-slate-900">
                    <Mic className="w-10 h-10 text-emerald-400 mx-auto" />
                    <audio controls src={recordedUrl} className="w-full" />
                  </div>
                ) : (
                  <video controls src={recordedUrl} className="w-full max-h-[320px] bg-black" />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5">
                <span>
                  {isFr ? 'Taille' : 'Size'}: <strong>{formatBytes(recordedBlob.size)}</strong>
                  {elapsedSec > 0 ? ` · ${formatDuration(elapsedSec)}` : ''}
                </span>
                <span>{recordedMime}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={saveToDevice}
                  className="flex items-center justify-center gap-2 rounded-xl border-2 border-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-4 py-3 text-sm font-bold text-emerald-900"
                >
                  <Download className="w-4 h-4" />
                  {downloadedOnce
                    ? isFr ? 'Télécharger à nouveau' : 'Save Another Copy to Device'
                    : isFr ? '1. Sauvegarder sur mon appareil' : '1. Save to My Device'}
                </button>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => void uploadRecording(true)}
                  className="flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-3 text-sm font-bold text-white shadow disabled:opacity-60"
                >
                  <Send className="w-4 h-4" />
                  {uploading
                    ? isFr ? 'Téléversement...' : 'Uploading...'
                    : isFr ? '2. Envoyer aux élèves absents' : '2. Upload & Send to Absent'}
                </button>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setStep('record')}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                >
                  ← {isFr ? 'Réenregistrer' : 'Record Again'}
                </button>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => void uploadRecording(false)}
                  className="text-xs font-semibold text-emerald-700 hover:underline"
                >
                  {isFr ? 'Téléverser seulement (envoyer plus tard)' : 'Upload Only (Send Later)'}
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: SEND TO ABSENT STUDENTS */}
          {step === 'send' && uploadedRec && (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-emerald-900">{uploadedRec.title}</p>
                  <p className="text-[11px] text-emerald-700">
                    {isFr ? 'Prêt à être partagé avec les élèves absents.' : 'Uploaded and ready to send to absent students.'}
                  </p>
                </div>
                {recordedBlob && (
                  <button
                    type="button"
                    onClick={saveToDevice}
                    className="rounded-lg bg-white border border-emerald-300 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> {isFr ? 'Copie locale' : 'Save Copy'}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={includePartial}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setIncludePartial(next);
                      setSelectedIds(
                        absentStudents
                          .filter((s) => s.attendance_status === 'ABSENT' || (next && s.attendance_status === 'PARTIAL'))
                          .map((s) => s.user_id)
                      );
                    }}
                    className="accent-emerald-700"
                  />
                  {isFr ? 'Inclure les présences partielles' : 'Include partial attendance'}
                </label>
                <label className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={notifyParents}
                    onChange={(e) => setNotifyParents(e.target.checked)}
                    className="accent-emerald-700"
                  />
                  {isFr ? 'Notifier aussi les parents' : 'Also notify linked parents'}
                </label>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-emerald-700" />
                    {isFr ? 'Destinataires' : 'Select Recipients'} ({selectedIds.length})
                  </span>
                  <div className="flex gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedIds(
                          absentStudents
                            .filter((s) => s.attendance_status === 'ABSENT' || (includePartial && s.attendance_status === 'PARTIAL'))
                            .map((s) => s.user_id)
                        )
                      }
                      className="text-emerald-700 font-semibold hover:underline"
                    >
                      {isFr ? 'Tous les absents' : 'Select All Absent'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedIds(absentStudents.map((s) => s.user_id))}
                      className="text-slate-600 font-semibold hover:underline"
                    >
                      {isFr ? 'Toute la classe' : 'All'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      className="text-slate-500 hover:underline"
                    >
                      {isFr ? 'Aucun' : 'Clear'}
                    </button>
                  </div>
                </div>

                {loadingAbsent ? (
                  <p className="text-xs text-slate-500 py-4 text-center">{isFr ? 'Chargement des élèves...' : 'Loading class attendance...'}</p>
                ) : absentStudents.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-300 rounded-xl">
                    {isFr
                      ? 'Aucun élève inscrit à cette classe pour le moment. L’enregistrement reste accessible dans la classe.'
                      : 'No enrolled students found for this class yet. The recording is saved in this class.'}
                  </p>
                ) : (
                  <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                    {absentStudents.map((s) => {
                      const checked = selectedIds.includes(s.user_id);
                      return (
                        <label
                          key={s.user_id}
                          className={`flex items-center justify-between gap-3 px-3 py-2.5 text-xs cursor-pointer hover:bg-slate-50 ${
                            checked ? 'bg-emerald-50/50' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleStudent(s.user_id)}
                              className="accent-emerald-700"
                            />
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 truncate">{s.full_name}</p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {Math.round((s.total_duration_seconds || 0) / 60)} min
                                {s.parent_name ? ` · ${isFr ? 'Parent' : 'Parent'}: ${s.parent_name}` : ''}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                              s.attendance_status === 'ABSENT'
                                ? 'bg-red-100 text-red-700'
                                : s.attendance_status === 'PARTIAL'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {s.attendance_status}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {isFr ? 'Message personnel (optionnel)' : 'Short Note to Students (Optional)'}
                </label>
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={
                    isFr
                      ? 'Ex. : Regardez cette vidéo avant le prochain cours et faites les exercices 1 à 4.'
                      : 'e.g., Please watch this lesson before our next class and complete exercises 1–4.'
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  {isFr ? 'Fermer' : 'Close'}
                </button>
                <button
                  type="button"
                  disabled={sending || selectedIds.length === 0}
                  onClick={() => void handleSendToAbsent()}
                  className="flex items-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-5 py-2.5 text-xs font-bold text-white shadow disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  {sending
                    ? isFr ? 'Envoi en cours...' : 'Sending...'
                    : isFr ? `Envoyer à ${selectedIds.length} élève(s)` : `Send to ${selectedIds.length} Student(s)`}
                </button>
              </div>
            </div>
          )}

          {/* STEP 4: DONE */}
          {step === 'done' && sendResult && (
            <div className="text-center py-6 space-y-3">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
              <h4 className="text-lg font-bold text-slate-900">
                {isFr ? 'Enregistrement envoyé !' : 'Recording Sent Successfully!'}
              </h4>
              <p className="text-sm text-slate-600">
                {isFr
                  ? `Envoyé à ${sendResult.sentCount} élève(s)${sendResult.parentNotifiedCount ? ` et ${sendResult.parentNotifiedCount} parent(s)` : ''}. Ils peuvent maintenant le regarder ou le télécharger dans leur portail.`
                  : `Delivered to ${sendResult.sentCount} student(s)${sendResult.parentNotifiedCount ? ` and ${sendResult.parentNotifiedCount} parent(s)` : ''}. They can now watch, listen, or download it inside Online Classes.`}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-6 py-2.5 text-sm font-bold text-white"
              >
                {isFr ? 'Terminer' : 'Done'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

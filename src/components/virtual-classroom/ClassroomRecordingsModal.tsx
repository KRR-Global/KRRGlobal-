import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  Play,
  Send,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { apiJson, fetchAuthenticatedBlob, openBlobDocument } from '../../api';
import type { ClassroomRecording } from './types';

interface ClassroomRecordingsModalProps {
  classroomId: number;
  classroomTitle: string;
  isModerator: boolean;
  language: 'en' | 'fr';
  onClose: () => void;
  onOpenRecorder?: () => void;
  onSendToAbsent?: (recording: ClassroomRecording) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ClassroomRecordingsModal: React.FC<ClassroomRecordingsModalProps> = ({
  classroomId,
  classroomTitle,
  isModerator,
  language,
  onClose,
  onOpenRecorder,
  onSendToAbsent,
}) => {
  const isFr = language === 'fr';
  const [recordings, setRecordings] = useState<ClassroomRecording[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [playingId, setPlayingId] = useState<number | null>(null);
  const [playingUrl, setPlayingUrl] = useState('');
  const [playingMime, setPlayingMime] = useState('video/webm');
  const [loadingPlayer, setLoadingPlayer] = useState(false);

  const loadRecordings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiJson<{ recordings: ClassroomRecording[] }>(
        `/api/virtual-classrooms/${classroomId}/recordings`
      );
      setRecordings(res.recordings || []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [classroomId]);

  useEffect(() => {
    void loadRecordings();
    return () => {
      if (playingUrl) URL.revokeObjectURL(playingUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadRecordings]);

  const handlePlay = async (rec: ClassroomRecording) => {
    setLoadingPlayer(true);
    setError('');
    try {
      const res = await fetchAuthenticatedBlob(`/api/virtual-classrooms/${classroomId}/recordings/${rec.id}/stream`);
      if (playingUrl) URL.revokeObjectURL(playingUrl);
      setPlayingUrl(res.blobUrl);
      setPlayingMime(res.mimeType || 'video/webm');
      setPlayingId(rec.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoadingPlayer(false);
    }
  };

  const handleDownload = async (rec: ClassroomRecording) => {
    setError('');
    try {
      const res = await fetchAuthenticatedBlob(`/api/virtual-classrooms/${classroomId}/recordings/${rec.id}/stream`);
      openBlobDocument(res.blobUrl, res.filename || `${rec.title}.webm`);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleToggleVisibility = async (rec: ClassroomRecording) => {
    try {
      await apiJson(`/api/virtual-classrooms/${classroomId}/recordings/${rec.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ available_to_students: rec.available_to_students ? 0 : 1 }),
      });
      await loadRecordings();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleDelete = async (rec: ClassroomRecording) => {
    if (!window.confirm(isFr ? 'Supprimer cet enregistrement ?' : 'Delete this recording?')) return;
    try {
      await apiJson(`/api/virtual-classrooms/${classroomId}/recordings/${rec.id}`, { method: 'DELETE' });
      if (playingId === rec.id) {
        if (playingUrl) URL.revokeObjectURL(playingUrl);
        setPlayingId(null);
        setPlayingUrl('');
      }
      await loadRecordings();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Video className="w-5 h-5 text-emerald-700" />
              {isFr ? 'Enregistrements du cours' : 'Class Recordings'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">{classroomTitle}</p>
          </div>
          <div className="flex items-center gap-2">
            {isModerator && onOpenRecorder && (
              <button
                type="button"
                onClick={onOpenRecorder}
                className="rounded-lg bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white"
              >
                + {isFr ? 'Enregistrer' : 'Record New'}
              </button>
            )}
            <button type="button" onClick={onClose} className="p-1 text-slate-500 hover:text-slate-800">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-800">
              {error}
            </div>
          )}

          {playingUrl && (
            <div className="rounded-xl overflow-hidden bg-slate-950 border border-slate-300">
              {playingMime.startsWith('audio/') ? (
                <div className="p-4 bg-slate-900">
                  <audio controls autoPlay src={playingUrl} className="w-full" />
                </div>
              ) : (
                <video controls autoPlay src={playingUrl} className="w-full max-h-[340px] bg-black" />
              )}
            </div>
          )}

          {loading ? (
            <p className="py-8 text-center text-sm text-slate-500">{isFr ? 'Chargement...' : 'Loading recordings...'}</p>
          ) : recordings.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center space-y-2">
              <Video className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-700">
                {isFr ? 'Aucun enregistrement pour ce cours.' : 'No recordings for this class yet.'}
              </p>
              {isModerator && onOpenRecorder && (
                <button
                  type="button"
                  onClick={onOpenRecorder}
                  className="mt-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-bold text-white"
                >
                  {isFr ? 'Enregistrer sur mon appareil' : 'Record Video / Audio to Device'}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {recordings.map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 flex flex-col gap-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900">{rec.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {rec.status}
                        {rec.duration_seconds ? ` · ${Math.floor(rec.duration_seconds / 60)}m ${rec.duration_seconds % 60}s` : ''}
                        {rec.size_bytes ? ` · ${formatBytes(rec.size_bytes)}` : ''}
                        {rec.created_at ? ` · ${String(rec.created_at).slice(0, 16).replace('T', ' ')}` : ''}
                      </p>
                    </div>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                        rec.available_to_students
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {rec.available_to_students
                        ? isFr ? 'Visible par élèves' : 'Shared with students'
                        : isFr ? 'Brouillon privé' : 'Hidden from students'}
                    </span>
                  </div>

                  {rec.file_uuid && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={loadingPlayer}
                        onClick={() => void handlePlay(rec)}
                        className="flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        <Play className="w-3.5 h-3.5" /> {isFr ? 'Lire' : 'Watch / Listen'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDownload(rec)}
                        className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700"
                      >
                        <Download className="w-3.5 h-3.5" /> {isFr ? 'Télécharger' : 'Download'}
                      </button>
                      {isModerator && onSendToAbsent && rec.status === 'READY' && (
                        <button
                          type="button"
                          onClick={() => onSendToAbsent(rec)}
                          className="flex items-center gap-1 rounded-lg bg-blue-700 hover:bg-blue-800 px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          <Send className="w-3.5 h-3.5" /> {isFr ? 'Envoyer aux absents' : 'Send to Absent'}
                        </button>
                      )}
                      {isModerator && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleToggleVisibility(rec)}
                            className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                            title={isFr ? 'Visibilité élèves' : 'Toggle student visibility'}
                          >
                            {rec.available_to_students ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(rec)}
                            className="flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                            title={isFr ? 'Supprimer' : 'Delete'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

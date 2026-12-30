import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  Clock,
  HardDrive,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Users,
  Video,
  X,
} from 'lucide-react';
import { apiJson } from '../../api';
import { ClassroomRecordingsModal } from './ClassroomRecordingsModal';
import { DeviceLessonRecorderModal } from './DeviceLessonRecorderModal';
import { LiveClassroomRoom } from './LiveClassroomRoom';
import { PreJoinDeviceCheck } from './PreJoinDeviceCheck';
import type {
  ClassroomRecording,
  EducationLevelCode,
  JoinTokenResponse,
  VideoQualityPreset,
  VirtualClassroomItem,
} from './types';

interface VirtualClassroomHubProps {
  mode: 'teacher' | 'student' | 'admin';
  currentUserId: number;
  currentUserName: string;
  language: 'en' | 'fr';
}

export const VirtualClassroomHub: React.FC<VirtualClassroomHubProps> = ({
  mode,
  currentUserId,
  currentUserName,
  language,
}) => {
  const isFr = language === 'fr';
  const [classrooms, setClassrooms] = useState<VirtualClassroomItem[]>([]);
  const [provider, setProvider] = useState<'LIVEKIT' | 'WEBRTC_DIRECT'>('WEBRTC_DIRECT');
  const [vcEnabled, setVcEnabled] = useState(true);
  const [teacherCanCreate, setTeacherCanCreate] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');

  const [metaClasses, setMetaClasses] = useState<Array<{ id: number; name: string; education_level_code: EducationLevelCode }>>([]);
  const [metaSubjects, setMetaSubjects] = useState<Array<{ id: number; name: string; code?: string }>>([]);

  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formClassId, setFormClassId] = useState<string>('');
  const [formSubjectId, setFormSubjectId] = useState<string>('');
  const [formLevel, setFormLevel] = useState<EducationLevelCode>('SECONDARY');
  const [formDesc, setFormDesc] = useState('');
  const [formStart, setFormStart] = useState('');
  const [formEnd, setFormEnd] = useState('');
  const [formWaitingRoom, setFormWaitingRoom] = useState(true);

  const [pendingJoin, setPendingJoin] = useState<JoinTokenResponse | null>(null);
  const [recorderTarget, setRecorderTarget] = useState<{
    room: VirtualClassroomItem;
    existingRecording?: ClassroomRecording | null;
  } | null>(null);
  const [recordingsTarget, setRecordingsTarget] = useState<VirtualClassroomItem | null>(null);
  const [activeRoom, setActiveRoom] = useState<{
    joinInfo: JoinTokenResponse;
    media: { audioEnabled: boolean; videoEnabled: boolean; audioDeviceId: string; videoDeviceId: string; quality: VideoQualityPreset };
  } | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = filterStatus !== 'ALL' ? `?status=${filterStatus}` : '';
      const res = await apiJson<{
        classrooms: VirtualClassroomItem[];
        config: { enabled: boolean; effective_provider: 'LIVEKIT' | 'WEBRTC_DIRECT'; teacher_can_create: boolean };
      }>(`/api/virtual-classrooms${qs}`);
      setClassrooms(res.classrooms || []);
      setVcEnabled(res.config?.enabled ?? true);
      setProvider(res.config?.effective_provider || 'WEBRTC_DIRECT');
      setTeacherCanCreate(res.config?.teacher_can_create ?? true);

      if (mode !== 'student') {
        const meta = await apiJson<{
          classes: Array<{ id: number; name: string; education_level_code: EducationLevelCode }>;
          subjects: Array<{ id: number; name: string; code?: string }>;
        }>('/api/school/virtual-classroom/meta');
        setMetaClasses(meta.classes || []);
        setMetaSubjects(meta.subjects || []);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [filterStatus, mode]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const handleStartInstant = async () => {
    setCreating(true);
    setError('');
    try {
      const title = formTitle.trim() || (isFr ? 'Cours en direct' : 'Live Online Lesson');
      const res = await apiJson<{ classroom: VirtualClassroomItem }>('/api/virtual-classrooms', {
        method: 'POST',
        body: JSON.stringify({
          title,
          class_id: formClassId ? Number(formClassId) : undefined,
          subject_id: formSubjectId ? Number(formSubjectId) : undefined,
          education_level_code: formLevel,
          description: formDesc,
          waiting_room_enabled: formWaitingRoom,
          start_now: true,
        }),
      });
      setShowCreate(false);
      await openPreJoin(res.classroom.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;
    setCreating(true);
    setError('');
    try {
      await apiJson('/api/virtual-classrooms', {
        method: 'POST',
        body: JSON.stringify({
          title: formTitle.trim(),
          class_id: formClassId ? Number(formClassId) : undefined,
          subject_id: formSubjectId ? Number(formSubjectId) : undefined,
          education_level_code: formLevel,
          description: formDesc,
          scheduled_start: formStart || new Date().toISOString(),
          scheduled_end: formEnd || new Date(Date.now() + 60 * 60_000).toISOString(),
          waiting_room_enabled: formWaitingRoom,
          start_now: false,
        }),
      });
      setShowCreate(false);
      setFormTitle('');
      setFormDesc('');
      await loadList();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  const openPreJoin = async (classroomId: number, startFirst = false) => {
    setError('');
    try {
      if (startFirst) {
        await apiJson(`/api/virtual-classrooms/${classroomId}/start`, { method: 'POST' });
      }
      const tokenRes = await apiJson<JoinTokenResponse>(`/api/virtual-classrooms/${classroomId}/join-token`, {
        method: 'POST',
      });
      setPendingJoin(tokenRes);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  if (activeRoom) {
    return (
      <LiveClassroomRoom
        joinInfo={activeRoom.joinInfo}
        currentUserId={currentUserId}
        currentUserName={currentUserName}
        language={language}
        initialMedia={activeRoom.media}
        onExit={() => {
          setActiveRoom(null);
          void loadList();
        }}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-900 to-teal-800 p-5 text-white shadow-sm">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Video className="w-6 h-6 text-emerald-300" />
            {isFr ? 'Classe Virtuelle & Cours en Direct' : 'Virtual Classroom & Live Teaching'}
          </h2>
          <p className="text-xs text-emerald-100 mt-1">
            {provider === 'LIVEKIT'
              ? (isFr ? 'Propulsé par LiveKit SFU haute capacité' : 'Powered by LiveKit SFU media routing')
              : (isFr ? 'Mode WebRTC Direct + Tableau blanc temps réel intégré' : 'Integrated Direct WebRTC + real-time whiteboard mode')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadList()}
            className="flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 px-3.5 py-2 text-xs font-semibold"
          >
            <RefreshCw className="w-4 h-4" /> {isFr ? 'Actualiser' : 'Refresh'}
          </button>
          {mode !== 'student' && vcEnabled && teacherCanCreate && (
            <>
              <button
                type="button"
                onClick={() => void handleStartInstant()}
                disabled={creating}
                className="flex items-center gap-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 px-4 py-2 text-xs font-bold shadow"
              >
                <Play className="w-4 h-4" /> {isFr ? 'Démarrer un cours' : 'Start Class'}
              </button>
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="flex items-center gap-1.5 rounded-xl bg-white text-emerald-900 hover:bg-emerald-50 px-4 py-2 text-xs font-bold shadow"
              >
                <Plus className="w-4 h-4" /> {isFr ? 'Programmer' : 'Schedule Class'}
              </button>
            </>
          )}
        </div>
      </div>

      {!vcEnabled && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          {isFr
            ? 'Le module de classe virtuelle est actuellement désactivé pour cet établissement.'
            : 'The Virtual Classroom module is currently disabled for this school.'}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800">
          {error}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {(['ALL', 'LIVE', 'SCHEDULED', 'ENDED'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setFilterStatus(st)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border ${
              filterStatus === st
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {st === 'ALL' ? (isFr ? 'Tous' : 'All') : st}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          {isFr ? 'Chargement des cours...' : 'Loading online classes...'}
        </div>
      ) : classrooms.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Video className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700">
            {isFr ? 'Aucune classe virtuelle trouvée.' : 'No virtual classrooms yet.'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {mode === 'student'
              ? (isFr ? 'Les cours programmés par vos enseignants apparaîtront ici.' : 'Online classes scheduled by your teachers will appear here.')
              : (isFr ? 'Cliquez sur « Démarrer un cours » ou « Programmer » pour commencer.' : 'Click "Start Class" or "Schedule Class" to begin teaching online.')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {classrooms.map((room) => (
            <div key={room.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                    room.status === 'LIVE'
                      ? 'bg-red-100 text-red-700'
                      : room.status === 'SCHEDULED'
                        ? 'bg-blue-100 text-blue-700'
                        : 'bg-slate-100 text-slate-600'
                  }`}>
                    {room.status === 'LIVE' && <Radio className="w-3 h-3 animate-pulse" />}
                    {room.status}
                  </span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                    {room.education_level_code}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900">{room.title}</h3>
                <p className="text-xs text-slate-600">
                  {room.class_name || (isFr ? 'Classe générale' : 'General Class')}
                  {room.subject_name ? ` · ${room.subject_name}` : ''}
                </p>
                {room.teacher_name && (
                  <p className="text-xs text-slate-500">{isFr ? 'Enseignant' : 'Teacher'}: {room.teacher_name}</p>
                )}
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 pt-1">
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" /> {String(room.scheduled_start).slice(0, 16).replace('T', ' ')}
                  </span>
                  <span className="flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" /> {room.online_count || 0}/{room.participant_count || 0}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                {mode !== 'student' && room.status === 'SCHEDULED' ? (
                  <button
                    type="button"
                    onClick={() => void openPreJoin(room.id, true)}
                    className="flex-1 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white py-2 px-3 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" /> {isFr ? 'Démarrer' : 'Start Class'}
                  </button>
                ) : room.status !== 'CANCELLED' && (room.status !== 'ENDED' || mode !== 'student') ? (
                  <button
                    type="button"
                    onClick={() => void openPreJoin(room.id)}
                    className="flex-1 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white py-2 px-3 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Video className="w-3.5 h-3.5" /> {isFr ? 'Rejoindre' : 'Join Class'}
                  </button>
                ) : (
                  <span className="text-xs text-slate-500 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> {isFr ? 'Terminé' : 'Ended'}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => setRecordingsTarget(room)}
                  className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 py-2 px-3 text-xs font-semibold flex items-center gap-1"
                  title={isFr ? 'Voir les enregistrements' : 'View class recordings'}
                >
                  <Video className="w-3.5 h-3.5 text-emerald-700" />
                  {isFr ? 'Vidéos' : 'Recordings'}
                  {Number(room.recording_count || 0) > 0 && (
                    <span className="ml-0.5 rounded bg-emerald-100 px-1.5 text-[10px] font-bold text-emerald-800">
                      {room.recording_count}
                    </span>
                  )}
                </button>

                {mode !== 'student' && (
                  <button
                    type="button"
                    onClick={() => setRecorderTarget({ room })}
                    className="rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 py-2 px-3 text-xs font-semibold flex items-center gap-1"
                    title={isFr ? 'Enregistrer vidéo/audio sur votre appareil et envoyer aux absents' : 'Record video/audio to your device and send to absent students'}
                  >
                    <HardDrive className="w-3.5 h-3.5" />
                    {isFr ? 'Enregistrer' : 'Record to Device'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Schedule Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
              <h3 className="text-base font-bold text-slate-900">
                {isFr ? 'Programmer une classe virtuelle' : 'Schedule Virtual Classroom'}
              </h3>
              <button type="button" onClick={() => setShowCreate(false)} className="p-1 text-slate-500 hover:text-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSchedule} className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{isFr ? 'Titre du cours' : 'Lesson Title'} *</label>
                <input
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g., Algebra – Quadratic Equations"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{isFr ? 'Niveau' : 'Education Level'}</label>
                  <select
                    value={formLevel}
                    onChange={(e) => setFormLevel(e.target.value as EducationLevelCode)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
                  >
                    <option value="NURSERY">Nursery / Maternelle</option>
                    <option value="PRIMARY">Primary / Primaire</option>
                    <option value="SECONDARY">Secondary / Secondaire</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{isFr ? 'Classe' : 'Class'}</label>
                  <select
                    value={formClassId}
                    onChange={(e) => {
                      setFormClassId(e.target.value);
                      const found = metaClasses.find((c) => String(c.id) === e.target.value);
                      if (found) setFormLevel(found.education_level_code);
                    }}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
                  >
                    <option value="">{isFr ? 'Toutes / libre' : 'General / Open'}</option>
                    {metaClasses.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{isFr ? 'Matière' : 'Subject'}</label>
                <select
                  value={formSubjectId}
                  onChange={(e) => setFormSubjectId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
                >
                  <option value="">{isFr ? 'Sélectionner...' : 'Select subject...'}</option>
                  {metaSubjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{isFr ? 'Début' : 'Start Time'}</label>
                  <input type="datetime-local" value={formStart} onChange={(e) => setFormStart(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{isFr ? 'Fin' : 'End Time'}</label>
                  <input type="datetime-local" value={formEnd} onChange={(e) => setFormEnd(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{isFr ? 'Objectifs / Description' : 'Objectives / Description'}</label>
                <textarea rows={2} value={formDesc} onChange={(e) => setFormDesc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input type="checkbox" checked={formWaitingRoom} onChange={(e) => setFormWaitingRoom(e.target.checked)} className="accent-emerald-700" />
                {isFr ? 'Activer la salle d’attente' : 'Enable waiting room (host admits students)'}
              </label>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold">
                  {isFr ? 'Annuler' : 'Cancel'}
                </button>
                <button type="button" onClick={() => void handleStartInstant()} disabled={creating} className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-xs font-bold text-slate-950">
                  {isFr ? 'Démarrer maintenant' : 'Start Now'}
                </button>
                <button type="submit" disabled={creating} className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-xs font-bold text-white">
                  {isFr ? 'Enregistrer' : 'Save Schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {pendingJoin && (
        <PreJoinDeviceCheck
          title={pendingJoin.classroom.title}
          mode={pendingJoin.mode}
          defaultQuality={pendingJoin.defaultVideoQuality}
          language={language}
          onCancel={() => setPendingJoin(null)}
          onConfirm={(media) => {
            const j = pendingJoin;
            setPendingJoin(null);
            setActiveRoom({ joinInfo: j, media });
          }}
        />
      )}

      {recordingsTarget && (
        <ClassroomRecordingsModal
          classroomId={recordingsTarget.id}
          classroomTitle={recordingsTarget.title}
          isModerator={mode !== 'student'}
          language={language}
          onClose={() => {
            setRecordingsTarget(null);
            void loadList();
          }}
          onOpenRecorder={() => {
            const room = recordingsTarget;
            setRecordingsTarget(null);
            setRecorderTarget({ room });
          }}
          onSendToAbsent={(rec) => {
            const room = recordingsTarget;
            setRecordingsTarget(null);
            setRecorderTarget({ room, existingRecording: rec });
          }}
        />
      )}

      {recorderTarget && (
        <DeviceLessonRecorderModal
          classroomId={recorderTarget.room.id}
          classroomTitle={recorderTarget.room.title}
          language={language}
          existingRecording={recorderTarget.existingRecording || null}
          onClose={() => {
            setRecorderTarget(null);
            void loadList();
          }}
          onSaved={() => void loadList()}
        />
      )}
    </div>
  );
};

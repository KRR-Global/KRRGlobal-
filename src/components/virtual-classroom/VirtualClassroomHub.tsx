import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Clock,
  HardDrive,
  Pause,
  PenTool,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Square,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { apiJson } from '../../api';
import { ClassroomRecordingsModal } from './ClassroomRecordingsModal';
import { DeviceLessonRecorderModal } from './DeviceLessonRecorderModal';
import { LiveClassroomRoom } from './LiveClassroomRoom';
import { PreJoinDeviceCheck } from './PreJoinDeviceCheck';
import { WhiteboardLibraryModal } from './WhiteboardLibraryModal';
import type {
  ClassroomLayoutMode,
  ClassroomRecording,
  EducationLevelCode,
  JoinTokenResponse,
  VideoQualityPreset,
  VirtualClassroomItem,
} from './types';

interface MetaClassItem {
  id: number;
  name: string;
  section?: string;
  education_level_code: EducationLevelCode;
  education_level_name?: string;
  level_order?: number;
  is_assigned?: boolean;
  subject_ids?: number[];
}

interface VirtualClassroomHubProps {
  mode: 'teacher' | 'student' | 'admin';
  currentUserId: number;
  currentUserName: string;
  language: 'en' | 'fr';
}

const LEVEL_META: Array<{ code: 'ALL' | EducationLevelCode; en: string; fr: string }> = [
  { code: 'ALL', en: 'All Levels', fr: 'Tous niveaux' },
  { code: 'NURSERY', en: 'Nursery', fr: 'Maternelle' },
  { code: 'PRIMARY', en: 'Primary', fr: 'Primaire' },
  { code: 'SECONDARY', en: 'Secondary', fr: 'Secondaire' },
];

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
  const [notice, setNotice] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterLevel, setFilterLevel] = useState<'ALL' | EducationLevelCode>('ALL');
  const [busyRoomId, setBusyRoomId] = useState<number | null>(null);
  const [confirmEndRoom, setConfirmEndRoom] = useState<VirtualClassroomItem | null>(null);
  const [confirmDeleteRoom, setConfirmDeleteRoom] = useState<VirtualClassroomItem | null>(null);

  const [metaClasses, setMetaClasses] = useState<MetaClassItem[]>([]);
  const [metaSubjects, setMetaSubjects] = useState<Array<{ id: number; name: string; code?: string }>>([]);

  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formClassId, setFormClassId] = useState<string>('');
  const [formSubjectId, setFormSubjectId] = useState<string>('');
  const [formLevel, setFormLevel] = useState<'ALL' | EducationLevelCode>('ALL');
  const [showAllSubjects, setShowAllSubjects] = useState(false);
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
  const [showLibrary, setShowLibrary] = useState(false);
  const [activeRoom, setActiveRoom] = useState<{
    joinInfo: JoinTokenResponse;
    initialLayoutMode?: ClassroomLayoutMode;
    media: { audioEnabled: boolean; videoEnabled: boolean; audioDeviceId: string; videoDeviceId: string; quality: VideoQualityPreset };
  } | null>(null);

  const loadList = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (filterStatus !== 'ALL') qs.set('status', filterStatus);
      if (filterLevel !== 'ALL') qs.set('level', filterLevel);
      const qStr = qs.toString() ? `?${qs.toString()}` : '';
      const res = await apiJson<{
        classrooms: VirtualClassroomItem[];
        config: {
          enabled: boolean;
          effective_provider: 'LIVEKIT' | 'WEBRTC_DIRECT';
          teacher_can_create: boolean;
        };
      }>(`/api/virtual-classrooms${qStr}`);
      setClassrooms(res.classrooms || []);
      setVcEnabled(res.config?.enabled ?? true);
      setProvider(res.config?.effective_provider || 'WEBRTC_DIRECT');
      setTeacherCanCreate(res.config?.teacher_can_create ?? true);

      const meta = await apiJson<{
        classes: MetaClassItem[];
        subjects: Array<{ id: number; name: string; code?: string }>;
      }>('/api/school/virtual-classroom/meta');
      setMetaClasses(meta.classes || []);
      setMetaSubjects(meta.subjects || []);
    } catch (err) {
      if (!silent) setError((err as Error).message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [filterLevel, filterStatus, mode]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  // Keep class statuses honest in real time while browsing the hub
  useEffect(() => {
    if (activeRoom) return;
    const interval = window.setInterval(() => void loadList(true), 15_000);
    const onFocus = () => void loadList(true);
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [activeRoom, loadList]);

  const selectedClassObj = useMemo(
    () => metaClasses.find((c) => String(c.id) === formClassId) || null,
    [formClassId, metaClasses]
  );

  // Interrelated Nursery, Primary, Secondary class groups
  const groupedModalClasses = useMemo(() => {
    const levels: EducationLevelCode[] = formLevel === 'ALL'
      ? ['NURSERY', 'PRIMARY', 'SECONDARY']
      : [formLevel];
    return levels
      .map((code) => ({
        code,
        label: LEVEL_META.find((l) => l.code === code)?.[isFr ? 'fr' : 'en'] || code,
        items: metaClasses.filter((c) => c.education_level_code === code),
      }))
      .filter((g) => g.items.length > 0);
  }, [formLevel, isFr, metaClasses]);

  // Filter subjects related to selected class (unless user toggles "Show All")
  const visibleSubjects = useMemo(() => {
    if (!selectedClassObj || showAllSubjects || !selectedClassObj.subject_ids?.length) {
      return metaSubjects;
    }
    const idSet = new Set(selectedClassObj.subject_ids);
    const matched = metaSubjects.filter((s) => idSet.has(s.id));
    return matched.length > 0 ? matched : metaSubjects;
  }, [metaSubjects, selectedClassObj, showAllSubjects]);

  const flashNotice = (text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice((cur) => (cur === text ? '' : cur)), 4000);
  };

  const handleStartInstant = async () => {
    setCreating(true);
    setError('');
    try {
      const effectiveLevel: EducationLevelCode =
        selectedClassObj?.education_level_code ||
        (formLevel === 'ALL' ? 'SECONDARY' : formLevel);
      const title =
        formTitle.trim() ||
        (selectedClassObj
          ? `${selectedClassObj.name} — ${mode === 'student' ? (isFr ? 'Groupe d’étude' : 'Peer Study Session') : (isFr ? 'Cours en direct' : 'Live Lesson')}`
          : mode === 'student'
            ? (isFr ? 'Session d’étude entre élèves' : 'Peer Study Session')
            : (isFr ? 'Cours en direct' : 'Live Online Lesson'));
      const res = await apiJson<{ classroom: VirtualClassroomItem }>('/api/virtual-classrooms', {
        method: 'POST',
        body: JSON.stringify({
          title,
          session_kind: mode === 'student' ? 'STUDENT_STUDY' : 'TEACHER_CLASS',
          class_id: formClassId ? Number(formClassId) : undefined,
          subject_id: formSubjectId ? Number(formSubjectId) : undefined,
          education_level_code: effectiveLevel,
          description: formDesc,
          waiting_room_enabled: mode === 'student' ? false : formWaitingRoom,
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
      const effectiveLevel: EducationLevelCode =
        selectedClassObj?.education_level_code ||
        (formLevel === 'ALL' ? 'SECONDARY' : formLevel);
      await apiJson('/api/virtual-classrooms', {
        method: 'POST',
        body: JSON.stringify({
          title: formTitle.trim(),
          session_kind: mode === 'student' ? 'STUDENT_STUDY' : 'TEACHER_CLASS',
          class_id: formClassId ? Number(formClassId) : undefined,
          subject_id: formSubjectId ? Number(formSubjectId) : undefined,
          education_level_code: effectiveLevel,
          description: formDesc,
          scheduled_start: formStart || new Date().toISOString(),
          scheduled_end: formEnd || new Date(Date.now() + 60 * 60_000).toISOString(),
          waiting_room_enabled: mode === 'student' ? false : formWaitingRoom,
          start_now: false,
        }),
      });
      setShowCreate(false);
      setFormTitle('');
      setFormDesc('');
      flashNotice(
        mode === 'student'
          ? (isFr ? 'Session d’étude programmée.' : 'Study session scheduled.')
          : (isFr ? 'Cours programmé avec succès.' : 'Online class scheduled successfully.')
      );
      await loadList();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  const openPreJoin = async (classroomId: number, startFirst = false) => {
    setError('');
    setBusyRoomId(classroomId);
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
    } finally {
      setBusyRoomId(null);
    }
  };

  const handleRoomLifecycle = async (room: VirtualClassroomItem, action: 'start' | 'pause' | 'end' | 'cancel' | 'delete') => {
    setError('');
    setBusyRoomId(room.id);
    try {
      if (action === 'delete') {
        await apiJson(`/api/virtual-classrooms/${room.id}`, { method: 'DELETE' });
        setConfirmDeleteRoom(null);
        flashNotice(isFr ? 'Cours supprimé.' : 'Class deleted.');
      } else {
        await apiJson(`/api/virtual-classrooms/${room.id}/${action}`, { method: 'POST' });
        if (action === 'end') {
          setConfirmEndRoom(null);
          flashNotice(isFr ? 'Cours terminé et statut mis à jour.' : 'Class ended and status updated to ENDED.');
        } else if (action === 'pause') {
          flashNotice(isFr ? 'Cours mis en pause.' : 'Class paused.');
        } else if (action === 'cancel') {
          flashNotice(isFr ? 'Cours annulé.' : 'Class cancelled.');
        } else {
          flashNotice(isFr ? 'Cours démarré.' : 'Class is now LIVE.');
        }
      }
      await loadList();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyRoomId(null);
    }
  };

  const handleOpenSavedBoard = async (classroomId: number) => {
    setError('');
    try {
      const tokenRes = await apiJson<JoinTokenResponse>(`/api/virtual-classrooms/${classroomId}/join-token`, {
        method: 'POST',
      });
      setShowLibrary(false);
      setActiveRoom({
        joinInfo: tokenRes,
        initialLayoutMode: 'FULLSCREEN_WHITEBOARD',
        media: {
          audioEnabled: false,
          videoEnabled: false,
          audioDeviceId: '',
          videoDeviceId: '',
          quality: tokenRes.defaultVideoQuality || 'AUTO',
        },
      });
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
        initialLayoutMode={activeRoom.initialLayoutMode}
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
            {mode === 'student'
              ? (isFr ? 'Salle d’Étude & Classes en Ligne' : 'Study Classroom & Live Lessons')
              : (isFr ? 'Classe Virtuelle & Cours en Direct' : 'Virtual Classroom & Live Teaching')}
          </h2>
          <p className="text-xs text-emerald-100 mt-1">
            {mode === 'student'
              ? (isFr
                  ? 'Rejoignez vos enseignants ou ouvrez un groupe d’étude avec tableau blanc collaboratif.'
                  : 'Join teacher lessons or start a peer study room with the shared extra-large whiteboard.')
              : provider === 'LIVEKIT'
                ? (isFr ? 'Propulsé par LiveKit SFU haute capacité' : 'Powered by LiveKit SFU media routing')
                : (isFr ? 'Mode WebRTC Direct + Tableau blanc temps réel intégré' : 'Integrated Direct WebRTC + real-time whiteboard mode')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowLibrary(true)}
            className="flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 px-3.5 py-2 text-xs font-semibold"
          >
            <PenTool className="w-4 h-4 text-emerald-200" />
            {isFr ? 'Tableaux sauvegardés' : 'Saved Whiteboards'}
          </button>
          <button
            type="button"
            onClick={() => void loadList()}
            className="flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 px-3.5 py-2 text-xs font-semibold"
          >
            <RefreshCw className="w-4 h-4" /> {isFr ? 'Actualiser' : 'Refresh'}
          </button>
          {vcEnabled && (mode === 'student' || teacherCanCreate) && (
            <>
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="flex items-center gap-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 px-4 py-2 text-xs font-bold shadow"
              >
                <Play className="w-4 h-4" />
                {mode === 'student'
                  ? (isFr ? 'Démarrer une étude' : 'Start Study Session')
                  : (isFr ? 'Démarrer un cours' : 'Start Class')}
              </button>
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="flex items-center gap-1.5 rounded-xl bg-white text-emerald-900 hover:bg-emerald-50 px-4 py-2 text-xs font-bold shadow"
              >
                <Plus className="w-4 h-4" />
                {mode === 'student'
                  ? (isFr ? 'Planifier un groupe' : 'Schedule Study Group')
                  : (isFr ? 'Programmer' : 'Schedule Class')}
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

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800">
          {error}
        </div>
      )}

      {/* Status & Interrelated Education Level Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(['ALL', 'LIVE', 'PAUSED', 'SCHEDULED', 'ENDED'] as const).map((st) => (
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

        <div className="flex flex-wrap gap-1.5">
          {LEVEL_META.map((lv) => (
            <button
              key={lv.code}
              type="button"
              onClick={() => setFilterLevel(lv.code)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                filterLevel === lv.code
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {isFr ? lv.fr : lv.en}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          {isFr ? 'Chargement des cours...' : 'Loading online classes...'}
        </div>
      ) : classrooms.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Video className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700">
            {isFr ? 'Aucune classe virtuelle trouvée.' : 'No virtual classrooms found.'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {mode === 'student'
              ? (isFr
                  ? 'Cliquez sur « Démarrer une étude » pour réviser avec vos camarades, ou attendez les cours de vos enseignants.'
                  : 'Click "Start Study Session" to revise together with classmates on the shared whiteboard, or wait for teacher classes.')
              : (isFr ? 'Cliquez sur « Démarrer un cours » ou « Programmer » pour choisir une classe.' : 'Click "Start Class" or "Schedule Class" to choose a Nursery, Primary, or Secondary class.')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {classrooms.map((room) => {
            const isPeerStudy = room.session_kind === 'STUDENT_STUDY';
            const isRoomHost = mode !== 'student' || Number(room.teacher_user_id) === Number(currentUserId);
            return (
            <div key={room.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                      room.status === 'LIVE'
                        ? 'bg-red-100 text-red-700'
                        : room.status === 'PAUSED'
                          ? 'bg-amber-100 text-amber-800'
                          : room.status === 'SCHEDULED'
                            ? 'bg-blue-100 text-blue-700'
                            : 'bg-slate-100 text-slate-600'
                    }`}>
                      {room.status === 'LIVE' && <Radio className="w-3 h-3 animate-pulse" />}
                      {room.status}
                    </span>
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                      isPeerStudy
                        ? 'bg-sky-50 text-sky-800 border-sky-200'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}>
                      {isPeerStudy
                        ? (isFr ? 'Étude élèves' : 'Peer Study')
                        : (isFr ? 'Cours' : 'Teacher Class')}
                    </span>
                  </div>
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
                  <p className="text-xs text-slate-500">
                    {isPeerStudy ? (isFr ? 'Organisé par' : 'Host') : (isFr ? 'Enseignant' : 'Teacher')}: {room.teacher_name}
                  </p>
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

              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-2">
                  {isRoomHost && (room.status === 'SCHEDULED' || room.status === 'PAUSED') ? (
                    <button
                      type="button"
                      disabled={busyRoomId === room.id}
                      onClick={() => void openPreJoin(room.id, true)}
                      className="flex-1 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white py-2 px-3 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {room.status === 'PAUSED'
                        ? (isFr ? 'Reprendre' : 'Resume')
                        : isPeerStudy
                          ? (isFr ? 'Ouvrir' : 'Start Session')
                          : (isFr ? 'Démarrer' : 'Start Class')}
                    </button>
                  ) : room.status === 'LIVE' || (!isRoomHost && room.status === 'PAUSED') ? (
                    <button
                      type="button"
                      disabled={busyRoomId === room.id}
                      onClick={() => void openPreJoin(room.id)}
                      className="flex-1 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white py-2 px-3 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      <Video className="w-3.5 h-3.5" />
                      {isPeerStudy ? (isFr ? 'Rejoindre' : 'Join Study') : (isFr ? 'Rejoindre' : 'Join Class')}
                    </button>
                  ) : room.status === 'SCHEDULED' && !isRoomHost ? (
                    <span className="text-xs text-blue-700 font-semibold flex items-center gap-1 flex-1">
                      <Clock className="w-3.5 h-3.5" /> {isFr ? 'Pas encore démarré' : 'Not started yet'}
                    </span>
                  ) : (
                    <span className="text-xs text-slate-500 font-semibold flex items-center gap-1 flex-1">
                      <Clock className="w-3.5 h-3.5" /> {room.status === 'CANCELLED' ? (isFr ? 'Annulé' : 'Cancelled') : (isFr ? 'Terminé' : 'Ended')}
                    </span>
                  )}

                  {!isPeerStudy && (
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
                  )}
                </div>

                {isRoomHost && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {mode !== 'student' && (
                      <button
                        type="button"
                        onClick={() => setRecorderTarget({ room })}
                        className="rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 py-1.5 px-2.5 text-[11px] font-semibold flex items-center gap-1"
                      >
                        <HardDrive className="w-3 h-3" /> {isFr ? 'Enregistrer' : 'Record'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleOpenSavedBoard(room.id)}
                      className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 py-1.5 px-2.5 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <PenTool className="w-3 h-3" /> {isFr ? 'Tableau' : 'Board'}
                    </button>
                    {room.status === 'LIVE' && (
                      <>
                        <button
                          type="button"
                          disabled={busyRoomId === room.id}
                          onClick={() => void handleRoomLifecycle(room, 'pause')}
                          className="rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 py-1.5 px-2.5 text-[11px] font-semibold flex items-center gap-1"
                        >
                          <Pause className="w-3 h-3" /> {isFr ? 'Pause' : 'Pause'}
                        </button>
                        <button
                          type="button"
                          disabled={busyRoomId === room.id}
                          onClick={() => setConfirmEndRoom(room)}
                          className="rounded-lg border border-red-300 bg-red-50 hover:bg-red-100 text-red-800 py-1.5 px-2.5 text-[11px] font-bold flex items-center gap-1"
                        >
                          <Square className="w-3 h-3" /> {isFr ? 'Terminer' : 'End'}
                        </button>
                      </>
                    )}
                    {room.status === 'SCHEDULED' && (
                      <button
                        type="button"
                        disabled={busyRoomId === room.id}
                        onClick={() => void handleRoomLifecycle(room, 'cancel')}
                        className="rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 py-1.5 px-2.5 text-[11px] font-semibold"
                      >
                        {isFr ? 'Annuler' : 'Cancel'}
                      </button>
                    )}
                    {room.status !== 'LIVE' && (
                      <button
                        type="button"
                        disabled={busyRoomId === room.id}
                        onClick={() => setConfirmDeleteRoom(room)}
                        className="rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-700 py-1.5 px-2 text-[11px] font-semibold ml-auto"
                        title={isFr ? 'Supprimer' : 'Delete class'}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
            );
          })}
        </div>
      )}

      {/* Start / Schedule Modal with Interrelated Nursery / Primary / Secondary Class Picker */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
              <h3 className="text-base font-bold text-slate-900">
                {mode === 'student'
                  ? (isFr ? 'Créer une salle d’étude entre élèves' : 'Start or Schedule a Peer Study Session')
                  : (isFr ? 'Démarrer ou programmer une classe virtuelle' : 'Start or Schedule a Virtual Classroom')}
              </h3>
              <button type="button" onClick={() => setShowCreate(false)} className="p-1 text-slate-500 hover:text-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSchedule} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {isFr ? 'Titre du cours' : 'Lesson Title'} *
                </label>
                <input
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder={isFr ? 'Ex. Algèbre – Équations du second degré' : 'e.g., Algebra – Quadratic Equations'}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {/* Interrelated Nursery / Primary / Secondary Selector + All Classes Pop-up Grid */}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-800">
                    {isFr ? '1. Niveau & Classe (Maternelle, Primaire, Secondaire)' : '1. Education Level & Class (Interrelated Picker)'}
                  </label>
                  <div className="flex flex-wrap gap-1">
                    {LEVEL_META.map((lv) => {
                      const count = lv.code === 'ALL'
                        ? metaClasses.length
                        : metaClasses.filter((c) => c.education_level_code === lv.code).length;
                      return (
                        <button
                          key={lv.code}
                          type="button"
                          onClick={() => {
                            setFormLevel(lv.code);
                            if (lv.code !== 'ALL' && selectedClassObj && selectedClassObj.education_level_code !== lv.code) {
                              setFormClassId('');
                              setFormSubjectId('');
                            }
                          }}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold border ${
                            formLevel === lv.code
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {isFr ? lv.fr : lv.en} ({count})
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="max-h-48 overflow-y-auto space-y-2.5 pt-1">
                  {groupedModalClasses.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">
                      {isFr ? 'Aucune classe trouvée pour ce niveau.' : 'No classes configured for this level yet. You can still start a general class.'}
                    </p>
                  ) : (
                    groupedModalClasses.map((group) => (
                      <div key={group.code} className="space-y-1">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{group.label}</p>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                          {group.items.map((cls) => {
                            const active = String(cls.id) === formClassId;
                            return (
                              <button
                                key={cls.id}
                                type="button"
                                onClick={() => {
                                  setFormClassId(active ? '' : String(cls.id));
                                  if (!active) {
                                    setFormLevel(cls.education_level_code);
                                    if (!formTitle.trim()) {
                                      setFormTitle(`${cls.name} — ${isFr ? 'Cours en direct' : 'Live Lesson'}`);
                                    }
                                    if (formSubjectId && cls.subject_ids?.length && !cls.subject_ids.includes(Number(formSubjectId))) {
                                      setFormSubjectId('');
                                    }
                                  }
                                }}
                                className={`text-left rounded-lg border px-2.5 py-2 text-xs transition ${
                                  active
                                    ? 'bg-emerald-700 text-white border-emerald-700 font-bold shadow-sm'
                                    : 'bg-white text-slate-800 border-slate-200 hover:border-emerald-400'
                                }`}
                              >
                                <span className="block truncate">{cls.name}</span>
                                <span className={`text-[10px] ${active ? 'text-emerald-100' : 'text-slate-400'}`}>
                                  {cls.subject_ids?.length
                                    ? `${cls.subject_ids.length} ${isFr ? 'matières' : 'subjects'}`
                                    : cls.education_level_code}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">
                    {isFr ? '2. Matière' : '2. Subject'}
                    {selectedClassObj?.subject_ids?.length && !showAllSubjects
                      ? ` (${isFr ? 'liée à' : 'linked to'} ${selectedClassObj.name})`
                      : ''}
                  </label>
                  {selectedClassObj?.subject_ids?.length ? (
                    <button
                      type="button"
                      onClick={() => setShowAllSubjects((v) => !v)}
                      className="text-[11px] font-semibold text-emerald-700 hover:underline"
                    >
                      {showAllSubjects ? (isFr ? 'Filtrer par classe' : 'Show class subjects') : (isFr ? 'Afficher toutes' : 'Show all subjects')}
                    </button>
                  ) : null}
                </div>
                <select
                  value={formSubjectId}
                  onChange={(e) => setFormSubjectId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
                >
                  <option value="">{isFr ? 'Sélectionner...' : 'Select subject...'}</option>
                  {visibleSubjects.map((s) => (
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
              {mode !== 'student' && (
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={formWaitingRoom} onChange={(e) => setFormWaitingRoom(e.target.checked)} className="accent-emerald-700" />
                  {isFr ? 'Activer la salle d’attente' : 'Enable waiting room (host admits students)'}
                </label>
              )}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold">
                  {isFr ? 'Annuler' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleStartInstant()}
                  disabled={creating}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-xs font-bold text-slate-950"
                >
                  {creating ? (isFr ? 'Démarrage…' : 'Starting…') : (isFr ? 'Démarrer maintenant' : 'Start Live Now')}
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-xs font-bold text-white"
                >
                  {creating ? (isFr ? 'Enregistrement…' : 'Saving…') : (isFr ? 'Programmer le cours' : 'Save Schedule')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inline End Class Confirmation */}
      {confirmEndRoom && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 space-y-4 shadow-xl border border-slate-200">
            <h3 className="font-bold text-base text-slate-900">
              {isFr ? 'Terminer ce cours ?' : 'End this live class?'}
            </h3>
            <p className="text-xs text-slate-600">
              {confirmEndRoom.title} — {isFr ? 'Le statut passera immédiatement à ENDED pour tous les élèves.' : 'Status will immediately switch to ENDED and students will be notified.'}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmEndRoom(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold">
                {isFr ? 'Annuler' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busyRoomId === confirmEndRoom.id}
                onClick={() => void handleRoomLifecycle(confirmEndRoom, 'end')}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
              >
                {isFr ? 'Terminer' : 'End Class'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inline Delete Confirmation */}
      {confirmDeleteRoom && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 space-y-4 shadow-xl border border-slate-200">
            <h3 className="font-bold text-base text-slate-900">
              {isFr ? 'Supprimer ce cours ?' : 'Delete this classroom record?'}
            </h3>
            <p className="text-xs text-slate-600">{confirmDeleteRoom.title}</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmDeleteRoom(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold">
                {isFr ? 'Annuler' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busyRoomId === confirmDeleteRoom.id}
                onClick={() => void handleRoomLifecycle(confirmDeleteRoom, 'delete')}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
              >
                {isFr ? 'Supprimer' : 'Delete'}
              </button>
            </div>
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

      {showLibrary && (
        <WhiteboardLibraryModal
          language={language}
          isTeacherOrAdmin={mode !== 'student'}
          onClose={() => setShowLibrary(false)}
          onOpenBoard={(classroomId) => {
            void handleOpenSavedBoard(classroomId);
          }}
        />
      )}
    </div>
  );
};

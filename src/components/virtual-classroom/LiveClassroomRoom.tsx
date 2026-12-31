import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Accessibility,
  Ban,
  BarChart3,
  BookOpen,
  Camera,
  CameraOff,
  Check,
  Clock,
  Download,
  FileText,
  Grid,
  Hand,
  HardDrive,
  HelpCircle,
  LayoutPanelLeft,
  Lock,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  MonitorUp,
  PanelRightClose,
  PanelRightOpen,
  PenTool,
  PhoneOff,
  Pin,
  Plus,
  Radio,
  RefreshCw,
  Send,
  Settings,
  Shield,
  Smile,
  Trash2,
  Unlock,
  UserCheck,
  Users,
  Video,
  X,
} from 'lucide-react';
import { Room, RoomEvent, Track } from 'livekit-client';
import { apiFormData, apiJson, fetchAuthenticatedBlob, getAuthToken, openBlobDocument } from '../../api';
import { CollaborativeWhiteboard } from './CollaborativeWhiteboard';
import { DeviceLessonRecorderModal } from './DeviceLessonRecorderModal';
import type {
  BreakoutRoom,
  ClassroomLayoutMode,
  ClassroomMaterial,
  ClassroomMessage,
  ClassroomParticipant,
  ClassroomPoll,
  ClassroomQuestion,
  ClassroomRecording,
  ClassroomTimerState,
  JoinTokenResponse,
  VideoQualityPreset,
  WhiteboardMode,
  WhiteboardPage,
  WhiteboardRemoteCursor,
  WhiteboardSchoolLimits,
  WhiteboardStroke,
} from './types';

interface LiveClassroomRoomProps {
  joinInfo: JoinTokenResponse;
  currentUserId: number;
  currentUserName: string;
  language: 'en' | 'fr';
  initialLayoutMode?: ClassroomLayoutMode;
  initialMedia: {
    audioEnabled: boolean;
    videoEnabled: boolean;
    audioDeviceId: string;
    videoDeviceId: string;
    quality: VideoQualityPreset;
  };
  onExit: () => void;
}

type SideTab = 'participants' | 'chat' | 'qa' | 'polls' | 'materials' | 'breakouts' | 'attendance' | 'recordings';

interface RemoteStreamEntry {
  key: string;
  userId?: number;
  label: string;
  stream: MediaStream;
  isScreen?: boolean;
}

interface FloatingReaction {
  id: string;
  emoji: string;
  userName: string;
}

const REACTION_EMOJIS = ['👍', '👏', '❤️', '🎉', '❓', '💡'];

const RemoteVideoTile: React.FC<{
  entry: RemoteStreamEntry;
  compact?: boolean;
  pinned?: boolean;
  sinkId?: string;
  onPin?: () => void;
}> = ({ entry, compact, pinned, sinkId, onPin }) => {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.srcObject = entry.stream;
      const el = ref.current as HTMLVideoElement & { setSinkId?: (id: string) => Promise<void> };
      if (sinkId && typeof el.setSinkId === 'function') {
        el.setSinkId(sinkId).catch(() => {});
      }
    }
  }, [entry.stream, sinkId]);
  const hasVideo = entry.stream.getVideoTracks().some((t) => t.enabled && t.readyState === 'live');
  return (
    <div
      className={`relative rounded-xl bg-slate-900 overflow-hidden border ${
        pinned ? 'border-emerald-400 ring-2 ring-emerald-500/40' : 'border-slate-700'
      } ${compact ? 'aspect-video min-h-[100px]' : 'h-full min-h-[200px]'}`}
    >
      <video
        ref={ref}
        autoPlay
        playsInline
        className={`h-full w-full ${entry.isScreen ? 'object-contain bg-black' : 'object-cover'}`}
      />
      {!hasVideo && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 bg-slate-900">
          <div className="w-12 h-12 rounded-full bg-emerald-800 text-white font-bold flex items-center justify-center text-lg">
            {entry.label.slice(0, 1).toUpperCase()}
          </div>
          <span className="mt-2 text-xs font-medium">{entry.label}</span>
        </div>
      )}
      <div className="absolute bottom-2 left-2 rounded-md bg-slate-950/75 px-2 py-0.5 text-[11px] font-semibold text-white">
        {entry.label} {entry.isScreen ? '(Screen)' : ''}
      </div>
      {onPin && (
        <button
          type="button"
          onClick={onPin}
          className={`absolute top-2 right-2 p-1 rounded-md ${
            pinned ? 'bg-emerald-600 text-white' : 'bg-slate-950/70 text-slate-200 hover:bg-slate-800'
          }`}
          title={pinned ? 'Unpin' : 'Pin / Spotlight'}
        >
          <Pin className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export const LiveClassroomRoom: React.FC<LiveClassroomRoomProps> = ({
  joinInfo,
  currentUserId,
  currentUserName,
  language,
  initialLayoutMode,
  initialMedia,
  onExit,
}) => {
  const isFr = language === 'fr';
  const [classroom, setClassroom] = useState(joinInfo.classroom);
  const [admissionStatus, setAdmissionStatus] = useState(joinInfo.admissionStatus);
  const [permissions, setPermissions] = useState(joinInfo.permissions);
  const [isModerator, setIsModerator] = useState(joinInfo.isModerator);
  const level = classroom.education_level_code || 'SECONDARY';
  const isNursery = level === 'NURSERY';

  // Layout modes (6 real modes) & collapsible side panel
  const [layoutMode, setLayoutMode] = useState<ClassroomLayoutMode>(initialLayoutMode || 'FULL_CLASSROOM');
  const [sideOpen, setSideOpen] = useState(initialLayoutMode !== 'FULLSCREEN_WHITEBOARD');
  const [sideTab, setSideTab] = useState<SideTab>('participants');
  const [pinnedUserId, setPinnedUserId] = useState<number | null>(null);

  // Accessibility preferences
  const [showA11y, setShowA11y] = useState(false);
  const [highContrast, setHighContrast] = useState(false);
  const [largeText, setLargeText] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  // Device selector popover
  const [showDevices, setShowDevices] = useState(false);
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [videoInputs, setVideoInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState(initialMedia.audioDeviceId);
  const [selectedCamId, setSelectedCamId] = useState(initialMedia.videoDeviceId);
  const [selectedSpeakerId, setSelectedSpeakerId] = useState('');

  // Connection & feedback state
  const [wsConnected, setWsConnected] = useState(false);
  const [wsRetryTick, setWsRetryTick] = useState(0);
  const [toast, setToast] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [unmutePromptFrom, setUnmutePromptFrom] = useState<string | null>(null);
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);

  // Media controls
  const [micOn, setMicOn] = useState(initialMedia.audioEnabled && !permissions.isMutedByHost);
  const [camOn, setCamOn] = useState(initialMedia.videoEnabled);
  const [screenOn, setScreenOn] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [quality, setQuality] = useState<VideoQualityPreset>(initialMedia.quality);
  const [isRecording, setIsRecording] = useState(Boolean(classroom.recording_active));
  const [activeRecId, setActiveRecId] = useState<number | null>(null);

  // Reactions & Timer
  const [showReactionBar, setShowReactionBar] = useState(false);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const [timer, setTimer] = useState<ClassroomTimerState>({
    mode: 'countdown',
    running: false,
    secondsRemaining: 300,
    startedAtMs: null,
    label: '',
  });
  const [displaySeconds, setDisplaySeconds] = useState(0);
  const [showTimerModal, setShowTimerModal] = useState(false);
  const [timerMinutesInput, setTimerMinutesInput] = useState(5);
  const [timerLabelInput, setTimerLabelInput] = useState('');

  // Room data
  const [participants, setParticipants] = useState<ClassroomParticipant[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<number[]>([]);
  const [messages, setMessages] = useState<ClassroomMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatRecipientId, setChatRecipientId] = useState<number | null>(null);

  // Q&A
  const [questions, setQuestions] = useState<ClassroomQuestion[]>([]);
  const [qaInput, setQaInput] = useState('');
  const [answeringId, setAnsweringId] = useState<number | null>(null);
  const [answerDraft, setAnswerDraft] = useState('');

  // Whiteboard state
  const [wbTitle, setWbTitle] = useState(`${classroom.title} — Board`);
  const [pages, setPages] = useState<WhiteboardPage[]>([
    { id: 'page-1', name: 'Page 1', background: 'plain', strokes: [] },
  ]);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [boardMode, setBoardMode] = useState<WhiteboardMode>('TEACHER_ONLY');
  const [presentationSync, setPresentationSync] = useState(true);
  const [wbLimits, setWbLimits] = useState<WhiteboardSchoolLimits | undefined>(undefined);
  const [lastSavedLabel, setLastSavedLabel] = useState('');
  const [remoteCursors, setRemoteCursors] = useState<Map<number, WhiteboardRemoteCursor>>(new Map());
  const pendingQueueRef = useRef<Array<Record<string, unknown>>>([]);

  // Polls, Materials, Recordings, Breakouts
  const [polls, setPolls] = useState<ClassroomPoll[]>([]);
  const [newPollTitle, setNewPollTitle] = useState('');
  const [newPollType, setNewPollType] = useState<'MCQ' | 'TRUE_FALSE' | 'SHORT_ANSWER'>('MCQ');
  const [newPollOptions, setNewPollOptions] = useState('Option A, Option B, Option C');
  const [newPollCorrect, setNewPollCorrect] = useState('');

  const [materials, setMaterials] = useState<ClassroomMaterial[]>([]);
  const [matTitle, setMatTitle] = useState('');
  const [matType, setMatType] = useState<ClassroomMaterial['material_type']>('PDF');
  const [matFile, setMatFile] = useState<File | null>(null);

  const [recordings, setRecordings] = useState<ClassroomRecording[]>([]);
  const [deviceRecorderOpen, setDeviceRecorderOpen] = useState(false);
  const [shareRecTarget, setShareRecTarget] = useState<ClassroomRecording | null>(null);
  const [breakouts, setBreakouts] = useState<BreakoutRoom[]>([]);
  const [newBreakoutName, setNewBreakoutName] = useState('');
  const [broadcastText, setBroadcastText] = useState('');

  const [remoteStreams, setRemoteStreams] = useState<RemoteStreamEntry[]>([]);
  const [livekitState, setLivekitState] = useState<'idle' | 'connecting' | 'connected' | 'failed'>('idle');
  const [classEndedOverlay, setClassEndedOverlay] = useState(false);
  const [endingClass, setEndingClass] = useState(false);
  const micOnRef = useRef(micOn);
  const camOnRef = useRef(camOn);
  useEffect(() => { micOnRef.current = micOn; }, [micOn]);
  useEffect(() => { camOnRef.current = camOn; }, [camOn]);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const livekitRoomRef = useRef<Room | null>(null);
  const peersRef = useRef<Map<number, RTCPeerConnection>>(new Map());
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recStartRef = useRef<number>(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 4500);
  }, []);

  // Derive effective whiteboard edit permission from boardMode + moderator + individual grant
  const effectiveCanEditWhiteboard =
    isModerator ||
    (boardMode === 'COLLABORATIVE'
      ? true
      : boardMode === 'READ_ONLY'
        ? false
        : permissions.canDrawWhiteboard);

  // Enumerate audio/video devices for in-room switcher
  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devs = await navigator.mediaDevices.enumerateDevices();
      setAudioInputs(devs.filter((d) => d.kind === 'audioinput'));
      setVideoInputs(devs.filter((d) => d.kind === 'videoinput'));
      setAudioOutputs(devs.filter((d) => d.kind === 'audiooutput'));
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (showDevices) void refreshDevices();
  }, [refreshDevices, showDevices]);

  // Shared classroom timer tick
  useEffect(() => {
    if (!timer.running || !timer.startedAtMs) {
      setDisplaySeconds(timer.secondsRemaining);
      return;
    }
    const tick = () => {
      const elapsed = Math.floor((Date.now() - (timer.startedAtMs || Date.now())) / 1000);
      if (timer.mode === 'stopwatch') {
        setDisplaySeconds(timer.secondsRemaining + elapsed);
      } else {
        setDisplaySeconds(Math.max(0, timer.secondsRemaining - elapsed));
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [timer]);

  const loadRoomData = useCallback(async () => {
    try {
      const [detail, wbRes, msgRes, qaRes, pollRes, matRes, recRes, boRes] = await Promise.all([
        apiJson<{ classroom: typeof classroom; participants: ClassroomParticipant[]; onlineUserIds: number[] }>(
          `/api/virtual-classrooms/${classroom.id}`
        ),
        apiJson<{
          whiteboard: {
            title?: string;
            board_mode?: WhiteboardMode;
            presentation_sync?: boolean;
            last_saved_at?: string;
            pages: WhiteboardPage[];
            active_page_index: number;
          };
          config?: WhiteboardSchoolLimits;
        }>(`/api/virtual-classrooms/${classroom.id}/whiteboard`),
        apiJson<{ messages: ClassroomMessage[] }>(`/api/virtual-classrooms/${classroom.id}/messages`),
        apiJson<{ questions: ClassroomQuestion[] }>(`/api/virtual-classrooms/${classroom.id}/qa`),
        apiJson<{ polls: ClassroomPoll[] }>(`/api/virtual-classrooms/${classroom.id}/polls`),
        apiJson<{ materials: ClassroomMaterial[] }>(`/api/virtual-classrooms/${classroom.id}/materials`),
        apiJson<{ recordings: ClassroomRecording[] }>(`/api/virtual-classrooms/${classroom.id}/recordings`),
        apiJson<{ breakouts: BreakoutRoom[] }>(`/api/virtual-classrooms/${classroom.id}/breakouts`),
      ]);
      setClassroom(detail.classroom);
      setParticipants(detail.participants);
      setOnlineUserIds(detail.onlineUserIds);
      const me = detail.participants.find((p) => p.user_id === currentUserId);
      if (me) {
        setAdmissionStatus(me.admission_status);
        setHandRaised(Boolean(me.hand_raised));
        if (me.role_in_room === 'TEACHER' || me.role_in_room === 'CO_TEACHER') setIsModerator(true);
        setPermissions((prev) => ({
          ...prev,
          canDrawWhiteboard: joinInfo.isModerator || me.role_in_room === 'CO_TEACHER' || Boolean(me.can_draw_whiteboard),
          isMutedByHost: Boolean(me.is_muted_by_host),
        }));
      }
      if (wbRes.whiteboard) {
        if (wbRes.whiteboard.title) setWbTitle(wbRes.whiteboard.title);
        if (wbRes.whiteboard.board_mode) setBoardMode(wbRes.whiteboard.board_mode);
        if (wbRes.whiteboard.presentation_sync !== undefined) setPresentationSync(Boolean(wbRes.whiteboard.presentation_sync));
        if (wbRes.whiteboard.last_saved_at) setLastSavedLabel(`Saved ${String(wbRes.whiteboard.last_saved_at).slice(11, 16)} UTC`);
        if (wbRes.whiteboard.pages?.length) {
          setPages(wbRes.whiteboard.pages);
          setActivePageIndex(wbRes.whiteboard.active_page_index || 0);
        }
      }
      if (wbRes.config) setWbLimits(wbRes.config);
      setMessages(msgRes.messages || []);
      setQuestions(qaRes.questions || []);
      setPolls(pollRes.polls || []);
      setMaterials(matRes.materials || []);
      setRecordings(recRes.recordings || []);
      setBreakouts(boRes.breakouts || []);
    } catch (err) {
      showToast((err as Error).message);
    }
  }, [classroom.id, currentUserId, joinInfo.isModerator, showToast]);

  useEffect(() => {
    void loadRoomData();
  }, [loadRoomData]);

  // Acquire / switch local media stream
  useEffect(() => {
    let active = true;
    async function initMedia() {
      if (!navigator.mediaDevices?.getUserMedia || joinInfo.mode === 'LIVEKIT') return;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: selectedMicId ? { deviceId: { exact: selectedMicId } } : true,
          video:
            quality !== 'AUDIO_ONLY'
              ? {
                  ...(selectedCamId ? { deviceId: { exact: selectedCamId } } : {}),
                  width: quality === 'LOW' ? { ideal: 320 } : quality === 'HD' ? { ideal: 1280 } : { ideal: 640 },
                }
              : false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        stream.getAudioTracks().forEach((t) => {
          t.enabled = micOn && !permissions.isMutedByHost;
        });
        stream.getVideoTracks().forEach((t) => {
          t.enabled = camOn && quality !== 'AUDIO_ONLY';
        });
        localStreamRef.current?.getTracks().forEach((t) => t.stop());
        localStreamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
        // Replace tracks on any active peers
        peersRef.current.forEach((pc) => {
          const aTrack = stream.getAudioTracks()[0];
          const vTrack = stream.getVideoTracks()[0];
          const aSender = pc.getSenders().find((s) => s.track?.kind === 'audio');
          const vSender = pc.getSenders().find((s) => s.track?.kind === 'video');
          if (aSender && aTrack) void aSender.replaceTrack(aTrack);
          if (vSender && vTrack) void vSender.replaceTrack(vTrack);
        });
      } catch {
        // User can continue participating with whiteboard, chat, Q&A, polls
      }
    }
    void initMedia();
    return () => {
      active = false;
    };
  }, [camOn, joinInfo.mode, micOn, permissions.isMutedByHost, quality, selectedCamId, selectedMicId]);

  useEffect(() => {
    return () => {
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Connect LiveKit SFU ONCE (do NOT depend on micOn/camOn or toggles will reconnect!)
  useEffect(() => {
    if (joinInfo.mode !== 'LIVEKIT' || !joinInfo.livekit || admissionStatus !== 'ADMITTED') return;
    let cancelled = false;
    setLivekitState('connecting');
    const room = new Room({ adaptiveStream: true, dynacast: true });
    livekitRoomRef.current = room;

    room.on(RoomEvent.TrackSubscribed, (track, pub, participant) => {
      if (track.kind !== Track.Kind.Video && track.kind !== Track.Kind.Audio) return;
      const ms = new MediaStream([track.mediaStreamTrack]);
      const key = `${participant.identity}-${pub.trackSid}`;
      setRemoteStreams((prev) => [
        ...prev.filter((e) => e.key !== key),
        {
          key,
          userId: Number(String(participant.identity).replace('user-', '')) || undefined,
          label: participant.name || participant.identity,
          stream: ms,
          isScreen: pub.source === Track.Source.ScreenShare,
        },
      ]);
    });

    room.on(RoomEvent.TrackUnsubscribed, (_track, pub, participant) => {
      const key = `${participant.identity}-${pub.trackSid}`;
      setRemoteStreams((prev) => prev.filter((e) => e.key !== key));
    });

    room.on(RoomEvent.Reconnecting, () => {
      if (!cancelled) setLivekitState('connecting');
    });
    room.on(RoomEvent.Reconnected, () => {
      if (!cancelled) setLivekitState('connected');
    });
    room.on(RoomEvent.Disconnected, () => {
      if (!cancelled) setLivekitState('failed');
    });

    room
      .connect(joinInfo.livekit.url, joinInfo.livekit.token)
      .then(async () => {
        if (cancelled) {
          room.disconnect();
          return;
        }
        setLivekitState('connected');
        try {
          await room.localParticipant.setMicrophoneEnabled(micOnRef.current);
        } catch (err) {
          showToast(`Microphone notice: ${(err as Error).message}`);
        }
        try {
          await room.localParticipant.setCameraEnabled(camOnRef.current);
          const camPub = room.localParticipant.getTrackPublication(Track.Source.Camera);
          if (camPub?.videoTrack?.mediaStreamTrack && localVideoRef.current) {
            localVideoRef.current.srcObject = new MediaStream([camPub.videoTrack.mediaStreamTrack]);
          }
        } catch (err) {
          showToast(`Camera notice: ${(err as Error).message}`);
        }
      })
      .catch((err) => {
        if (!cancelled) setLivekitState('failed');
        showToast(`LiveKit connection failed: ${(err as Error).message}`);
      });

    return () => {
      cancelled = true;
      room.disconnect();
      livekitRoomRef.current = null;
    };
  }, [admissionStatus, joinInfo.livekit, joinInfo.mode, showToast]);

  // Direct WebRTC Peer helper
  const getOrCreatePeer = useCallback(
    (peerUserId: number, peerName: string): RTCPeerConnection => {
      const existing = peersRef.current.get(peerUserId);
      if (existing) return existing;
      const pc = new RTCPeerConnection({ iceServers: joinInfo.iceServers });
      peersRef.current.set(peerUserId, pc);
      localStreamRef.current?.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current!);
      });
      pc.onicecandidate = (ev) => {
        if (ev.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({ type: 'webrtc:signal', toUserId: peerUserId, signal: { candidate: ev.candidate } })
          );
        }
      };
      pc.ontrack = (ev) => {
        const stream = ev.streams?.[0] || new MediaStream([ev.track]);
        const key = `rtc-${peerUserId}`;
        setRemoteStreams((prev) => [
          ...prev.filter((e) => e.key !== key),
          { key, userId: peerUserId, label: peerName, stream },
        ]);
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          peersRef.current.delete(peerUserId);
          setRemoteStreams((prev) => prev.filter((e) => e.userId !== peerUserId));
        }
      };
      return pc;
    },
    [joinInfo.iceServers]
  );

  // Helper to send WS messages with pending queue for offline resilience
  const sendWs = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
      return true;
    }
    if (payload.type && String(payload.type).startsWith('whiteboard:') && payload.type !== 'whiteboard:cursor') {
      pendingQueueRef.current = [...pendingQueueRef.current.slice(-120), payload];
    }
    return false;
  }, []);

  // WebSocket Room Connection
  useEffect(() => {
    const token = getAuthToken();
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}${joinInfo.wsPath}${token ? `&token=${encodeURIComponent(token)}` : ''}`;
    let closedByUser = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;

    function connect() {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        // Request authoritative whiteboard state on connect/reconnect, then flush queued edits
        ws.send(JSON.stringify({ type: 'whiteboard:sync:request' }));
        if (pendingQueueRef.current.length > 0) {
          const queue = [...pendingQueueRef.current];
          pendingQueueRef.current = [];
          for (const item of queue) {
            ws.send(JSON.stringify(item));
          }
        }
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ping' }));
        }, 25_000);
      };

      ws.onmessage = async (event) => {
        let data: Record<string, unknown>;
        try {
          data = JSON.parse(String(event.data));
        } catch {
          return;
        }
        const type = String(data.type || '');

        if (type === 'presence:sync') {
          setOnlineUserIds((data.onlineUserIds as number[]) || []);
          if (data.admissionStatus) setAdmissionStatus(data.admissionStatus as typeof admissionStatus);
        } else if (type === 'presence:joined') {
          setOnlineUserIds((data.onlineUserIds as number[]) || []);
          const joinedId = Number(data.userId || 0);
          const joinedName = String(data.userName || 'Participant');
          void loadRoomData();
          if (joinInfo.mode === 'WEBRTC_DIRECT' && joinedId && joinedId !== currentUserId && admissionStatus === 'ADMITTED') {
            const pc = getOrCreatePeer(joinedId, joinedName);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            ws.send(JSON.stringify({ type: 'webrtc:signal', toUserId: joinedId, signal: { sdp: pc.localDescription } }));
          }
        } else if (type === 'presence:left') {
          setOnlineUserIds((data.onlineUserIds as number[]) || []);
          const leftId = Number(data.userId || 0);
          const pc = peersRef.current.get(leftId);
          if (pc) {
            pc.close();
            peersRef.current.delete(leftId);
          }
          setRemoteStreams((prev) => prev.filter((e) => e.userId !== leftId));
          setRemoteCursors((prev) => {
            const next = new Map(prev);
            next.delete(leftId);
            return next;
          });
        } else if (type === 'webrtc:signal' && joinInfo.mode === 'WEBRTC_DIRECT') {
          const fromId = Number(data.fromUserId || 0);
          const fromName = String(data.fromUserName || 'Participant');
          const sig = data.signal as { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
          if (!fromId || !sig) return;
          const pc = getOrCreatePeer(fromId, fromName);
          if (sig.sdp) {
            await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
            if (sig.sdp.type === 'offer') {
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              ws.send(JSON.stringify({ type: 'webrtc:signal', toUserId: fromId, signal: { sdp: pc.localDescription } }));
            }
          } else if (sig.candidate) {
            try { await pc.addIceCandidate(new RTCIceCandidate(sig.candidate)); } catch { /* ignore */ }
          }
        } else if (type === 'hand:updated') {
          const uid = Number(data.userId);
          const raised = Boolean(data.handRaised);
          if (uid === currentUserId) setHandRaised(raised);
          setParticipants((prev) => prev.map((p) => (p.user_id === uid ? { ...p, hand_raised: raised ? 1 : 0 } : p)));
          if (raised && isModerator) showToast(`✋ ${String(data.userName || 'Student')} ${isFr ? 'lève la main' : 'raised hand'}`);
        } else if (type === 'reaction:received') {
          const entry: FloatingReaction = {
            id: String(data.id || Date.now()),
            emoji: String(data.emoji || '👍'),
            userName: String(data.userName || ''),
          };
          setFloatingReactions((prev) => [...prev.slice(-7), entry]);
          window.setTimeout(() => {
            setFloatingReactions((prev) => prev.filter((r) => r.id !== entry.id));
          }, 3200);
        } else if (type === 'timer:updated') {
          setTimer({
            mode: (data.mode as ClassroomTimerState['mode']) || 'countdown',
            running: Boolean(data.running),
            secondsRemaining: Number(data.secondsRemaining ?? 0),
            startedAtMs: data.startedAtMs ? Number(data.startedAtMs) : null,
            label: String(data.label || ''),
          });
        } else if (type === 'room:pinned') {
          setPinnedUserId(data.targetUserId ? Number(data.targetUserId) : null);
        } else if (type === 'media:request_unmute') {
          setUnmutePromptFrom(String(data.fromUserName || 'Your teacher'));
        } else if (type === 'chat:message' && data.message) {
          const m = data.message as ClassroomMessage;
          setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
        } else if (type === 'chat:deleted') {
          const msgId = Number(data.messageId);
          setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, is_deleted: 1, body: isFr ? 'Message supprimé.' : 'Message removed by host.' } : m)));
        } else if (type === 'qa:updated') {
          const qRes = await apiJson<{ questions: ClassroomQuestion[] }>(`/api/virtual-classrooms/${classroom.id}/qa`);
          setQuestions(qRes.questions || []);
        } else if (type === 'whiteboard:object:upsert') {
          const idx = Number(data.pageIndex ?? 0);
          const obj = data.object as WhiteboardStroke;
          if (obj?.id) {
            setPages((prev) =>
              prev.map((p, i) => {
                if (i !== idx) return p;
                const list = [...(p.strokes || [])];
                const ei = list.findIndex((o) => o.id === obj.id);
                if (ei >= 0) list[ei] = obj;
                else list.push(obj);
                return { ...p, strokes: list };
              })
            );
          }
        } else if (type === 'whiteboard:object:delete') {
          const idx = Number(data.pageIndex ?? 0);
          const ids = new Set((data.objectIds as string[]) || []);
          setPages((prev) => prev.map((p, i) => (i === idx ? { ...p, strokes: (p.strokes || []).filter((o) => !ids.has(o.id)) } : p)));
        } else if (type === 'whiteboard:batch') {
          const idx = Number(data.pageIndex ?? 0);
          const delSet = new Set((data.deleteIds as string[]) || []);
          const upserts = (data.upserts as WhiteboardStroke[]) || [];
          setPages((prev) =>
            prev.map((p, i) => {
              if (i !== idx) return p;
              let list = (p.strokes || []).filter((o) => !delSet.has(o.id));
              for (const obj of upserts) {
                const ei = list.findIndex((o) => o.id === obj.id);
                if (ei >= 0) list[ei] = obj;
                else list.push(obj);
              }
              return { ...p, strokes: list };
            })
          );
        } else if (type === 'whiteboard:stroke') {
          const idx = Number(data.pageIndex ?? 0);
          const stroke = data.stroke as WhiteboardStroke;
          setPages((prev) => prev.map((p, i) => (i === idx ? { ...p, strokes: [...(p.strokes || []), stroke] } : p)));
        } else if (type === 'whiteboard:clear') {
          const idx = Number(data.pageIndex ?? 0);
          setPages((prev) => prev.map((p, i) => (i === idx ? { ...p, strokes: [] } : p)));
        } else if (type === 'whiteboard:state') {
          if (Array.isArray(data.pages) && data.pages.length > 0) {
            setPages(data.pages as WhiteboardPage[]);
          }
          if (data.title) setWbTitle(String(data.title));
          if (data.boardMode) setBoardMode(data.boardMode as WhiteboardMode);
          if (data.presentationSync !== undefined) setPresentationSync(Boolean(data.presentationSync));
          if (data.presentationSync !== false || isModerator) {
            setActivePageIndex(Number(data.activePageIndex ?? 0));
          }
        } else if (type === 'whiteboard:mode') {
          if (data.boardMode) setBoardMode(data.boardMode as WhiteboardMode);
          if (data.presentationSync !== undefined) setPresentationSync(Boolean(data.presentationSync));
        } else if (type === 'whiteboard:cursor') {
          const uid = Number(data.userId || 0);
          if (uid && uid !== currentUserId) {
            setRemoteCursors((prev) => {
              const next = new Map(prev);
              next.set(uid, {
                userId: uid,
                userName: String(data.userName || 'User'),
                x: Number(data.x || 0),
                y: Number(data.y || 0),
                pageIndex: Number(data.pageIndex || 0),
                tool: String(data.tool || 'pen'),
                color: String(data.color || '#059669'),
                lastSeenMs: Date.now(),
              });
              return next;
            });
          }
        } else if (type === 'poll:updated' || type === 'poll:response') {
          const pRes = await apiJson<{ polls: ClassroomPoll[] }>(`/api/virtual-classrooms/${classroom.id}/polls`);
          setPolls(pRes.polls || []);
        } else if (type === 'material:added') {
          const mRes = await apiJson<{ materials: ClassroomMaterial[] }>(`/api/virtual-classrooms/${classroom.id}/materials`);
          setMaterials(mRes.materials || []);
        } else if (type === 'breakout:updated') {
          const bRes = await apiJson<{ breakouts: BreakoutRoom[] }>(`/api/virtual-classrooms/${classroom.id}/breakouts`);
          setBreakouts(bRes.breakouts || []);
          if (data.recalled) showToast(isFr ? 'Retour en salle principale.' : 'Teacher recalled everyone to the main room.');
        } else if (type === 'room:announcement') {
          setAnnouncement(`${String(data.from || 'Teacher')}: ${String(data.message || '')}`);
        } else if (type === 'room:recording') {
          setIsRecording(Boolean(data.active));
        } else if (type === 'recording:shared') {
          showToast(isFr ? 'Un nouvel enregistrement de cours est disponible.' : 'A new class recording is available.');
          void apiJson<{ recordings: ClassroomRecording[] }>(`/api/virtual-classrooms/${classroom.id}/recordings`)
            .then((r) => setRecordings(r.recordings || []))
            .catch(() => {});
        } else if (type === 'room:status') {
          const st = String(data.status || '');
          setClassroom((prev) => ({ ...prev, status: st as typeof prev.status }));
          if (st === 'ENDED' || st === 'CANCELLED') {
            livekitRoomRef.current?.disconnect();
            livekitRoomRef.current = null;
            localStreamRef.current?.getTracks().forEach((t) => t.stop());
            screenStreamRef.current?.getTracks().forEach((t) => t.stop());
            setClassEndedOverlay(true);
            showToast(isFr ? 'Le cours est terminé.' : 'This class has ended.');
          }
        } else if (type === 'room:kicked') {
          showToast(String(data.reason || 'Removed from classroom.'));
          onExit();
        } else if (type === 'moderation:updated') {
          if (data.classroom) setClassroom(data.classroom as typeof classroom);
          if (Array.isArray(data.participants)) {
            const list = data.participants as ClassroomParticipant[];
            setParticipants(list);
            const me = list.find((p) => p.user_id === currentUserId);
            if (me) {
              setAdmissionStatus(me.admission_status);
              const nextIsMod = joinInfo.isModerator || me.role_in_room === 'TEACHER' || me.role_in_room === 'CO_TEACHER';
              setIsModerator(nextIsMod);
              setPermissions((prev) => ({
                ...prev,
                canDrawWhiteboard: nextIsMod || Boolean(me.can_draw_whiteboard),
                isMutedByHost: Boolean(me.is_muted_by_host),
              }));
              if (me.is_muted_by_host && !nextIsMod) {
                setMicOn(false);
                localStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = false; });
              }
            }
          }
        } else if (type === 'error' && data.error) {
          showToast(String(data.error));
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (pingTimer) window.clearInterval(pingTimer);
        if (!closedByUser) reconnectTimer = window.setTimeout(connect, 3000);
      };
    }

    connect();
    const peersSnapshot = peersRef.current;
    return () => {
      closedByUser = true;
      if (pingTimer) window.clearInterval(pingTimer);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      peersSnapshot.forEach((pc) => pc.close());
      peersSnapshot.clear();
    };
  }, [admissionStatus, classroom.id, currentUserId, getOrCreatePeer, isFr, isModerator, joinInfo.isModerator, joinInfo.mode, joinInfo.wsPath, loadRoomData, onExit, showToast, wsRetryTick]);

  // Actions
  const toggleMic = async () => {
    if (!isModerator && (permissions.isMutedByHost || !classroom.student_mic_allowed)) {
      showToast(isFr ? 'Micro désactivé par l’enseignant.' : 'Microphone is muted by the teacher.');
      return;
    }
    const next = !micOn;
    try {
      if (livekitRoomRef.current) {
        await livekitRoomRef.current.localParticipant.setMicrophoneEnabled(next);
      }
      localStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = next; });
      setMicOn(next);
    } catch (err) {
      showToast((err as Error).message || 'Could not toggle microphone.');
    }
  };

  const toggleCam = async () => {
    if (!isModerator && !classroom.student_cam_allowed) {
      showToast(isFr ? 'Caméra désactivée par l’enseignant.' : 'Camera is disabled by the teacher.');
      return;
    }
    const next = !camOn;
    try {
      if (livekitRoomRef.current) {
        await livekitRoomRef.current.localParticipant.setCameraEnabled(next);
        const camPub = livekitRoomRef.current.localParticipant.getTrackPublication(Track.Source.Camera);
        if (next && camPub?.videoTrack?.mediaStreamTrack && localVideoRef.current) {
          localVideoRef.current.srcObject = new MediaStream([camPub.videoTrack.mediaStreamTrack]);
        } else if (!next && localVideoRef.current && !localStreamRef.current) {
          localVideoRef.current.srcObject = null;
        }
      }
      localStreamRef.current?.getVideoTracks().forEach((t) => { t.enabled = next; });
      setCamOn(next);
    } catch (err) {
      showToast((err as Error).message || 'Could not toggle camera.');
    }
  };

  const toggleScreenShare = async () => {
    if (!isModerator && !permissions.canShareScreen && !classroom.student_screen_allowed) {
      showToast(isFr ? 'Partage d’écran réservé à l’enseignant.' : 'Screen sharing is reserved for the teacher.');
      return;
    }
    if (livekitRoomRef.current) {
      const next = !screenOn;
      try {
        await livekitRoomRef.current.localParticipant.setScreenShareEnabled(next);
        setScreenOn(next);
        if (next) setLayoutMode('PRESENTATION');
      } catch (err) { showToast((err as Error).message); }
      return;
    }
    if (screenOn) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      setScreenOn(false);
      setRemoteStreams((prev) => prev.filter((e) => e.key !== 'local-screen'));
      return;
    }
    try {
      const disp = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      screenStreamRef.current = disp;
      setScreenOn(true);
      setLayoutMode('PRESENTATION');
      setRemoteStreams((prev) => [
        ...prev.filter((e) => e.key !== 'local-screen'),
        { key: 'local-screen', label: `${currentUserName} (Screen)`, stream: disp, isScreen: true },
      ]);
      const vTrack = disp.getVideoTracks()[0];
      peersRef.current.forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender && vTrack) void sender.replaceTrack(vTrack);
      });
      vTrack.onended = () => {
        setScreenOn(false);
        setRemoteStreams((prev) => prev.filter((e) => e.key !== 'local-screen'));
        const camTrack = localStreamRef.current?.getVideoTracks()[0];
        if (camTrack) {
          peersRef.current.forEach((pc) => {
            const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
            if (sender) void sender.replaceTrack(camTrack);
          });
        }
      };
    } catch (err) { showToast((err as Error).message); }
  };

  const toggleHand = () => {
    const next = !handRaised;
    setHandRaised(next);
    sendWs({ type: 'hand:toggle', raised: next });
  };

  const sendReaction = (emoji: string) => {
    sendWs({ type: 'reaction:send', emoji });
    setShowReactionBar(false);
  };

  const startTimer = (mode: ClassroomTimerState['mode'], seconds: number, label: string) => {
    sendWs({ type: 'timer:update', mode, running: true, secondsRemaining: seconds, label });
    setShowTimerModal(false);
  };

  const stopTimer = () => {
    sendWs({ type: 'timer:update', mode: timer.mode, running: false, secondsRemaining: 0, label: '' });
  };

  const toggleRecording = async () => {
    if (!permissions.canRecord) return;
    if (isRecording) {
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
        await apiJson(`/api/virtual-classrooms/${classroom.id}/recordings/stop`, {
          method: 'POST',
          body: JSON.stringify({ recording_id: activeRecId }),
        });
        setIsRecording(false);
        showToast(isFr ? 'Enregistrement arrêté.' : 'Recording stopped.');
      } catch (err) {
        showToast((err as Error).message || 'Could not stop recording.');
      }
      return;
    }
    try {
      const startRes = await apiJson<{ recording: { id: number }; mode: string }>(
        `/api/virtual-classrooms/${classroom.id}/recordings/start`,
        { method: 'POST', body: JSON.stringify({ title: `${classroom.title} - ${new Date().toLocaleDateString()}` }) }
      );
      setActiveRecId(startRes.recording.id);
      setIsRecording(true);
      if (startRes.mode === 'BROWSER_RECORDER' && localStreamRef.current) {
        recordedChunksRef.current = [];
        recStartRef.current = Date.now();
        const streamToRecord = screenStreamRef.current || localStreamRef.current;
        const recorder = new MediaRecorder(streamToRecord, {
          mimeType: MediaRecorder.isTypeSupported('video/webm') ? 'video/webm' : undefined,
        });
        mediaRecorderRef.current = recorder;
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
        };
        recorder.onstop = async () => {
          if (!recordedChunksRef.current.length) return;
          const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
          const fd = new FormData();
          fd.append('file', blob, `class-${classroom.id}-${Date.now()}.webm`);
          fd.append('recording_id', String(startRes.recording.id));
          fd.append('duration_seconds', String(Math.max(1, Math.round((Date.now() - recStartRef.current) / 1000))));
          try {
            await apiFormData(`/api/virtual-classrooms/${classroom.id}/recordings/upload`, fd);
            const r = await apiJson<{ recordings: ClassroomRecording[] }>(`/api/virtual-classrooms/${classroom.id}/recordings`);
            setRecordings(r.recordings || []);
            showToast(isFr ? 'Enregistrement sauvegardé.' : 'Recording uploaded and saved.');
          } catch (err) { showToast((err as Error).message); }
        };
        recorder.start(1000);
      }
      showToast(isFr ? 'Enregistrement démarré.' : 'Recording started.');
    } catch (err) { showToast((err as Error).message); }
  };

  const sendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    setChatInput('');
    try {
      if (!sendWs({ type: 'chat:send', body: text, recipientUserId: chatRecipientId })) {
        const res = await apiJson<{ message: ClassroomMessage }>(`/api/virtual-classrooms/${classroom.id}/messages`, {
          method: 'POST',
          body: JSON.stringify({ body: text, recipient_user_id: chatRecipientId }),
        });
        setMessages((prev) => [...prev, res.message]);
      }
    } catch (err) {
      setChatInput(text);
      showToast((err as Error).message || 'Failed to send message.');
    }
  };

  const handleAskQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = qaInput.trim();
    if (!text) return;
    try {
      await apiJson(`/api/virtual-classrooms/${classroom.id}/qa`, {
        method: 'POST',
        body: JSON.stringify({ question_text: text }),
      });
      setQaInput('');
      const qRes = await apiJson<{ questions: ClassroomQuestion[] }>(`/api/virtual-classrooms/${classroom.id}/qa`);
      setQuestions(qRes.questions || []);
    } catch (err) {
      showToast((err as Error).message || 'Failed to submit question.');
    }
  };

  const runModeration = async (action: string, extra?: Record<string, unknown>) => {
    try {
      await apiJson(`/api/virtual-classrooms/${classroom.id}/moderation`, {
        method: 'POST',
        body: JSON.stringify({ action, ...(extra ?? {}) }),
      });
      void loadRoomData();
    } catch (err) { showToast((err as Error).message); }
  };

  // Whiteboard delta handlers
  const handleWbObjectUpsert = useCallback(
    (pageIdx: number, obj: WhiteboardStroke) => {
      setPages((prev) =>
        prev.map((p, i) => {
          if (i !== pageIdx) return p;
          const list = [...(p.strokes || [])];
          const ei = list.findIndex((o) => o.id === obj.id);
          if (ei >= 0) list[ei] = obj;
          else list.push(obj);
          return { ...p, strokes: list };
        })
      );
      if (!sendWs({ type: 'whiteboard:object:upsert', pageIndex: pageIdx, object: obj })) {
        void apiJson(`/api/virtual-classrooms/${classroom.id}/whiteboard/stroke`, {
          method: 'POST',
          body: JSON.stringify({ pageIndex: pageIdx, stroke: obj }),
        }).catch(() => {});
      }
      setLastSavedLabel(`Synced ${new Date().toISOString().slice(11, 16)} UTC`);
    },
    [classroom.id, sendWs]
  );

  const handleWbObjectDelete = useCallback(
    (pageIdx: number, ids: string[]) => {
      const idSet = new Set(ids);
      setPages((prev) =>
        prev.map((p, i) => (i === pageIdx ? { ...p, strokes: (p.strokes || []).filter((o) => !idSet.has(o.id)) } : p))
      );
      sendWs({ type: 'whiteboard:object:delete', pageIndex: pageIdx, objectIds: ids });
    },
    [sendWs]
  );

  const handleWbClearPage = useCallback(
    (pageIdx: number) => {
      setPages((prev) => prev.map((p, i) => (i === pageIdx ? { ...p, strokes: [] } : p)));
      sendWs({ type: 'whiteboard:clear', pageIndex: pageIdx });
    },
    [sendWs]
  );

  const handleWbPagesSync = useCallback(
    (nextPages: WhiteboardPage[], activeIdx: number) => {
      setPages(nextPages);
      setActivePageIndex(activeIdx);
      sendWs({ type: 'whiteboard:pages:sync', pages: nextPages, activePageIndex: activeIdx });
    },
    [sendWs]
  );

  const handleSaveFullBoard = useCallback(
    async (nextPages: WhiteboardPage[], idx: number, opts?: { saveSnapshot?: boolean; label?: string }) => {
      setPages(nextPages);
      setActivePageIndex(idx);
      const res = await apiJson<{ last_saved_at?: string }>(`/api/virtual-classrooms/${classroom.id}/whiteboard`, {
        method: 'PUT',
        body: JSON.stringify({
          title: wbTitle,
          pages: nextPages,
          activePageIndex: idx,
          saveSnapshot: Boolean(opts?.saveSnapshot),
          snapshotLabel: opts?.label,
        }),
      });
      if (res.last_saved_at) {
        setLastSavedLabel(`Saved ${String(res.last_saved_at).slice(11, 16)} UTC`);
      }
    },
    [classroom.id, wbTitle]
  );

  const handleWbCursorMove = useCallback(
    (x: number, y: number, pageIndex: number, tool: string, color: string) => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'whiteboard:cursor', x, y, pageIndex, tool, color }));
      }
    },
    []
  );

  const handleWbModeChange = useCallback(
    (nextMode: WhiteboardMode, sync: boolean) => {
      setBoardMode(nextMode);
      setPresentationSync(sync);
      sendWs({ type: 'whiteboard:mode', boardMode: nextMode, presentationSync: sync });
    },
    [sendWs]
  );

  const handleWbTitleUpdate = useCallback(
    async (title: string) => {
      setWbTitle(title);
      await apiJson(`/api/virtual-classrooms/${classroom.id}/whiteboard/meta`, {
        method: 'PATCH',
        body: JSON.stringify({ title }),
      });
    },
    [classroom.id]
  );

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPollTitle.trim()) return;
    const options = newPollType === 'TRUE_FALSE' ? ['True', 'False'] : newPollOptions.split(',').map((s) => s.trim()).filter(Boolean);
    await apiJson(`/api/virtual-classrooms/${classroom.id}/polls`, {
      method: 'POST',
      body: JSON.stringify({ title: newPollTitle.trim(), poll_type: newPollType, options, correct_answer: newPollCorrect.trim() }),
    });
    setNewPollTitle('');
    setNewPollCorrect('');
    const pRes = await apiJson<{ polls: ClassroomPoll[] }>(`/api/virtual-classrooms/${classroom.id}/polls`);
    setPolls(pRes.polls || []);
  };

  const handleUploadMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matTitle.trim()) return;
    const fd = new FormData();
    fd.append('title', matTitle.trim());
    fd.append('material_type', matType);
    if (matFile) fd.append('file', matFile);
    await apiFormData(`/api/virtual-classrooms/${classroom.id}/materials`, fd);
    setMatTitle('');
    setMatFile(null);
    const mRes = await apiJson<{ materials: ClassroomMaterial[] }>(`/api/virtual-classrooms/${classroom.id}/materials`);
    setMaterials(mRes.materials || []);
  };

  const handleCreateBreakout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBreakoutName.trim()) return;
    await apiJson(`/api/virtual-classrooms/${classroom.id}/breakouts`, {
      method: 'POST',
      body: JSON.stringify({ name: newBreakoutName.trim(), duration_minutes: 15 }),
    });
    setNewBreakoutName('');
    const bRes = await apiJson<{ breakouts: BreakoutRoom[] }>(`/api/virtual-classrooms/${classroom.id}/breakouts`);
    setBreakouts(bRes.breakouts || []);
  };

  const waitingUsers = participants.filter((p) => p.admission_status === 'WAITING');
  const raisedHands = participants.filter((p) => p.hand_raised === 1);
  const openQuestionsCount = questions.filter((q) => q.status === 'OPEN').length;

  const pinnedEntry =
    remoteStreams.find((e) => e.isScreen) ||
    (pinnedUserId ? remoteStreams.find((e) => e.userId === pinnedUserId) : null) ||
    remoteStreams[0] ||
    null;

  if (admissionStatus === 'WAITING' && !isModerator) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950 text-white p-6 text-center">
        <div className="max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-8 shadow-2xl space-y-4">
          <Shield className="w-12 h-12 mx-auto text-emerald-400" />
          <h2 className="text-xl font-bold">{isFr ? 'Salle d’attente' : 'Waiting Room'}</h2>
          <p className="text-sm text-slate-300">
            {isFr
              ? `En attente que l’enseignant vous admette dans « ${classroom.title} ».`
              : `Please wait for your teacher to admit you into "${classroom.title}".`}
          </p>
          <button type="button" onClick={onExit} className="mt-2 px-5 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-sm font-semibold">
            {isFr ? 'Quitter' : 'Leave'}
          </button>
        </div>
      </div>
    );
  }

  const rootClasses = `fixed inset-0 z-50 flex flex-col ${
    highContrast ? 'bg-black text-yellow-50' : 'bg-slate-950 text-slate-100'
  } ${largeText ? 'text-[15px]' : ''}`;

  const showVideoPanel = layoutMode !== 'FULLSCREEN_WHITEBOARD';
  const showWhiteboardMain = layoutMode === 'FULLSCREEN_WHITEBOARD' || layoutMode === 'SPLIT_SCREEN';
  const showSideDrawer = sideOpen && layoutMode !== 'FULLSCREEN_WHITEBOARD';

  const whiteboardElement = (
    <div className="flex-1 min-h-0 h-full text-slate-900">
      <CollaborativeWhiteboard
        classroomId={classroom.id}
        boardTitle={wbTitle}
        pages={pages}
        activePageIndex={activePageIndex}
        boardMode={boardMode}
        presentationSync={presentationSync}
        canEdit={effectiveCanEditWhiteboard}
        isModerator={isModerator}
        language={language}
        remoteCursors={Array.from(remoteCursors.values())}
        schoolLimits={wbLimits}
        lastSavedLabel={lastSavedLabel}
        onObjectUpsert={handleWbObjectUpsert}
        onObjectDelete={handleWbObjectDelete}
        onClearPage={handleWbClearPage}
        onPagesSync={handleWbPagesSync}
        onSaveFullBoard={handleSaveFullBoard}
        onCursorMove={handleWbCursorMove}
        onChangeBoardMode={handleWbModeChange}
        onUpdateTitle={(t) => void handleWbTitleUpdate(t)}
      />
    </div>
  );

  const localTile = (compact = false) => (
    <div className={`relative rounded-xl bg-slate-900 overflow-hidden border border-slate-700 ${compact ? 'aspect-video min-h-[100px]' : 'h-full min-h-[200px]'}`}>
      <video ref={localVideoRef} autoPlay muted playsInline className="h-full w-full object-cover scale-x-[-1]" />
      {!camOn && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900 text-slate-300">
          <div className="w-12 h-12 rounded-full bg-emerald-700 text-white text-xl font-bold flex items-center justify-center">
            {currentUserName.slice(0, 1).toUpperCase()}
          </div>
          <p className="mt-1.5 text-xs font-semibold">{currentUserName} ({isFr ? 'Vous' : 'You'})</p>
        </div>
      )}
      <div className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-md bg-slate-950/75 px-2 py-0.5 text-[11px] font-semibold text-white">
        {currentUserName}
        {!micOn && <MicOff className="w-3 h-3 text-red-400" />}
        {handRaised && <span className="text-amber-300">✋</span>}
      </div>
    </div>
  );

  return (
    <div className={rootClasses}>
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-3 py-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold ${
            classroom.status === 'LIVE'
              ? 'bg-red-600 text-white'
              : classroom.status === 'PAUSED'
                ? 'bg-amber-600 text-white'
                : classroom.status === 'SCHEDULED'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-600 text-white'
          }`}>
            {classroom.status === 'LIVE' && <Radio className="w-3 h-3 animate-pulse" />}
            {classroom.status}
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold truncate max-w-[260px]">{classroom.title}</h2>
            <p className="text-[10px] text-slate-400 truncate">
              {classroom.class_name || level} {classroom.subject_name ? `· ${classroom.subject_name}` : ''} · {onlineUserIds.length} {isFr ? 'en ligne' : 'online'} ·{' '}
              {joinInfo.mode === 'LIVEKIT'
                ? `LiveKit SFU${livekitState === 'connected' ? ' (Connected)' : livekitState === 'connecting' ? ' (Connecting…)' : livekitState === 'failed' ? ' (Disconnected)' : ''}`
                : 'Direct WebRTC'}
            </p>
          </div>
        </div>

        {/* 6 Classroom Viewing Mode Switcher */}
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-800 p-0.5 text-[11px]">
          {(
            [
              { id: 'FULL_CLASSROOM', label: isFr ? 'Classe' : 'Classroom', icon: <Monitor className="w-3.5 h-3.5" /> },
              { id: 'FULLSCREEN_WHITEBOARD', label: isFr ? 'Tableau XXL' : 'Full Board', icon: <PenTool className="w-3.5 h-3.5" /> },
              { id: 'SPLIT_SCREEN', label: isFr ? 'Partagé' : 'Split', icon: <LayoutPanelLeft className="w-3.5 h-3.5" /> },
              { id: 'PRESENTATION', label: isFr ? 'Présentation' : 'Present', icon: <MonitorUp className="w-3.5 h-3.5" /> },
              { id: 'SPEAKER', label: isFr ? 'Intervenant' : 'Speaker', icon: <Video className="w-3.5 h-3.5" /> },
              { id: 'GRID', label: isFr ? 'Grille' : 'Grid', icon: <Grid className="w-3.5 h-3.5" /> },
            ] as Array<{ id: ClassroomLayoutMode; label: string; icon: React.ReactNode }>
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setLayoutMode(m.id)}
              className={`flex items-center gap-1 px-2 py-1 rounded-md font-semibold transition ${
                layoutMode === m.id ? 'bg-emerald-700 text-white' : 'text-slate-300 hover:bg-slate-700'
              }`}
              title={m.label}
            >
              {m.icon} <span className="hidden xl:inline">{m.label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 relative">
          {/* Active Timer Pill */}
          {(timer.running || timer.label) && (
            <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold ${timer.mode === 'break' ? 'bg-amber-500 text-slate-950' : 'bg-blue-700 text-white'}`}>
              <Clock className="w-3.5 h-3.5" />
              <span>{timer.label ? `${timer.label}: ` : ''}{formatClock(displaySeconds)}</span>
              {isModerator && (
                <button type="button" onClick={stopTimer} className="ml-1 hover:opacity-75"><X className="w-3 h-3" /></button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => { wsRef.current?.close(); setWsRetryTick((t) => t + 1); }}
            className={`text-[10px] font-semibold px-2 py-1 rounded flex items-center gap-1 ${
              wsConnected ? 'bg-emerald-900/60 text-emerald-300' : 'bg-amber-900/60 text-amber-300'
            }`}
            title="Click to reconnect"
          >
            <RefreshCw className={`w-3 h-3 ${!wsConnected && !reducedMotion ? 'animate-spin' : ''}`} />
            {wsConnected ? (isFr ? 'Connecté' : 'Connected') : (isFr ? 'Reconnexion' : 'Reconnect')}
          </button>

          {isRecording && (
            <span className={`text-[10px] font-bold px-2 py-1 rounded bg-red-600 text-white ${reducedMotion ? '' : 'animate-pulse'}`}>
              REC
            </span>
          )}

          {isModerator && (
            <button type="button" onClick={() => setShowTimerModal((v) => !v)} className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700" title="Classroom Timer / Break Notice">
              <Clock className="w-4 h-4" />
            </button>
          )}
          <button type="button" onClick={() => setShowA11y((v) => !v)} className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700" title="Accessibility">
            <Accessibility className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => setShowDevices((v) => !v)} className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700" title="Audio/Video Devices">
            <Settings className="w-4 h-4" />
          </button>
          {layoutMode !== 'FULLSCREEN_WHITEBOARD' && (
            <button type="button" onClick={() => setSideOpen((v) => !v)} className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700" title="Toggle Side Panel">
              {sideOpen ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
            </button>
          )}
          <button type="button" onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})} className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700" title="Browser Fullscreen">
            <Maximize2 className="w-4 h-4" />
          </button>

          {/* Timer Popover */}
          {showTimerModal && isModerator && (
            <div className="absolute right-0 top-10 z-50 w-64 rounded-xl bg-slate-900 border border-slate-700 p-3 shadow-2xl space-y-2 text-xs">
              <p className="font-bold text-white">Shared Timer / Break</p>
              <input value={timerLabelInput} onChange={(e) => setTimerLabelInput(e.target.value)} placeholder="Label (e.g. Exercise / Break)" className="w-full rounded bg-slate-800 border border-slate-700 px-2 py-1" />
              <div className="flex items-center gap-2">
                <input type="number" min={1} max={120} value={timerMinutesInput} onChange={(e) => setTimerMinutesInput(Number(e.target.value))} className="w-20 rounded bg-slate-800 border border-slate-700 px-2 py-1" />
                <span className="text-slate-400">minutes</span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <button type="button" onClick={() => startTimer('countdown', timerMinutesInput * 60, timerLabelInput || 'Timer')} className="py-1.5 rounded bg-blue-700 text-white font-semibold">Timer</button>
                <button type="button" onClick={() => startTimer('break', timerMinutesInput * 60, timerLabelInput || 'Break')} className="py-1.5 rounded bg-amber-600 text-white font-semibold">Break</button>
                <button type="button" onClick={() => startTimer('stopwatch', 0, timerLabelInput || 'Elapsed')} className="py-1.5 rounded bg-emerald-700 text-white font-semibold">Watch</button>
              </div>
            </div>
          )}

          {/* Accessibility Popover */}
          {showA11y && (
            <div className="absolute right-0 top-10 z-50 w-56 rounded-xl bg-slate-900 border border-slate-700 p-3 shadow-2xl space-y-2 text-xs">
              <p className="font-bold text-white">Accessibility</p>
              <label className="flex items-center justify-between"><span>High Contrast</span><input type="checkbox" checked={highContrast} onChange={(e) => setHighContrast(e.target.checked)} /></label>
              <label className="flex items-center justify-between"><span>Larger Text</span><input type="checkbox" checked={largeText} onChange={(e) => setLargeText(e.target.checked)} /></label>
              <label className="flex items-center justify-between"><span>Reduced Motion</span><input type="checkbox" checked={reducedMotion} onChange={(e) => setReducedMotion(e.target.checked)} /></label>
            </div>
          )}

          {/* Devices Popover */}
          {showDevices && (
            <div className="absolute right-0 top-10 z-50 w-72 rounded-xl bg-slate-900 border border-slate-700 p-3 shadow-2xl space-y-2.5 text-xs">
              <p className="font-bold text-white">Audio & Video Devices</p>
              <div>
                <label className="block text-[10px] text-slate-400 mb-0.5">Microphone</label>
                <select value={selectedMicId} onChange={(e) => setSelectedMicId(e.target.value)} className="w-full rounded bg-slate-800 border border-slate-700 px-2 py-1">
                  <option value="">Default Microphone</option>
                  {audioInputs.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Mic'}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-0.5">Camera</label>
                <select value={selectedCamId} onChange={(e) => setSelectedCamId(e.target.value)} className="w-full rounded bg-slate-800 border border-slate-700 px-2 py-1">
                  <option value="">Default Camera</option>
                  {videoInputs.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Camera'}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-0.5">Speaker Output</label>
                <select value={selectedSpeakerId} onChange={(e) => setSelectedSpeakerId(e.target.value)} className="w-full rounded bg-slate-800 border border-slate-700 px-2 py-1">
                  <option value="">System Default Speaker</option>
                  {audioOutputs.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Speaker'}</option>)}
                </select>
              </div>
              <button type="button" onClick={() => setShowDevices(false)} className="w-full py-1 rounded bg-emerald-700 text-white font-semibold">Done</button>
            </div>
          )}
        </div>
      </div>

      {/* Banners */}
      {isModerator && waitingUsers.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-900/60 border-b border-amber-700 px-4 py-1.5 text-xs text-amber-100">
          <span>{waitingUsers.length} {isFr ? 'élève(s) en salle d’attente' : 'participant(s) waiting to join'}</span>
          <button type="button" onClick={() => void runModeration('ADMIT_ALL')} className="rounded-md bg-amber-500 hover:bg-amber-400 px-3 py-1 font-bold text-slate-950">
            {isFr ? 'Tout admettre' : 'Admit All'}
          </button>
        </div>
      )}

      {unmutePromptFrom && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-900/80 border-b border-emerald-600 px-4 py-2 text-xs text-emerald-50">
          <span>{unmutePromptFrom} {isFr ? 'vous invite à activer votre micro.' : 'is asking you to unmute your microphone.'}</span>
          <div className="flex gap-2">
            <button type="button" onClick={() => { setUnmutePromptFrom(null); void toggleMic(); }} className="px-3 py-1 rounded bg-emerald-500 text-slate-950 font-bold">
              {isFr ? 'Activer micro' : 'Unmute Now'}
            </button>
            <button type="button" onClick={() => setUnmutePromptFrom(null)} className="px-3 py-1 rounded bg-slate-700">
              {isFr ? 'Plus tard' : 'Stay Muted'}
            </button>
          </div>
        </div>
      )}

      {announcement && (
        <div className="flex items-center justify-between bg-blue-900/70 border-b border-blue-700 px-4 py-1.5 text-xs text-blue-100">
          <span>{announcement}</span>
          <button type="button" onClick={() => setAnnouncement('')} className="underline">Dismiss</button>
        </div>
      )}

      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[60] rounded-lg bg-slate-900 border border-emerald-500/60 px-4 py-2 text-xs font-semibold text-white shadow-xl">
          {toast}
        </div>
      )}

      {/* Floating Emoji Reactions */}
      {floatingReactions.length > 0 && (
        <div className="fixed bottom-24 left-6 z-[60] flex flex-col gap-1 pointer-events-none">
          {floatingReactions.map((r) => (
            <div key={r.id} className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/90 border border-slate-700 px-3 py-1 text-sm shadow-xl">
              <span>{r.emoji}</span>
              <span className="text-[11px] font-semibold text-slate-200">{r.userName}</span>
            </div>
          ))}
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        <div className="flex-1 min-h-0 p-2 flex flex-col gap-2">
          {showWhiteboardMain ? (
            layoutMode === 'FULLSCREEN_WHITEBOARD' ? (
              whiteboardElement
            ) : (
              // SPLIT_SCREEN: Spacious whiteboard + live video strip
              <div className="flex-1 flex flex-col xl:flex-row gap-2 min-h-0">
                <div className="flex-[3] min-h-[340px] flex flex-col">{whiteboardElement}</div>
                <div className="xl:w-[260px] flex xl:flex-col gap-2 overflow-auto max-h-[160px] xl:max-h-none">
                  {localTile(true)}
                  {remoteStreams.map((entry) => (
                    <RemoteVideoTile
                      key={entry.key}
                      entry={entry}
                      compact
                      sinkId={selectedSpeakerId}
                      pinned={pinnedUserId === entry.userId}
                      onPin={isModerator && entry.userId ? () => void runModeration('PIN_VIDEO', { target_user_id: pinnedUserId === entry.userId ? null : entry.userId }) : undefined}
                    />
                  ))}
                </div>
              </div>
            )
          ) : layoutMode === 'PRESENTATION' || layoutMode === 'SPEAKER' ? (
            <div className="flex-1 flex flex-col gap-2 min-h-0">
              <div className="flex-1 min-h-[240px]">
                {pinnedEntry ? (
                  <RemoteVideoTile
                    entry={pinnedEntry}
                    sinkId={selectedSpeakerId}
                    pinned
                    onPin={isModerator && pinnedEntry.userId ? () => void runModeration('PIN_VIDEO', { target_user_id: null }) : undefined}
                  />
                ) : (
                  localTile(false)
                )}
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1 h-[120px] shrink-0">
                {pinnedEntry && localTile(true)}
                {remoteStreams
                  .filter((e) => e.key !== pinnedEntry?.key)
                  .map((entry) => (
                    <RemoteVideoTile
                      key={entry.key}
                      entry={entry}
                      compact
                      sinkId={selectedSpeakerId}
                      onPin={isModerator && entry.userId ? () => void runModeration('PIN_VIDEO', { target_user_id: entry.userId }) : undefined}
                    />
                  ))}
              </div>
            </div>
          ) : (
            // FULL_CLASSROOM or GRID
            <div
              className={`flex-1 grid gap-2.5 min-h-0 overflow-y-auto ${
                remoteStreams.length === 0
                  ? 'grid-cols-1'
                  : layoutMode === 'GRID'
                    ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3'
                    : remoteStreams.length <= 1
                      ? 'grid-cols-1 md:grid-cols-2'
                      : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
              }`}
            >
              {localTile(false)}
              {remoteStreams.map((entry) => (
                <RemoteVideoTile
                  key={entry.key}
                  entry={entry}
                  sinkId={selectedSpeakerId}
                  pinned={pinnedUserId === entry.userId}
                  onPin={isModerator && entry.userId ? () => void runModeration('PIN_VIDEO', { target_user_id: pinnedUserId === entry.userId ? null : entry.userId }) : undefined}
                />
              ))}
            </div>
          )}
        </div>

        {/* Collapsible Side Drawer */}
        {showSideDrawer && showVideoPanel && (
          <div className="w-full lg:w-[340px] border-t lg:border-t-0 lg:border-l border-slate-800 bg-slate-900 flex flex-col min-h-[240px] max-h-[45vh] lg:max-h-none shrink-0">
            <div className="flex items-center gap-0.5 overflow-x-auto border-b border-slate-800 px-2 py-1.5">
              {(isNursery
                ? ([
                    { key: 'participants', icon: <Users className="w-4 h-4" />, label: isFr ? 'Classe' : 'Class' },
                    { key: 'chat', icon: <MessageSquare className="w-4 h-4" />, label: 'Chat' },
                  ] as const)
                : ([
                    { key: 'participants', icon: <Users className="w-3.5 h-3.5" />, label: isFr ? 'Élèves' : 'People' },
                    { key: 'chat', icon: <MessageSquare className="w-3.5 h-3.5" />, label: 'Chat' },
                    { key: 'qa', icon: <HelpCircle className="w-3.5 h-3.5" />, label: 'Q&A' },
                    { key: 'polls', icon: <BarChart3 className="w-3.5 h-3.5" />, label: isFr ? 'Quiz' : 'Polls' },
                    { key: 'materials', icon: <BookOpen className="w-3.5 h-3.5" />, label: isFr ? 'Supports' : 'Files' },
                    ...(level === 'SECONDARY' || isModerator ? [{ key: 'breakouts' as SideTab, icon: <Users className="w-3.5 h-3.5" />, label: isFr ? 'Groupes' : 'Groups' }] : []),
                    ...(isModerator ? [{ key: 'attendance' as SideTab, icon: <FileText className="w-3.5 h-3.5" />, label: isFr ? 'Présence' : 'Attend' }] : []),
                    { key: 'recordings', icon: <Video className="w-3.5 h-3.5" />, label: isFr ? 'Vidéos' : 'Rec' },
                  ] as Array<{ key: SideTab; icon: React.ReactNode; label: string }>)
              ).map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setSideTab(t.key)}
                  className={`flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap ${
                    sideTab === t.key ? 'bg-emerald-700 text-white' : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {t.icon} {t.label}
                  {t.key === 'participants' && raisedHands.length > 0 && (
                    <span className="ml-0.5 rounded-full bg-amber-400 px-1.5 text-[10px] text-slate-950 font-bold">{raisedHands.length}</span>
                  )}
                  {t.key === 'qa' && openQuestionsCount > 0 && (
                    <span className="ml-0.5 rounded-full bg-blue-400 px-1.5 text-[10px] text-slate-950 font-bold">{openQuestionsCount}</span>
                  )}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
              {sideTab === 'participants' && (
                <div className="space-y-2">
                  {isModerator && (
                    <div className="flex flex-wrap gap-1.5 pb-2 border-b border-slate-800">
                      <button type="button" onClick={() => void runModeration('MUTE_ALL')} className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold">
                        {isFr ? 'Couper tous' : 'Mute All'}
                      </button>
                      {raisedHands.length > 0 && (
                        <button type="button" onClick={() => void runModeration('LOWER_ALL_HANDS')} className="px-2 py-1 rounded bg-amber-800 hover:bg-amber-700 text-[10px] font-semibold">
                          {isFr ? 'Baisser mains' : 'Lower All Hands'}
                        </button>
                      )}
                      <button type="button" onClick={() => void runModeration(boardMode === 'COLLABORATIVE' ? 'REVOKE_ALL_WHITEBOARD' : 'ALLOW_ALL_WHITEBOARD')} className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold">
                        {boardMode === 'COLLABORATIVE' ? (isFr ? 'Verrouiller tableau' : 'Lock Board') : (isFr ? 'Ouvrir tableau à tous' : 'Allow All Draw')}
                      </button>
                      <button type="button" onClick={() => void runModeration(classroom.room_locked ? 'UNLOCK_ROOM' : 'LOCK_ROOM')} className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold flex items-center gap-1">
                        {classroom.room_locked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                        {classroom.room_locked ? (isFr ? 'Déverrouiller' : 'Unlock') : (isFr ? 'Verrouiller' : 'Lock')}
                      </button>
                      <button type="button" onClick={() => void runModeration('TOGGLE_CHAT', { enabled: !classroom.chat_enabled })} className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold">
                        {classroom.chat_enabled ? (isFr ? 'Couper chat' : 'Mute Chat') : (isFr ? 'Activer chat' : 'Enable Chat')}
                      </button>
                    </div>
                  )}
                  {participants.map((p) => {
                    const online = onlineUserIds.includes(p.user_id);
                    return (
                      <div key={p.id} className="rounded-lg bg-slate-800/80 p-2.5 flex flex-col gap-1.5">
                        <div className="flex items-center justify-between">
                          <div className="min-w-0">
                            <span className="font-semibold text-white truncate block">
                              {p.full_name} {p.hand_raised ? '✋' : ''}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {p.role_in_room} · {online ? (isFr ? 'En ligne' : 'Online') : (isFr ? 'Hors ligne' : 'Offline')} · {p.admission_status}
                            </span>
                          </div>
                          <span className={`w-2 h-2 rounded-full ${online ? 'bg-emerald-400' : 'bg-slate-500'}`} />
                        </div>
                        {isModerator && p.user_id !== currentUserId && (
                          <div className="flex flex-wrap gap-1">
                            {p.admission_status === 'WAITING' && (
                              <button type="button" onClick={() => void runModeration('ADMIT_USER', { target_user_id: p.user_id })} className="px-2 py-0.5 rounded bg-emerald-700 text-white text-[10px]">
                                Admit
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void runModeration(p.is_muted_by_host ? 'REQUEST_UNMUTE' : 'MUTE_USER', { target_user_id: p.user_id })}
                              className="px-2 py-0.5 rounded bg-slate-700 text-[10px]"
                            >
                              {p.is_muted_by_host ? 'Ask Unmute' : 'Mute'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void runModeration(p.can_draw_whiteboard ? 'REVOKE_WHITEBOARD' : 'GRANT_WHITEBOARD', { target_user_id: p.user_id })}
                              className="px-2 py-0.5 rounded bg-slate-700 text-[10px]"
                            >
                              {p.can_draw_whiteboard ? 'Revoke Draw' : 'Allow Draw'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void runModeration(p.role_in_room === 'CO_TEACHER' ? 'DEMOTE_CO_TEACHER' : 'PROMOTE_CO_TEACHER', { target_user_id: p.user_id })}
                              className="px-2 py-0.5 rounded bg-blue-800 text-[10px] flex items-center gap-0.5"
                            >
                              <UserCheck className="w-2.5 h-2.5" /> {p.role_in_room === 'CO_TEACHER' ? 'Remove Co-Host' : 'Co-Teacher'}
                            </button>
                            {p.hand_raised === 1 && (
                              <button type="button" onClick={() => void runModeration('LOWER_HAND', { target_user_id: p.user_id })} className="px-2 py-0.5 rounded bg-amber-700 text-[10px]">
                                Lower Hand
                              </button>
                            )}
                            <button type="button" onClick={() => void runModeration('REMOVE_USER', { target_user_id: p.user_id })} className="px-2 py-0.5 rounded bg-red-800 text-[10px]">
                              Remove
                            </button>
                            <button type="button" onClick={() => void runModeration('BAN_USER', { target_user_id: p.user_id })} className="px-2 py-0.5 rounded bg-red-950 text-red-200 text-[10px] flex items-center gap-0.5">
                              <Ban className="w-2.5 h-2.5" /> Ban
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {sideTab === 'chat' && (
                <div className="flex flex-col h-full justify-between gap-2">
                  <div className="space-y-2 overflow-y-auto flex-1">
                    {messages.map((m) => (
                      <div key={m.id} className="rounded-lg bg-slate-800/80 p-2">
                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <span className="font-semibold text-emerald-300">{m.sender_name} {m.recipient_user_id ? '(Private)' : ''}</span>
                          {isModerator && !m.is_deleted && (
                            <button type="button" onClick={async () => { await apiJson(`/api/virtual-classrooms/${classroom.id}/messages/${m.id}`, { method: 'DELETE' }); }} className="text-red-400">
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <p className={`mt-0.5 break-words ${m.is_deleted ? 'italic text-slate-500' : 'text-slate-100'}`}>{m.body}</p>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={sendChat} className="space-y-1.5 pt-2 border-t border-slate-800">
                    <select value={chatRecipientId || ''} onChange={(e) => setChatRecipientId(e.target.value ? Number(e.target.value) : null)} className="w-full rounded bg-slate-800 border border-slate-700 px-2 py-1 text-[11px] text-slate-200">
                      <option value="">{isFr ? 'À : Toute la classe' : 'To: Everyone'}</option>
                      {participants.filter((p) => p.user_id !== currentUserId).map((p) => (
                        <option key={p.user_id} value={p.user_id}>{isFr ? 'Privé :' : 'Private:'} {p.full_name}</option>
                      ))}
                    </select>
                    <div className="flex gap-1.5">
                      <input value={chatInput} onChange={(e) => setChatInput(e.target.value)} placeholder={isFr ? 'Écrire un message...' : 'Type a message...'} className="flex-1 rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
                      <button type="submit" className="px-3 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white"><Send className="w-3.5 h-3.5" /></button>
                    </div>
                  </form>
                </div>
              )}

              {sideTab === 'qa' && (
                <div className="flex flex-col h-full justify-between gap-2">
                  <div className="space-y-2 overflow-y-auto flex-1">
                    {questions.length === 0 ? (
                      <p className="text-slate-500 text-center py-4">{isFr ? 'Aucune question pour l’instant.' : 'No questions asked yet.'}</p>
                    ) : (
                      questions.map((q) => (
                        <div key={q.id} className={`rounded-lg p-2.5 space-y-1.5 border ${q.is_pinned ? 'bg-blue-950/60 border-blue-500/50' : 'bg-slate-800/80 border-slate-700'}`}>
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-[10px] font-semibold text-emerald-300">{q.asked_by_name}</span>
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-700">{q.status}</span>
                          </div>
                          <p className="text-slate-100">{q.question_text}</p>
                          {q.answer_text && (
                            <div className="rounded bg-emerald-950/70 border border-emerald-700/50 p-2 text-[11px] text-emerald-100">
                              <span className="font-bold">{q.answered_by_name || 'Teacher'}: </span>{q.answer_text}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={async () => {
                                await apiJson(`/api/virtual-classrooms/${classroom.id}/qa/${q.id}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ action: 'upvote' }),
                                });
                              }}
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold ${q.has_upvoted ? 'bg-blue-600 text-white' : 'bg-slate-700 text-slate-200'}`}
                            >
                              ▲ {q.upvote_count}
                            </button>
                            {isModerator && (
                              <>
                                <button type="button" onClick={() => { setAnsweringId(q.id); setAnswerDraft(q.answer_text || ''); }} className="text-[10px] text-emerald-400 hover:underline">
                                  Answer
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await apiJson(`/api/virtual-classrooms/${classroom.id}/qa/${q.id}`, {
                                      method: 'PATCH',
                                      body: JSON.stringify({ is_pinned: !q.is_pinned }),
                                    });
                                  }}
                                  className="text-[10px] text-amber-300 hover:underline"
                                >
                                  {q.is_pinned ? 'Unpin' : 'Pin'}
                                </button>
                              </>
                            )}
                          </div>
                          {answeringId === q.id && isModerator && (
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                await apiJson(`/api/virtual-classrooms/${classroom.id}/qa/${q.id}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ answer_text: answerDraft, status: 'ANSWERED' }),
                                });
                                setAnsweringId(null);
                                setAnswerDraft('');
                              }}
                              className="flex gap-1 pt-1"
                            >
                              <input value={answerDraft} onChange={(e) => setAnswerDraft(e.target.value)} placeholder="Type answer..." className="flex-1 rounded bg-slate-900 border border-slate-700 px-2 py-1 text-[11px]" />
                              <button type="submit" className="px-2 rounded bg-emerald-700 text-white font-semibold">Post</button>
                            </form>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                  <form onSubmit={handleAskQuestion} className="flex gap-1.5 pt-2 border-t border-slate-800">
                    <input value={qaInput} onChange={(e) => setQaInput(e.target.value)} placeholder={isFr ? 'Poser une question...' : 'Ask a question...'} className="flex-1 rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
                    <button type="submit" className="px-3 rounded-lg bg-blue-700 hover:bg-blue-600 text-white font-semibold">Ask</button>
                  </form>
                </div>
              )}

              {sideTab === 'polls' && (
                <div className="space-y-3">
                  {isModerator && (
                    <form onSubmit={handleCreatePoll} className="rounded-lg bg-slate-800 p-2.5 space-y-2">
                      <p className="font-bold text-emerald-300">{isFr ? 'Nouveau sondage / quiz' : 'New Poll / Quick Quiz'}</p>
                      <input value={newPollTitle} onChange={(e) => setNewPollTitle(e.target.value)} placeholder="Question..." className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs" />
                      <select value={newPollType} onChange={(e) => setNewPollType(e.target.value as typeof newPollType)} className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs">
                        <option value="MCQ">Multiple Choice</option>
                        <option value="TRUE_FALSE">True / False</option>
                        <option value="SHORT_ANSWER">Short Answer</option>
                      </select>
                      {newPollType === 'MCQ' && (
                        <input value={newPollOptions} onChange={(e) => setNewPollOptions(e.target.value)} placeholder="Option A, Option B, Option C" className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs" />
                      )}
                      <input value={newPollCorrect} onChange={(e) => setNewPollCorrect(e.target.value)} placeholder="Correct answer (optional auto-grade)" className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs" />
                      <button type="submit" className="w-full py-1.5 rounded bg-emerald-700 hover:bg-emerald-600 font-bold text-white">Launch Poll</button>
                    </form>
                  )}
                  {polls.map((poll) => (
                    <div key={poll.id} className="rounded-lg bg-slate-800/80 p-2.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-white">{poll.title}</p>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-700">{poll.status}</span>
                      </div>
                      {poll.poll_type !== 'SHORT_ANSWER' ? (
                        <div className="space-y-1">
                          {poll.options.map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              disabled={poll.status !== 'ACTIVE' || isModerator}
                              onClick={async () => {
                                await apiJson(`/api/virtual-classrooms/${classroom.id}/polls/${poll.id}/respond`, { method: 'POST', body: JSON.stringify({ answer_text: opt }) });
                                const pRes = await apiJson<{ polls: ClassroomPoll[] }>(`/api/virtual-classrooms/${classroom.id}/polls`);
                                setPolls(pRes.polls || []);
                              }}
                              className={`w-full text-left px-2.5 py-1.5 rounded border text-xs ${poll.myResponse?.answer_text === opt ? 'bg-emerald-800 border-emerald-500 text-white' : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-700'}`}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      ) : !isModerator && poll.status === 'ACTIVE' ? (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const val = new FormData(e.currentTarget).get('ans');
                            await apiJson(`/api/virtual-classrooms/${classroom.id}/polls/${poll.id}/respond`, { method: 'POST', body: JSON.stringify({ answer_text: String(val || '') }) });
                            const pRes = await apiJson<{ polls: ClassroomPoll[] }>(`/api/virtual-classrooms/${classroom.id}/polls`);
                            setPolls(pRes.polls || []);
                          }}
                          className="flex gap-1"
                        >
                          <input name="ans" placeholder="Your answer..." className="flex-1 rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs" />
                          <button type="submit" className="px-2 rounded bg-emerald-700 text-white">OK</button>
                        </form>
                      ) : null}
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span>{poll.responseCount} response(s)</span>
                        {isModerator && poll.status === 'ACTIVE' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiJson(`/api/virtual-classrooms/${classroom.id}/polls/${poll.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'CLOSED' }) });
                              const pRes = await apiJson<{ polls: ClassroomPoll[] }>(`/api/virtual-classrooms/${classroom.id}/polls`);
                              setPolls(pRes.polls || []);
                            }}
                            className="text-amber-400 underline"
                          >
                            Close
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {sideTab === 'materials' && (
                <div className="space-y-3">
                  {isModerator && (
                    <form onSubmit={handleUploadMaterial} className="rounded-lg bg-slate-800 p-2.5 space-y-2">
                      <input value={matTitle} onChange={(e) => setMatTitle(e.target.value)} placeholder="Material / assignment title" className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs" />
                      <select value={matType} onChange={(e) => setMatType(e.target.value as ClassroomMaterial['material_type'])} className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs">
                        <option value="PDF">PDF</option>
                        <option value="SLIDES">Slides</option>
                        <option value="NOTE">Lesson Note</option>
                        <option value="ASSIGNMENT">Assignment</option>
                      </select>
                      <input type="file" onChange={(e) => setMatFile(e.target.files?.[0] || null)} className="w-full text-[11px]" />
                      <button type="submit" className="w-full py-1.5 rounded bg-emerald-700 text-white font-bold">
                        <Plus className="w-3.5 h-3.5 inline mr-1" /> Share Material
                      </button>
                    </form>
                  )}
                  {materials.map((m) => (
                    <div key={m.id} className="rounded-lg bg-slate-800/80 p-2.5 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-white">{m.title}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-700">{m.material_type}</span>
                      </div>
                      {m.file_uuid && (
                        <button
                          type="button"
                          onClick={async () => {
                            const blob = await fetchAuthenticatedBlob(`/api/files/${m.file_uuid}/download`);
                            openBlobDocument(blob.blobUrl, blob.filename || m.title);
                          }}
                          className="text-emerald-400 hover:underline flex items-center gap-1 text-[11px]"
                        >
                          <Download className="w-3 h-3" /> Download File
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {sideTab === 'breakouts' && (
                <div className="space-y-2.5">
                  {isModerator && (
                    <div className="rounded-lg bg-slate-800 p-2.5 space-y-2">
                      <form onSubmit={handleCreateBreakout} className="flex gap-1.5">
                        <input value={newBreakoutName} onChange={(e) => setNewBreakoutName(e.target.value)} placeholder="Group room name..." className="flex-1 rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs" />
                        <button type="submit" className="px-2.5 rounded bg-emerald-700 text-white font-bold">+</button>
                      </form>
                      <div className="flex gap-1.5">
                        <input value={broadcastText} onChange={(e) => setBroadcastText(e.target.value)} placeholder="Broadcast message..." className="flex-1 rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs" />
                        <button
                          type="button"
                          onClick={async () => {
                            if (!broadcastText.trim()) return;
                            await apiJson(`/api/virtual-classrooms/${classroom.id}/breakouts/broadcast`, { method: 'POST', body: JSON.stringify({ message: broadcastText.trim() }) });
                            setBroadcastText('');
                          }}
                          className="px-2 rounded bg-blue-700 text-white text-[11px]"
                        >
                          Send
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiJson(`/api/virtual-classrooms/${classroom.id}/breakouts/close-all`, { method: 'POST' });
                          const bRes = await apiJson<{ breakouts: BreakoutRoom[] }>(`/api/virtual-classrooms/${classroom.id}/breakouts`);
                          setBreakouts(bRes.breakouts || []);
                        }}
                        className="w-full py-1 rounded bg-slate-700 text-[11px]"
                      >
                        Recall All to Main Room
                      </button>
                    </div>
                  )}
                  {breakouts.map((b) => (
                    <div key={b.id} className="rounded-lg bg-slate-800/80 p-2.5 flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-white">{b.name}</p>
                        <p className="text-[10px] text-slate-400">{b.duration_minutes} min · {b.status}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {sideTab === 'attendance' && isModerator && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const blob = await fetchAuthenticatedBlob(`/api/virtual-classrooms/${classroom.id}/attendance/export.csv`);
                      openBlobDocument(blob.blobUrl, `attendance-${classroom.id}.csv`);
                    }}
                    className="w-full py-1.5 rounded bg-emerald-700 text-white font-semibold flex items-center justify-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> Export Attendance CSV
                  </button>
                  {participants.map((p) => (
                    <div key={p.id} className="rounded-lg bg-slate-800/80 p-2 flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-white">{p.full_name}</p>
                        <p className="text-[10px] text-slate-400">{Math.round(Number(p.total_duration_seconds || 0) / 60)} min · {p.attendance_status}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiJson(`/api/virtual-classrooms/${classroom.id}/attendance/${p.id}`, { method: 'PATCH', body: JSON.stringify({ attendance_status: 'PRESENT' }) });
                          void loadRoomData();
                        }}
                        className="px-2 py-1 rounded bg-emerald-800 text-white text-[10px] flex items-center gap-1"
                      >
                        <Check className="w-3 h-3" /> Present
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {sideTab === 'recordings' && (
                <div className="space-y-2">
                  {isModerator && (
                    <button
                      type="button"
                      onClick={() => { setShareRecTarget(null); setDeviceRecorderOpen(true); }}
                      className="w-full py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold flex items-center justify-center gap-1.5"
                    >
                      <HardDrive className="w-3.5 h-3.5" />
                      {isFr ? 'Enregistrer sur l’appareil' : 'Record to Device & Send'}
                    </button>
                  )}
                  {recordings.length === 0 ? (
                    <p className="text-slate-500 text-center py-4">No recordings available yet.</p>
                  ) : (
                    recordings.map((r) => (
                      <div key={r.id} className="rounded-lg bg-slate-800/80 p-2.5 space-y-1.5">
                        <p className="font-semibold text-white">{r.title}</p>
                        <p className="text-[10px] text-slate-400">{r.status} · {r.duration_seconds}s</p>
                        {r.file_uuid && (
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                const blob = await fetchAuthenticatedBlob(`/api/virtual-classrooms/${classroom.id}/recordings/${r.id}/stream`);
                                openBlobDocument(blob.blobUrl, blob.filename || `${r.title}.webm`);
                              }}
                              className="text-emerald-400 hover:underline text-[11px] flex items-center gap-1"
                            >
                              <Download className="w-3 h-3" /> Play / Download
                            </button>
                            {isModerator && r.status === 'READY' && (
                              <button
                                type="button"
                                onClick={() => { setShareRecTarget(r); setDeviceRecorderOpen(true); }}
                                className="text-blue-400 hover:underline text-[11px] flex items-center gap-1"
                              >
                                <Send className="w-3 h-3" /> Send to Absent
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Control Toolbar */}
      <div className="flex flex-wrap items-center justify-center gap-2 border-t border-slate-800 bg-slate-900 px-3 py-2.5 relative">
        <button
          type="button"
          onClick={() => void toggleMic()}
          className={`flex items-center gap-1.5 rounded-full font-semibold transition ${isNursery ? 'px-5 py-3 text-base' : 'px-3.5 py-2 text-xs'} ${micOn ? 'bg-slate-700 hover:bg-slate-600 text-white' : 'bg-red-600 hover:bg-red-500 text-white'}`}
        >
          {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          {isFr ? (micOn ? 'Micro' : 'Muet') : (micOn ? 'Mic' : 'Muted')}
        </button>

        <button
          type="button"
          onClick={() => void toggleCam()}
          className={`flex items-center gap-1.5 rounded-full font-semibold transition ${isNursery ? 'px-5 py-3 text-base' : 'px-3.5 py-2 text-xs'} ${camOn ? 'bg-slate-700 hover:bg-slate-600 text-white' : 'bg-red-600 hover:bg-red-500 text-white'}`}
        >
          {camOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
          {isFr ? 'Caméra' : 'Camera'}
        </button>

        <button
          type="button"
          onClick={toggleHand}
          className={`flex items-center gap-1.5 rounded-full font-semibold transition ${isNursery ? 'px-5 py-3 text-base' : 'px-3.5 py-2 text-xs'} ${handRaised ? 'bg-amber-500 text-slate-950' : 'bg-slate-700 hover:bg-slate-600 text-white'}`}
        >
          <Hand className="w-4 h-4" />
          {isFr ? 'Main' : 'Raise Hand'}
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowReactionBar((v) => !v)}
            className="flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold bg-slate-700 hover:bg-slate-600 text-white"
          >
            <Smile className="w-4 h-4" /> React
          </button>
          {showReactionBar && (
            <div className="absolute bottom-11 left-1/2 -translate-x-1/2 flex gap-1 rounded-full bg-slate-800 border border-slate-600 px-2 py-1 shadow-2xl">
              {REACTION_EMOJIS.map((em) => (
                <button key={em} type="button" onClick={() => sendReaction(em)} className="text-lg hover:scale-125 transition px-1">
                  {em}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setLayoutMode(layoutMode === 'FULLSCREEN_WHITEBOARD' ? 'FULL_CLASSROOM' : 'FULLSCREEN_WHITEBOARD')}
          className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition ${layoutMode === 'FULLSCREEN_WHITEBOARD' ? 'bg-emerald-600 text-white' : 'bg-slate-700 hover:bg-slate-600 text-white'}`}
        >
          <PenTool className="w-4 h-4" />
          {layoutMode === 'FULLSCREEN_WHITEBOARD' ? (isFr ? 'Voir Vidéo' : 'Back to Video') : (isFr ? 'Tableau XXL' : 'Whiteboard')}
        </button>

        {!isNursery && (
          <button
            type="button"
            onClick={() => void toggleScreenShare()}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition ${screenOn ? 'bg-emerald-600 text-white' : 'bg-slate-700 hover:bg-slate-600 text-white'}`}
          >
            <MonitorUp className="w-4 h-4" />
            {isFr ? 'Écran' : 'Share Screen'}
          </button>
        )}

        {permissions.canRecord && (
          <button
            type="button"
            onClick={() => void toggleRecording()}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition ${isRecording ? 'bg-red-600 text-white' : 'bg-slate-700 hover:bg-slate-600 text-white'}`}
          >
            <Radio className="w-4 h-4" />
            {isRecording ? (isFr ? 'Stop REC' : 'Stop Rec') : (isFr ? 'Enregistrer' : 'Cloud Rec')}
          </button>
        )}

        {isModerator && (
          <button
            type="button"
            onClick={() => { setShareRecTarget(null); setDeviceRecorderOpen(true); }}
            className="flex items-center gap-1.5 rounded-full bg-emerald-700 hover:bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white"
          >
            <HardDrive className="w-4 h-4" />
            {isFr ? 'Sauver sur appareil' : 'Record to Device'}
          </button>
        )}

        {!isNursery && (
          <select value={quality} onChange={(e) => setQuality(e.target.value as VideoQualityPreset)} className="rounded-full bg-slate-800 border border-slate-700 px-3 py-1.5 text-xs text-slate-200">
            <option value="AUTO">Auto</option>
            <option value="LOW">Low Data</option>
            <option value="AUDIO_ONLY">Audio Only</option>
            <option value="HD">HD</option>
          </select>
        )}

        <button type="button" onClick={onExit} className="flex items-center gap-1.5 rounded-full bg-slate-700 hover:bg-slate-600 px-3.5 py-2 text-xs font-semibold text-white">
          <PhoneOff className="w-4 h-4" />
          {isFr ? 'Quitter' : 'Leave'}
        </button>

        {isModerator && (
          <button type="button" onClick={() => setConfirmEndOpen(true)} className="rounded-full bg-red-700 hover:bg-red-600 px-3.5 py-2 text-xs font-bold text-white">
            {isFr ? 'Terminer' : 'End Class'}
          </button>
        )}
      </div>

      {/* Inline End Class Confirm Modal */}
      {confirmEndOpen && (
        <div className="fixed inset-0 z-[70] bg-slate-950/75 flex items-center justify-center p-4">
          <div className="rounded-2xl bg-slate-900 border border-slate-700 p-6 max-w-sm w-full space-y-4 text-white">
            <h3 className="font-bold text-base">{isFr ? 'Terminer ce cours pour tous ?' : 'End this class for everyone?'}</h3>
            <p className="text-xs text-slate-300">
              {isFr ? 'Le tableau blanc, la présence et les enregistrements restent sauvegardés.' : 'Your whiteboard, attendance records, and recordings remain safely saved in the database.'}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={endingClass}
                onClick={() => setConfirmEndOpen(false)}
                className="px-4 py-2 rounded-lg bg-slate-700 text-xs font-semibold"
              >
                {isFr ? 'Annuler' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={endingClass}
                onClick={async () => {
                  setEndingClass(true);
                  try {
                    await apiJson(`/api/virtual-classrooms/${classroom.id}/end`, { method: 'POST' });
                    setClassroom((prev) => ({ ...prev, status: 'ENDED' }));
                    livekitRoomRef.current?.disconnect();
                    livekitRoomRef.current = null;
                    localStreamRef.current?.getTracks().forEach((t) => t.stop());
                    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
                    wsRef.current?.close();
                    setConfirmEndOpen(false);
                    onExit();
                  } catch (err) {
                    showToast((err as Error).message || 'Failed to end class. Please try again.');
                  } finally {
                    setEndingClass(false);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-bold disabled:opacity-60"
              >
                {endingClass ? (isFr ? 'Fermeture…' : 'Ending…') : (isFr ? 'Terminer le cours' : 'End Class')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Class Has Ended Overlay (triggered live when teacher ends the class) */}
      {classEndedOverlay && (
        <div className="fixed inset-0 z-[75] bg-slate-950/90 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="rounded-2xl bg-slate-900 border border-slate-700 p-6 max-w-sm w-full space-y-4 text-center text-white">
            <div className="w-12 h-12 rounded-full bg-slate-800 mx-auto flex items-center justify-center">
              <PhoneOff className="w-6 h-6 text-slate-300" />
            </div>
            <h3 className="font-bold text-lg">
              {classroom.status === 'CANCELLED'
                ? (isFr ? 'Ce cours a été annulé' : 'This class was cancelled')
                : (isFr ? 'Ce cours est terminé' : 'This class has ended')}
            </h3>
            <p className="text-xs text-slate-300">
              {isFr
                ? 'Le statut du cours a été mis à jour en temps réel. Les tableaux blancs et enregistrements restent disponibles depuis la liste des cours.'
                : 'The teacher ended this session. Any saved whiteboard notes and recordings remain available from your Virtual Classroom list.'}
            </p>
            <button
              type="button"
              onClick={onExit}
              className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2.5 text-sm font-bold text-white"
            >
              {isFr ? 'Retour aux classes virtuelles' : 'Back to Virtual Classrooms'}
            </button>
          </div>
        </div>
      )}

      {deviceRecorderOpen && (
        <DeviceLessonRecorderModal
          classroomId={classroom.id}
          classroomTitle={classroom.title}
          language={language}
          existingRecording={shareRecTarget}
          liveStream={screenStreamRef.current || localStreamRef.current}
          onClose={() => { setDeviceRecorderOpen(false); setShareRecTarget(null); void loadRoomData(); }}
          onSaved={() => void loadRoomData()}
        />
      )}
    </div>
  );
};

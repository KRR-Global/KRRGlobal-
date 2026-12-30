import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Camera,
  CameraOff,
  Check,
  Download,
  FileText,
  Hand,
  HardDrive,
  Lock,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PenTool,
  PhoneOff,
  Plus,
  Radio,
  Send,
  Shield,
  Trash2,
  Unlock,
  Users,
  Video,
} from 'lucide-react';
import { Room, RoomEvent, Track } from 'livekit-client';
import { apiFormData, apiJson, fetchAuthenticatedBlob, getAuthToken, openBlobDocument } from '../../api';
import { CollaborativeWhiteboard } from './CollaborativeWhiteboard';
import { DeviceLessonRecorderModal } from './DeviceLessonRecorderModal';
import type {
  BreakoutRoom,
  ClassroomMaterial,
  ClassroomMessage,
  ClassroomParticipant,
  ClassroomPoll,
  ClassroomRecording,
  JoinTokenResponse,
  VideoQualityPreset,
  WhiteboardPage,
  WhiteboardStroke,
} from './types';

interface LiveClassroomRoomProps {
  joinInfo: JoinTokenResponse;
  currentUserId: number;
  currentUserName: string;
  language: 'en' | 'fr';
  initialMedia: {
    audioEnabled: boolean;
    videoEnabled: boolean;
    audioDeviceId: string;
    videoDeviceId: string;
    quality: VideoQualityPreset;
  };
  onExit: () => void;
}

type SideTab = 'participants' | 'chat' | 'polls' | 'materials' | 'breakouts' | 'attendance' | 'recordings';

interface RemoteStreamEntry {
  key: string;
  userId?: number;
  label: string;
  stream: MediaStream;
  isScreen?: boolean;
}

const RemoteVideoTile: React.FC<{ entry: RemoteStreamEntry; compact?: boolean }> = ({ entry, compact }) => {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.srcObject = entry.stream;
    }
  }, [entry.stream]);
  const hasVideo = entry.stream.getVideoTracks().some((t) => t.enabled && t.readyState === 'live');
  return (
    <div className={`relative rounded-xl bg-slate-900 overflow-hidden border border-slate-700 ${compact ? 'aspect-video' : 'h-full min-h-[200px]'}`}>
      <video ref={ref} autoPlay playsInline className={`h-full w-full ${entry.isScreen ? 'object-contain bg-black' : 'object-cover'}`} />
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
    </div>
  );
};

export const LiveClassroomRoom: React.FC<LiveClassroomRoomProps> = ({
  joinInfo,
  currentUserId,
  currentUserName,
  language,
  initialMedia,
  onExit,
}) => {
  const isFr = language === 'fr';
  const [classroom, setClassroom] = useState(joinInfo.classroom);
  const [admissionStatus, setAdmissionStatus] = useState(joinInfo.admissionStatus);
  const [permissions, setPermissions] = useState(joinInfo.permissions);
  const [isModerator] = useState(joinInfo.isModerator);
  const level = classroom.education_level_code || 'SECONDARY';
  const isNursery = level === 'NURSERY';

  const [mainView, setMainView] = useState<'stage' | 'whiteboard'>('stage');
  const [sideTab, setSideTab] = useState<SideTab>('participants');
  const [wsConnected, setWsConnected] = useState(false);
  const [toast, setToast] = useState('');
  const [announcement, setAnnouncement] = useState('');

  const [micOn, setMicOn] = useState(initialMedia.audioEnabled && !permissions.isMutedByHost);
  const [camOn, setCamOn] = useState(initialMedia.videoEnabled);
  const [screenOn, setScreenOn] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [quality, setQuality] = useState<VideoQualityPreset>(initialMedia.quality);
  const [isRecording, setIsRecording] = useState(Boolean(classroom.recording_active));
  const [activeRecId, setActiveRecId] = useState<number | null>(null);

  const [participants, setParticipants] = useState<ClassroomParticipant[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<number[]>([]);
  const [messages, setMessages] = useState<ClassroomMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatRecipientId, setChatRecipientId] = useState<number | null>(null);

  const [pages, setPages] = useState<WhiteboardPage[]>([
    { id: 'page-1', name: 'Page 1', background: 'plain', strokes: [] },
  ]);
  const [activePageIndex, setActivePageIndex] = useState(0);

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

  const loadRoomData = useCallback(async () => {
    try {
      const [detail, wbRes, msgRes, pollRes, matRes, recRes, boRes] = await Promise.all([
        apiJson<{ classroom: typeof classroom; participants: ClassroomParticipant[]; onlineUserIds: number[] }>(
          `/api/virtual-classrooms/${classroom.id}`
        ),
        apiJson<{ whiteboard: { pages: WhiteboardPage[]; active_page_index: number } }>(
          `/api/virtual-classrooms/${classroom.id}/whiteboard`
        ),
        apiJson<{ messages: ClassroomMessage[] }>(`/api/virtual-classrooms/${classroom.id}/messages`),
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
        setPermissions((prev) => ({
          ...prev,
          canDrawWhiteboard: isModerator || Boolean(me.can_draw_whiteboard),
          isMutedByHost: Boolean(me.is_muted_by_host),
        }));
      }
      if (wbRes.whiteboard?.pages?.length) {
        setPages(wbRes.whiteboard.pages);
        setActivePageIndex(wbRes.whiteboard.active_page_index || 0);
      }
      setMessages(msgRes.messages || []);
      setPolls(pollRes.polls || []);
      setMaterials(matRes.materials || []);
      setRecordings(recRes.recordings || []);
      setBreakouts(boRes.breakouts || []);
    } catch (err) {
      showToast((err as Error).message);
    }
  }, [classroom.id, currentUserId, isModerator, showToast]);

  useEffect(() => {
    void loadRoomData();
  }, [loadRoomData]);

  // Acquire local media stream (camera / mic)
  useEffect(() => {
    let active = true;
    async function initMedia() {
      if (!navigator.mediaDevices?.getUserMedia || joinInfo.mode === 'LIVEKIT') return;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: initialMedia.audioDeviceId ? { deviceId: { exact: initialMedia.audioDeviceId } } : true,
          video:
            initialMedia.quality !== 'AUDIO_ONLY'
              ? {
                  ...(initialMedia.videoDeviceId ? { deviceId: { exact: initialMedia.videoDeviceId } } : {}),
                  width: initialMedia.quality === 'LOW' ? { ideal: 320 } : initialMedia.quality === 'HD' ? { ideal: 1280 } : { ideal: 640 },
                }
              : false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        stream.getAudioTracks().forEach((t) => {
          t.enabled = initialMedia.audioEnabled && !permissions.isMutedByHost;
        });
        stream.getVideoTracks().forEach((t) => {
          t.enabled = initialMedia.videoEnabled && initialMedia.quality !== 'AUDIO_ONLY';
        });
        localStreamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      } catch {
        // User can still participate with chat/whiteboard/polls
      }
    }
    void initMedia();
    return () => {
      active = false;
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    };
  }, [initialMedia.audioDeviceId, initialMedia.audioEnabled, initialMedia.quality, initialMedia.videoDeviceId, initialMedia.videoEnabled, joinInfo.mode, permissions.isMutedByHost]);

  // Connect LiveKit SFU if configured
  useEffect(() => {
    if (joinInfo.mode !== 'LIVEKIT' || !joinInfo.livekit || admissionStatus !== 'ADMITTED') return;
    let cancelled = false;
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

    room
      .connect(joinInfo.livekit.url, joinInfo.livekit.token)
      .then(async () => {
        if (cancelled) {
          room.disconnect();
          return;
        }
        await room.localParticipant.setMicrophoneEnabled(micOn);
        await room.localParticipant.setCameraEnabled(camOn);
        const camPub = room.localParticipant.getTrackPublication(Track.Source.Camera);
        if (camPub?.videoTrack?.mediaStreamTrack && localVideoRef.current) {
          localVideoRef.current.srcObject = new MediaStream([camPub.videoTrack.mediaStreamTrack]);
        }
      })
      .catch((err) => {
        showToast(`LiveKit connection warning: ${(err as Error).message}`);
      });

    return () => {
      cancelled = true;
      room.disconnect();
      livekitRoomRef.current = null;
    };
  }, [admissionStatus, camOn, joinInfo.livekit, joinInfo.mode, micOn, showToast]);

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

  // WebSocket Room Connection (real-time presence, whiteboard, chat, polls, moderation, WebRTC signaling)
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
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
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
          const ids = (data.onlineUserIds as number[]) || [];
          setOnlineUserIds(ids);
          const joinedId = Number(data.userId || 0);
          const joinedName = String(data.userName || 'Participant');
          void loadRoomData();
          if (
            joinInfo.mode === 'WEBRTC_DIRECT' &&
            joinedId &&
            joinedId !== currentUserId &&
            admissionStatus === 'ADMITTED'
          ) {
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
            try {
              await pc.addIceCandidate(new RTCIceCandidate(sig.candidate));
            } catch {
              // ignore late ICE candidate
            }
          }
        } else if (type === 'hand:updated') {
          const uid = Number(data.userId);
          const raised = Boolean(data.handRaised);
          if (uid === currentUserId) setHandRaised(raised);
          setParticipants((prev) =>
            prev.map((p) => (p.user_id === uid ? { ...p, hand_raised: raised ? 1 : 0 } : p))
          );
          if (raised && isModerator) showToast(`✋ ${String(data.userName || 'Student')} ${isFr ? 'lève la main' : 'raised hand'}`);
        } else if (type === 'chat:message' && data.message) {
          const m = data.message as ClassroomMessage;
          setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
        } else if (type === 'chat:deleted') {
          const msgId = Number(data.messageId);
          setMessages((prev) =>
            prev.map((m) => (m.id === msgId ? { ...m, is_deleted: 1, body: isFr ? 'Message supprimé.' : 'Message removed by host.' } : m))
          );
        } else if (type === 'chat:reaction') {
          const msgId = Number(data.messageId);
          setMessages((prev) =>
            prev.map((m) => (m.id === msgId ? { ...m, reactions: (data.reactions as Record<string, number[]>) || {} } : m))
          );
        } else if (type === 'whiteboard:stroke') {
          const idx = Number(data.pageIndex ?? 0);
          const stroke = data.stroke as WhiteboardStroke;
          setPages((prev) => prev.map((p, i) => (i === idx ? { ...p, strokes: [...(p.strokes || []), stroke] } : p)));
        } else if (type === 'whiteboard:clear') {
          const idx = Number(data.pageIndex ?? 0);
          setPages((prev) => prev.map((p, i) => (i === idx ? { ...p, strokes: [] } : p)));
        } else if (type === 'whiteboard:state') {
          setPages((data.pages as WhiteboardPage[]) || []);
          setActivePageIndex(Number(data.activePageIndex ?? 0));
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
          if (st === 'ENDED') showToast(isFr ? 'Le cours est terminé.' : 'This class has ended.');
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
              setPermissions((prev) => ({
                ...prev,
                canDrawWhiteboard: isModerator || Boolean(me.can_draw_whiteboard),
                isMutedByHost: Boolean(me.is_muted_by_host),
              }));
              if (me.is_muted_by_host && !isModerator) {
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
        if (!closedByUser) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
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
  }, [admissionStatus, classroom.id, currentUserId, getOrCreatePeer, isFr, isModerator, joinInfo.mode, joinInfo.wsPath, loadRoomData, onExit, showToast]);

  const toggleMic = async () => {
    if (!isModerator && (permissions.isMutedByHost || !classroom.student_mic_allowed)) {
      showToast(isFr ? 'Micro désactivé par l’enseignant.' : 'Microphone is muted by the teacher.');
      return;
    }
    const next = !micOn;
    setMicOn(next);
    if (livekitRoomRef.current) {
      await livekitRoomRef.current.localParticipant.setMicrophoneEnabled(next);
    }
    localStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = next; });
  };

  const toggleCam = async () => {
    if (!isModerator && !classroom.student_cam_allowed) {
      showToast(isFr ? 'Caméra désactivée par l’enseignant.' : 'Camera is disabled by the teacher.');
      return;
    }
    const next = !camOn;
    setCamOn(next);
    if (livekitRoomRef.current) {
      await livekitRoomRef.current.localParticipant.setCameraEnabled(next);
    }
    localStreamRef.current?.getVideoTracks().forEach((t) => { t.enabled = next; });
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
      } catch (err) {
        showToast((err as Error).message);
      }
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
      setRemoteStreams((prev) => [
        ...prev.filter((e) => e.key !== 'local-screen'),
        { key: 'local-screen', label: `${currentUserName} (You)`, stream: disp, isScreen: true },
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
    } catch (err) {
      showToast((err as Error).message);
    }
  };

  const toggleHand = () => {
    const next = !handRaised;
    setHandRaised(next);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'hand:toggle', raised: next }));
    }
  };

  const toggleRecording = async () => {
    if (!permissions.canRecord) return;
    if (isRecording) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      await apiJson(`/api/virtual-classrooms/${classroom.id}/recordings/stop`, {
        method: 'POST',
        body: JSON.stringify({ recording_id: activeRecId }),
      });
      setIsRecording(false);
      showToast(isFr ? 'Enregistrement arrêté.' : 'Recording stopped.');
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
        const recorder = new MediaRecorder(streamToRecord, { mimeType: MediaRecorder.isTypeSupported('video/webm') ? 'video/webm' : undefined });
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
          } catch (err) {
            showToast((err as Error).message);
          }
        };
        recorder.start(1000);
      }
      showToast(isFr ? 'Enregistrement en cours.' : 'Recording started.');
    } catch (err) {
      showToast((err as Error).message);
    }
  };

  const sendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    setChatInput('');
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'chat:send', body: text, recipientUserId: chatRecipientId }));
    } else {
      const res = await apiJson<{ message: ClassroomMessage }>(`/api/virtual-classrooms/${classroom.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body: text, recipient_user_id: chatRecipientId }),
      });
      setMessages((prev) => [...prev, res.message]);
    }
  };

  const runModeration = async (action: string, extra?: Record<string, unknown>) => {
    try {
      await apiJson(`/api/virtual-classrooms/${classroom.id}/moderation`, {
        method: 'POST',
        body: JSON.stringify({ action, ...(extra ?? {}) }),
      });
      void loadRoomData();
    } catch (err) {
      showToast((err as Error).message);
    }
  };

  const handleStroke = (pageIdx: number, stroke: WhiteboardStroke) => {
    setPages((prev) => prev.map((p, i) => (i === pageIdx ? { ...p, strokes: [...(p.strokes || []), stroke] } : p)));
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'whiteboard:stroke', pageIndex: pageIdx, stroke }));
    } else {
      void apiJson(`/api/virtual-classrooms/${classroom.id}/whiteboard/stroke`, {
        method: 'POST',
        body: JSON.stringify({ pageIndex: pageIdx, stroke }),
      });
    }
  };

  const handleClearPage = (pageIdx: number) => {
    setPages((prev) => prev.map((p, i) => (i === pageIdx ? { ...p, strokes: [] } : p)));
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'whiteboard:clear', pageIndex: pageIdx }));
    }
  };

  const handleChangePage = (action: 'switch' | 'add', idx: number, background?: WhiteboardPage['background']) => {
    if (action === 'add') {
      const newPage: WhiteboardPage = {
        id: `page-${Date.now()}`,
        name: `Page ${pages.length + 1}`,
        background: background || 'plain',
        strokes: [],
      };
      setPages((prev) => [...prev, newPage]);
      setActivePageIndex(pages.length);
    } else {
      setActivePageIndex(idx);
    }
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'whiteboard:page', action, pageIndex: idx, background }));
    }
  };

  const handleSaveFullBoard = async (nextPages: WhiteboardPage[], idx: number) => {
    setPages(nextPages);
    setActivePageIndex(idx);
    await apiJson(`/api/virtual-classrooms/${classroom.id}/whiteboard`, {
      method: 'PUT',
      body: JSON.stringify({ pages: nextPages, activePageIndex: idx }),
    });
  };

  const handleEndClass = async () => {
    if (!window.confirm(isFr ? 'Terminer ce cours pour tous les élèves ?' : 'End this class for all participants?')) return;
    await apiJson(`/api/virtual-classrooms/${classroom.id}/end`, { method: 'POST' });
    onExit();
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPollTitle.trim()) return;
    const options =
      newPollType === 'TRUE_FALSE'
        ? ['True', 'False']
        : newPollOptions.split(',').map((s) => s.trim()).filter(Boolean);
    await apiJson(`/api/virtual-classrooms/${classroom.id}/polls`, {
      method: 'POST',
      body: JSON.stringify({
        title: newPollTitle.trim(),
        poll_type: newPollType,
        options,
        correct_answer: newPollCorrect.trim(),
      }),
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
          <button
            type="button"
            onClick={onExit}
            className="mt-2 px-5 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-sm font-semibold"
          >
            {isFr ? 'Quitter' : 'Leave'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-slate-100">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-4 py-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-bold ${
            classroom.status === 'LIVE' ? 'bg-red-600 text-white' : 'bg-amber-600 text-white'
          }`}>
            <Radio className="w-3 h-3" /> {classroom.status}
          </span>
          <div className="min-w-0">
            <h2 className="text-sm md:text-base font-bold truncate">{classroom.title}</h2>
            <p className="text-[11px] text-slate-400 truncate">
              {classroom.class_name || level} {classroom.subject_name ? `· ${classroom.subject_name}` : ''} · {onlineUserIds.length} {isFr ? 'en ligne' : 'online'} · {joinInfo.mode === 'LIVEKIT' ? 'LiveKit SFU' : 'Direct WebRTC'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded ${wsConnected ? 'bg-emerald-900/60 text-emerald-300' : 'bg-amber-900/60 text-amber-300'}`}>
            {wsConnected ? (isFr ? 'Connecté' : 'Connected') : (isFr ? 'Reconnexion...' : 'Reconnecting...')}
          </span>
          {isRecording && (
            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-red-600/90 text-white animate-pulse">
              REC
            </span>
          )}
          <div className="flex rounded-lg bg-slate-800 p-0.5">
            <button
              type="button"
              onClick={() => setMainView('stage')}
              className={`px-3 py-1 rounded-md text-xs font-semibold ${mainView === 'stage' ? 'bg-emerald-700 text-white' : 'text-slate-300'}`}
            >
              <Video className="w-3.5 h-3.5 inline mr-1" /> {isFr ? 'Vidéo' : 'Video'}
            </button>
            <button
              type="button"
              onClick={() => setMainView('whiteboard')}
              className={`px-3 py-1 rounded-md text-xs font-semibold ${mainView === 'whiteboard' ? 'bg-emerald-700 text-white' : 'text-slate-300'}`}
            >
              <PenTool className="w-3.5 h-3.5 inline mr-1" /> {isFr ? 'Tableau' : 'Whiteboard'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
            title="Fullscreen"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Host Waiting Room Banner */}
      {isModerator && waitingUsers.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-900/50 border-b border-amber-700 px-4 py-1.5 text-xs text-amber-100">
          <span>
            {waitingUsers.length} {isFr ? 'élève(s) en salle d’attente' : 'participant(s) waiting to join'}
          </span>
          <button
            type="button"
            onClick={() => void runModeration('ADMIT_ALL')}
            className="rounded-md bg-amber-500 hover:bg-amber-400 px-3 py-1 font-bold text-slate-950"
          >
            {isFr ? 'Tout admettre' : 'Admit All'}
          </button>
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

      {/* Main Content */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* Stage / Whiteboard */}
        <div className="flex-1 min-h-0 p-3 flex flex-col">
          {mainView === 'stage' ? (
            <div className={`flex-1 grid gap-3 min-h-0 ${
              remoteStreams.length === 0 ? 'grid-cols-1' : remoteStreams.length <= 1 ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
            }`}>
              <div className="relative rounded-xl bg-slate-900 overflow-hidden border border-slate-700 min-h-[220px]">
                <video ref={localVideoRef} autoPlay muted playsInline className="h-full w-full object-cover scale-x-[-1]" />
                {!camOn && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900 text-slate-300">
                    <div className="w-16 h-16 rounded-full bg-emerald-700 text-white text-2xl font-bold flex items-center justify-center">
                      {currentUserName.slice(0, 1).toUpperCase()}
                    </div>
                    <p className="mt-2 text-sm font-semibold">{currentUserName} ({isFr ? 'Vous' : 'You'})</p>
                  </div>
                )}
                <div className="absolute bottom-2 left-2 flex items-center gap-2 rounded-md bg-slate-950/75 px-2.5 py-1 text-xs font-semibold text-white">
                  {currentUserName} ({isFr ? 'Vous' : 'You'})
                  {!micOn && <MicOff className="w-3.5 h-3.5 text-red-400" />}
                  {handRaised && <span className="text-amber-300">✋</span>}
                </div>
              </div>
              {remoteStreams.map((entry) => (
                <RemoteVideoTile key={entry.key} entry={entry} />
              ))}
            </div>
          ) : (
            <div className="flex-1 min-h-0 text-slate-900">
              <CollaborativeWhiteboard
                pages={pages}
                activePageIndex={activePageIndex}
                canEdit={permissions.canDrawWhiteboard}
                language={language}
                onStroke={handleStroke}
                onClearPage={handleClearPage}
                onChangePage={handleChangePage}
                onSaveFullBoard={(nextPages, idx) => void handleSaveFullBoard(nextPages, idx)}
              />
            </div>
          )}
        </div>

        {/* Side Drawer */}
        <div className="w-full lg:w-[340px] border-t lg:border-t-0 lg:border-l border-slate-800 bg-slate-900 flex flex-col min-h-[260px] max-h-[45vh] lg:max-h-none">
          <div className="flex items-center gap-0.5 overflow-x-auto border-b border-slate-800 px-2 py-1.5">
            {(isNursery
              ? ([
                  { key: 'participants', icon: <Users className="w-4 h-4" />, label: isFr ? 'Classe' : 'Class' },
                  { key: 'chat', icon: <MessageSquare className="w-4 h-4" />, label: 'Chat' },
                ] as const)
              : ([
                  { key: 'participants', icon: <Users className="w-3.5 h-3.5" />, label: isFr ? 'Élèves' : 'People' },
                  { key: 'chat', icon: <MessageSquare className="w-3.5 h-3.5" />, label: 'Chat' },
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
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap ${
                  sideTab === t.key ? 'bg-emerald-700 text-white' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {t.icon} {t.label}
                {t.key === 'participants' && raisedHands.length > 0 && (
                  <span className="ml-0.5 rounded-full bg-amber-400 px-1.5 text-[10px] text-slate-950 font-bold">
                    {raisedHands.length}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
            {sideTab === 'participants' && (
              <div className="space-y-2">
                {isModerator && (
                  <div className="flex flex-wrap gap-1.5 pb-2 border-b border-slate-800">
                    <button type="button" onClick={() => void runModeration('MUTE_ALL')} className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px]">
                      {isFr ? 'Couper tous micros' : 'Mute All'}
                    </button>
                    <button type="button" onClick={() => void runModeration(classroom.room_locked ? 'UNLOCK_ROOM' : 'LOCK_ROOM')} className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] flex items-center gap-1">
                      {classroom.room_locked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                      {classroom.room_locked ? (isFr ? 'Déverrouiller' : 'Unlock') : (isFr ? 'Verrouiller' : 'Lock')}
                    </button>
                    <button type="button" onClick={() => void runModeration('TOGGLE_CHAT', { enabled: !classroom.chat_enabled })} className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px]">
                      {classroom.chat_enabled ? (isFr ? 'Couper chat' : 'Disable Chat') : (isFr ? 'Activer chat' : 'Enable Chat')}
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
                              {isFr ? 'Admettre' : 'Admit'}
                            </button>
                          )}
                          <button type="button" onClick={() => void runModeration(p.is_muted_by_host ? 'UNMUTE_USER' : 'MUTE_USER', { target_user_id: p.user_id })} className="px-2 py-0.5 rounded bg-slate-700 text-[10px]">
                            {p.is_muted_by_host ? (isFr ? 'Réactiver micro' : 'Allow Mic') : (isFr ? 'Muet' : 'Mute')}
                          </button>
                          <button type="button" onClick={() => void runModeration(p.can_draw_whiteboard ? 'REVOKE_WHITEBOARD' : 'GRANT_WHITEBOARD', { target_user_id: p.user_id })} className="px-2 py-0.5 rounded bg-slate-700 text-[10px]">
                            {p.can_draw_whiteboard ? (isFr ? 'Retirer tableau' : 'Revoke Draw') : (isFr ? 'Autoriser tableau' : 'Allow Draw')}
                          </button>
                          {p.hand_raised === 1 && (
                            <button type="button" onClick={() => void runModeration('LOWER_HAND', { target_user_id: p.user_id })} className="px-2 py-0.5 rounded bg-amber-700 text-[10px]">
                              {isFr ? 'Baisser main' : 'Lower Hand'}
                            </button>
                          )}
                          <button type="button" onClick={() => void runModeration('REMOVE_USER', { target_user_id: p.user_id })} className="px-2 py-0.5 rounded bg-red-800 text-[10px]">
                            {isFr ? 'Retirer' : 'Remove'}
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
                        <span className="font-semibold text-emerald-300">
                          {m.sender_name} {m.recipient_user_id ? '(Private)' : ''}
                        </span>
                        {isModerator && !m.is_deleted && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiJson(`/api/virtual-classrooms/${classroom.id}/messages/${m.id}`, { method: 'DELETE' });
                            }}
                            className="text-red-400 hover:text-red-300"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <p className={`mt-0.5 break-words ${m.is_deleted ? 'italic text-slate-500' : 'text-slate-100'}`}>{m.body}</p>
                    </div>
                  ))}
                  {messages.length === 0 && (
                    <p className="text-slate-500 text-center py-4">{isFr ? 'Aucun message pour l’instant.' : 'No messages yet.'}</p>
                  )}
                </div>
                <form onSubmit={sendChat} className="space-y-1.5 pt-2 border-t border-slate-800">
                  <select
                    value={chatRecipientId || ''}
                    onChange={(e) => setChatRecipientId(e.target.value ? Number(e.target.value) : null)}
                    className="w-full rounded bg-slate-800 border border-slate-700 px-2 py-1 text-[11px] text-slate-200"
                  >
                    <option value="">{isFr ? 'À : Toute la classe' : 'To: Everyone'}</option>
                    {participants.filter((p) => p.user_id !== currentUserId).map((p) => (
                      <option key={p.user_id} value={p.user_id}>
                        {isFr ? 'Privé :' : 'Private:'} {p.full_name}
                      </option>
                    ))}
                  </select>
                  <div className="flex gap-1.5">
                    <input
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder={isFr ? 'Écrire un message...' : 'Type a message...'}
                      className="flex-1 rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                    />
                    <button type="submit" className="px-3 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white">
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </form>
              </div>
            )}

            {sideTab === 'polls' && (
              <div className="space-y-3">
                {isModerator && (
                  <form onSubmit={handleCreatePoll} className="rounded-lg bg-slate-800 p-2.5 space-y-2">
                    <p className="font-bold text-emerald-300">{isFr ? 'Nouveau sondage / quiz' : 'New Poll / Quick Quiz'}</p>
                    <input
                      value={newPollTitle}
                      onChange={(e) => setNewPollTitle(e.target.value)}
                      placeholder={isFr ? 'Question...' : 'Question...'}
                      className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs"
                    />
                    <select
                      value={newPollType}
                      onChange={(e) => setNewPollType(e.target.value as typeof newPollType)}
                      className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs"
                    >
                      <option value="MCQ">{isFr ? 'Choix multiple' : 'Multiple Choice'}</option>
                      <option value="TRUE_FALSE">{isFr ? 'Vrai / Faux' : 'True / False'}</option>
                      <option value="SHORT_ANSWER">{isFr ? 'Réponse courte' : 'Short Answer'}</option>
                    </select>
                    {newPollType === 'MCQ' && (
                      <input
                        value={newPollOptions}
                        onChange={(e) => setNewPollOptions(e.target.value)}
                        placeholder="Option A, Option B, Option C"
                        className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs"
                      />
                    )}
                    <input
                      value={newPollCorrect}
                      onChange={(e) => setNewPollCorrect(e.target.value)}
                      placeholder={isFr ? 'Bonne réponse (optionnel)' : 'Correct answer (optional auto-grade)'}
                      className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs"
                    />
                    <button type="submit" className="w-full py-1.5 rounded bg-emerald-700 hover:bg-emerald-600 font-bold text-white">
                      {isFr ? 'Publier' : 'Launch Poll'}
                    </button>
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
                              await apiJson(`/api/virtual-classrooms/${classroom.id}/polls/${poll.id}/respond`, {
                                method: 'POST',
                                body: JSON.stringify({ answer_text: opt }),
                              });
                              const pRes = await apiJson<{ polls: ClassroomPoll[] }>(`/api/virtual-classrooms/${classroom.id}/polls`);
                              setPolls(pRes.polls || []);
                            }}
                            className={`w-full text-left px-2.5 py-1.5 rounded border text-xs ${
                              poll.myResponse?.answer_text === opt
                                ? 'bg-emerald-800 border-emerald-500 text-white'
                                : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-700'
                            }`}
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
                          await apiJson(`/api/virtual-classrooms/${classroom.id}/polls/${poll.id}/respond`, {
                            method: 'POST',
                            body: JSON.stringify({ answer_text: String(val || '') }),
                          });
                          const pRes = await apiJson<{ polls: ClassroomPoll[] }>(`/api/virtual-classrooms/${classroom.id}/polls`);
                          setPolls(pRes.polls || []);
                        }}
                        className="flex gap-1"
                      >
                        <input name="ans" placeholder={isFr ? 'Votre réponse...' : 'Your answer...'} className="flex-1 rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs" />
                        <button type="submit" className="px-2 rounded bg-emerald-700 text-white">OK</button>
                      </form>
                    ) : null}
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>{poll.responseCount} {isFr ? 'réponse(s)' : 'response(s)'}</span>
                      {isModerator && poll.status === 'ACTIVE' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiJson(`/api/virtual-classrooms/${classroom.id}/polls/${poll.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ status: 'CLOSED' }),
                            });
                            const pRes = await apiJson<{ polls: ClassroomPoll[] }>(`/api/virtual-classrooms/${classroom.id}/polls`);
                            setPolls(pRes.polls || []);
                          }}
                          className="text-amber-400 underline"
                        >
                          {isFr ? 'Clôturer' : 'Close'}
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
                    <input value={matTitle} onChange={(e) => setMatTitle(e.target.value)} placeholder={isFr ? 'Titre du support ou devoir' : 'Material / assignment title'} className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs" />
                    <select value={matType} onChange={(e) => setMatType(e.target.value as ClassroomMaterial['material_type'])} className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs">
                      <option value="PDF">PDF</option>
                      <option value="SLIDES">Slides</option>
                      <option value="NOTE">Lesson Note</option>
                      <option value="ASSIGNMENT">Assignment</option>
                    </select>
                    <input type="file" onChange={(e) => setMatFile(e.target.files?.[0] || null)} className="w-full text-[11px]" />
                    <button type="submit" className="w-full py-1.5 rounded bg-emerald-700 text-white font-bold">
                      <Plus className="w-3.5 h-3.5 inline mr-1" /> {isFr ? 'Partager' : 'Share Material'}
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
                        <Download className="w-3 h-3" /> {isFr ? 'Télécharger' : 'Download File'}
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
                      <input value={newBreakoutName} onChange={(e) => setNewBreakoutName(e.target.value)} placeholder={isFr ? 'Nom du groupe...' : 'Group room name...'} className="flex-1 rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs" />
                      <button type="submit" className="px-2.5 rounded bg-emerald-700 text-white font-bold">+</button>
                    </form>
                    <div className="flex gap-1.5">
                      <input value={broadcastText} onChange={(e) => setBroadcastText(e.target.value)} placeholder={isFr ? 'Annonce à tous...' : 'Broadcast message...'} className="flex-1 rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs" />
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
                      {isFr ? 'Fermer tous les groupes' : 'Recall All to Main Room'}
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
                  <Download className="w-3.5 h-3.5" /> {isFr ? 'Exporter CSV' : 'Export Attendance CSV'}
                </button>
                {participants.map((p) => (
                  <div key={p.id} className="rounded-lg bg-slate-800/80 p-2 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-white">{p.full_name}</p>
                      <p className="text-[10px] text-slate-400">
                        {Math.round(Number(p.total_duration_seconds || 0) / 60)} min · {p.attendance_status}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiJson(`/api/virtual-classrooms/${classroom.id}/attendance/${p.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ attendance_status: 'PRESENT' }),
                        });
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
                    onClick={() => {
                      setShareRecTarget(null);
                      setDeviceRecorderOpen(true);
                    }}
                    className="w-full py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold flex items-center justify-center gap-1.5"
                  >
                    <HardDrive className="w-3.5 h-3.5" />
                    {isFr ? 'Enregistrer sur l’appareil' : 'Record to Device & Send'}
                  </button>
                )}
                {recordings.length === 0 ? (
                  <p className="text-slate-500 text-center py-4">{isFr ? 'Aucun enregistrement disponible.' : 'No recordings available yet.'}</p>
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
                            <Download className="w-3 h-3" /> {isFr ? 'Lire / Télécharger' : 'Play / Download'}
                          </button>
                          {isModerator && r.status === 'READY' && (
                            <button
                              type="button"
                              onClick={() => {
                                setShareRecTarget(r);
                                setDeviceRecorderOpen(true);
                              }}
                              className="text-blue-400 hover:underline text-[11px] flex items-center gap-1"
                            >
                              <Send className="w-3 h-3" /> {isFr ? 'Envoyer aux absents' : 'Send to Absent'}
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
      </div>

      {/* Bottom Control Bar */}
      <div className="flex flex-wrap items-center justify-center gap-2.5 border-t border-slate-800 bg-slate-900 px-4 py-3">
        <button
          type="button"
          onClick={() => void toggleMic()}
          className={`flex items-center gap-2 rounded-full font-semibold transition ${
            isNursery ? 'px-6 py-3.5 text-base' : 'px-4 py-2.5 text-xs'
          } ${micOn ? 'bg-slate-700 hover:bg-slate-600 text-white' : 'bg-red-600 hover:bg-red-500 text-white'}`}
        >
          {micOn ? <Mic className={isNursery ? 'w-6 h-6' : 'w-4 h-4'} /> : <MicOff className={isNursery ? 'w-6 h-6' : 'w-4 h-4'} />}
          {isFr ? (micOn ? 'Micro' : 'Muet') : (micOn ? 'Mic' : 'Muted')}
        </button>

        <button
          type="button"
          onClick={() => void toggleCam()}
          className={`flex items-center gap-2 rounded-full font-semibold transition ${
            isNursery ? 'px-6 py-3.5 text-base' : 'px-4 py-2.5 text-xs'
          } ${camOn ? 'bg-slate-700 hover:bg-slate-600 text-white' : 'bg-red-600 hover:bg-red-500 text-white'}`}
        >
          {camOn ? <Camera className={isNursery ? 'w-6 h-6' : 'w-4 h-4'} /> : <CameraOff className={isNursery ? 'w-6 h-6' : 'w-4 h-4'} />}
          {isFr ? 'Caméra' : 'Camera'}
        </button>

        <button
          type="button"
          onClick={toggleHand}
          className={`flex items-center gap-2 rounded-full font-semibold transition ${
            isNursery ? 'px-6 py-3.5 text-base' : 'px-4 py-2.5 text-xs'
          } ${handRaised ? 'bg-amber-500 text-slate-950' : 'bg-slate-700 hover:bg-slate-600 text-white'}`}
        >
          <Hand className={isNursery ? 'w-6 h-6' : 'w-4 h-4'} />
          {isFr ? 'Lever la main' : 'Raise Hand'}
        </button>

        {!isNursery && (
          <button
            type="button"
            onClick={() => void toggleScreenShare()}
            className={`flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold transition ${
              screenOn ? 'bg-emerald-600 text-white' : 'bg-slate-700 hover:bg-slate-600 text-white'
            }`}
          >
            <MonitorUp className="w-4 h-4" />
            {isFr ? 'Partager écran' : 'Share Screen'}
          </button>
        )}

        {permissions.canRecord && (
          <button
            type="button"
            onClick={() => void toggleRecording()}
            className={`flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold transition ${
              isRecording ? 'bg-red-600 text-white' : 'bg-slate-700 hover:bg-slate-600 text-white'
            }`}
          >
            <Radio className="w-4 h-4" />
            {isRecording ? (isFr ? 'Arrêter REC' : 'Stop Rec') : (isFr ? 'Enregistrer' : 'Record')}
          </button>
        )}

        {!isNursery && (
          <select
            value={quality}
            onChange={(e) => setQuality(e.target.value as VideoQualityPreset)}
            className="rounded-full bg-slate-800 border border-slate-700 px-3 py-2 text-xs text-slate-200"
            title={isFr ? 'Qualité réseau' : 'Bandwidth'}
          >
            <option value="AUTO">Auto</option>
            <option value="LOW">Low Data</option>
            <option value="AUDIO_ONLY">Audio Only</option>
            <option value="HD">HD</option>
          </select>
        )}

        <button
          type="button"
          onClick={onExit}
          className={`flex items-center gap-2 rounded-full bg-slate-700 hover:bg-slate-600 font-semibold text-white ${
            isNursery ? 'px-6 py-3.5 text-base' : 'px-4 py-2.5 text-xs'
          }`}
        >
          <PhoneOff className={isNursery ? 'w-6 h-6' : 'w-4 h-4'} />
          {isFr ? 'Quitter' : 'Leave'}
        </button>

        {isModerator && (
          <button
            type="button"
            onClick={() => {
              setShareRecTarget(null);
              setDeviceRecorderOpen(true);
            }}
            className="flex items-center gap-1.5 rounded-full bg-emerald-700 hover:bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white"
            title={isFr ? 'Enregistrer vidéo/audio sur mon appareil et envoyer aux élèves absents' : 'Record video/audio to your device and send to absent students'}
          >
            <HardDrive className="w-4 h-4" />
            {isFr ? 'Sauver sur appareil' : 'Record to Device'}
          </button>
        )}

        {isModerator && (
          <button
            type="button"
            onClick={() => void handleEndClass()}
            className="flex items-center gap-2 rounded-full bg-red-700 hover:bg-red-600 px-4 py-2.5 text-xs font-bold text-white"
          >
            {isFr ? 'Terminer pour tous' : 'End Class'}
          </button>
        )}
      </div>

      {deviceRecorderOpen && (
        <DeviceLessonRecorderModal
          classroomId={classroom.id}
          classroomTitle={classroom.title}
          language={language}
          existingRecording={shareRecTarget}
          liveStream={screenStreamRef.current || localStreamRef.current}
          onClose={() => {
            setDeviceRecorderOpen(false);
            setShareRecTarget(null);
            void loadRoomData();
          }}
          onSaved={() => void loadRoomData()}
        />
      )}
    </div>
  );
};

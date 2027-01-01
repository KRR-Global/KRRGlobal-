export type VideoQualityPreset = 'AUTO' | 'LOW' | 'AUDIO_ONLY' | 'HD';
export type EducationLevelCode = 'NURSERY' | 'PRIMARY' | 'SECONDARY';
export type ClassroomStatus = 'SCHEDULED' | 'LIVE' | 'PAUSED' | 'ENDED' | 'CANCELLED';

export interface VirtualClassroomItem {
  id: number;
  room_uuid: string;
  school_id: number;
  class_id: number | null;
  subject_id: number | null;
  education_level_code: EducationLevelCode;
  teacher_user_id: number;
  session_kind?: 'TEACHER_CLASS' | 'STUDENT_STUDY';
  title: string;
  description: string;
  objectives: string;
  required_materials: string;
  scheduled_start: string;
  scheduled_end: string;
  status: ClassroomStatus;
  started_at: string | null;
  ended_at: string | null;
  max_participants: number;
  waiting_room_enabled: number;
  room_locked: number;
  chat_enabled: number;
  student_mic_allowed: number;
  student_cam_allowed: number;
  student_screen_allowed: number;
  recording_enabled: number;
  recording_active: number;
  min_attendance_minutes: number;
  language: 'en' | 'fr';
  class_name?: string;
  subject_name?: string;
  teacher_name?: string;
  participant_count?: number;
  recording_count?: number;
  material_count?: number;
  online_count?: number;
}

export interface ClassroomParticipant {
  id: number;
  user_id: number;
  full_name: string;
  email?: string;
  role?: string;
  role_in_room: 'TEACHER' | 'CO_TEACHER' | 'STUDENT' | 'OBSERVER';
  admission_status: 'WAITING' | 'ADMITTED' | 'REMOVED' | 'BANNED';
  is_muted_by_host: number;
  can_draw_whiteboard: number;
  can_share_screen: number;
  hand_raised: number;
  hand_raised_at: string | null;
  joined_at: string | null;
  left_at: string | null;
  total_duration_seconds: number;
  reconnect_count: number;
  attendance_status: 'PRESENT' | 'LATE' | 'PARTIAL' | 'ABSENT';
  guardian_consent_verified: number;
  connection_quality: string;
  engagement_events_count: number;
  notes?: string;
  is_online?: boolean;
}

export interface JoinTokenResponse {
  mode: 'LIVEKIT' | 'WEBRTC_DIRECT';
  classroom: VirtualClassroomItem;
  roleInRoom: 'TEACHER' | 'CO_TEACHER' | 'STUDENT' | 'OBSERVER';
  isModerator: boolean;
  admissionStatus: 'WAITING' | 'ADMITTED' | 'REMOVED' | 'BANNED';
  permissions: {
    canDrawWhiteboard: boolean;
    canShareScreen: boolean;
    canChat: boolean;
    isMutedByHost: boolean;
    studentMicAllowed: boolean;
    studentCamAllowed: boolean;
    canRecord: boolean;
  };
  livekit: { url: string; token: string } | null;
  iceServers: RTCIceServer[];
  defaultVideoQuality: VideoQualityPreset;
  wsPath: string;
}

export type ClassroomLayoutMode =
  | 'FULL_CLASSROOM'
  | 'FULLSCREEN_WHITEBOARD'
  | 'PRESENTATION'
  | 'SPEAKER'
  | 'GRID'
  | 'SPLIT_SCREEN';

export type WhiteboardMode = 'TEACHER_ONLY' | 'COLLABORATIVE' | 'READ_ONLY';

export type WhiteboardBackground =
  | 'plain'
  | 'dark'
  | 'grid'
  | 'dotted'
  | 'lined'
  | 'graph'
  | 'isometric'
  | 'handwriting';

export interface WhiteboardPoint {
  x: number;
  y: number;
  p?: number;
}

export interface WhiteboardStroke {
  id: string;
  tool:
    | 'pen'
    | 'pencil'
    | 'highlighter'
    | 'marker'
    | 'calligraphy'
    | 'eraser'
    | 'line'
    | 'arrow'
    | 'dimension'
    | 'rect'
    | 'circle'
    | 'triangle'
    | 'polygon'
    | 'text'
    | 'equation'
    | 'image'
    | 'table';
  color: string;
  fillColor?: string;
  width: number;
  opacity?: number;
  dash?: 'solid' | 'dashed' | 'dotted';
  points?: WhiteboardPoint[];
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  text?: string;
  fontSize?: number;
  fontFamily?: string;
  dataUrl?: string;
  fileUuid?: string;
  w?: number;
  h?: number;
  rotation?: number;
  locked?: boolean;
  groupId?: string;
  zIndex?: number;
  rows?: number;
  cols?: number;
  cells?: string[];
  label?: string;
  createdBy?: number;
  updatedAt?: number;
}

export interface WhiteboardPage {
  id: string;
  name: string;
  background: WhiteboardBackground;
  bgColor?: string;
  gridColor?: string;
  gridSize?: number;
  pdfAssetUuid?: string;
  pdfPageNumber?: number;
  pdfBgDataUrl?: string;
  strokes: WhiteboardStroke[];
}

export interface WhiteboardRemoteCursor {
  userId: number;
  userName: string;
  x: number;
  y: number;
  pageIndex: number;
  tool: string;
  color: string;
  lastSeenMs: number;
}

export interface WhiteboardVersionItem {
  id: number;
  version_number: number;
  label: string;
  active_page_index: number;
  created_by: number | null;
  created_by_name?: string;
  created_at: string;
}

export interface WhiteboardAssetItem {
  id: number;
  file_uuid: string;
  asset_type: 'PDF' | 'IMAGE';
  original_filename: string;
  page_count: number;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

export interface WhiteboardLibraryItem {
  id: number;
  classroom_id: number;
  title: string;
  board_mode: WhiteboardMode;
  subject_id: number | null;
  class_id: number | null;
  term_label: string;
  is_archived: number;
  is_published_to_students: number;
  presentation_sync: number;
  page_count: number;
  version: number;
  version_count: number;
  last_saved_at: string | null;
  updated_at: string;
  classroom_title: string;
  classroom_status: ClassroomStatus;
  education_level_code: EducationLevelCode;
  teacher_name?: string;
  class_name?: string;
  subject_name?: string;
}

export interface WhiteboardSchoolLimits {
  enabled: boolean;
  maxPages: number;
  maxAssetMb: number;
  pdfImportEnabled: boolean;
  allowedTemplates: string[];
}

export interface ClassroomQuestion {
  id: number;
  classroom_id: number;
  asked_by: number;
  asked_by_name: string;
  question_text: string;
  answer_text: string;
  answered_by: number | null;
  answered_by_name: string;
  status: 'OPEN' | 'ANSWERED' | 'DISMISSED';
  is_pinned: number;
  upvote_count: number;
  has_upvoted: boolean;
  created_at: string;
  answered_at: string | null;
}

export interface ClassroomTimerState {
  mode: 'countdown' | 'stopwatch' | 'break';
  running: boolean;
  secondsRemaining: number;
  startedAtMs: number | null;
  label: string;
}

export interface ClassroomMessage {
  id: number;
  sender_user_id: number;
  recipient_user_id: number | null;
  sender_name: string;
  sender_role: string;
  body: string;
  reactions: Record<string, number[]>;
  is_deleted: number;
  created_at: string;
}

export interface ClassroomPoll {
  id: number;
  title: string;
  poll_type: 'MCQ' | 'TRUE_FALSE' | 'SHORT_ANSWER';
  options: string[];
  correct_answer: string;
  time_limit_seconds: number;
  status: 'DRAFT' | 'ACTIVE' | 'CLOSED';
  responseCount: number;
  myResponse: { answer_text: string; is_correct: number | null; teacher_score: number | null; teacher_feedback: string } | null;
  responses: Array<{
    id: number;
    user_id: number;
    full_name: string;
    answer_text: string;
    is_correct: number | null;
    teacher_score: number | null;
    teacher_feedback: string;
  }>;
}

export interface ClassroomMaterial {
  id: number;
  title: string;
  description: string;
  material_type: 'NOTE' | 'PDF' | 'SLIDES' | 'IMAGE' | 'VIDEO' | 'ASSIGNMENT' | 'LINK';
  file_uuid: string;
  external_url: string;
  due_date: string | null;
  max_score: number;
  uploaded_by_name?: string;
  submission_count?: number;
  created_at: string;
}

export interface ClassroomRecording {
  id: number;
  title: string;
  provider: string;
  file_uuid: string;
  duration_seconds: number;
  size_bytes: number;
  status: string;
  available_to_students: number;
  expires_at: string | null;
  created_at: string;
}

export interface BreakoutRoom {
  id: number;
  name: string;
  assigned_user_ids: number[];
  duration_minutes: number;
  ends_at: string | null;
  status: 'OPEN' | 'CLOSED';
}

export interface AbsentStudentRecipient {
  user_id: number;
  student_id: number | null;
  full_name: string;
  email: string;
  attendance_status: 'PRESENT' | 'LATE' | 'PARTIAL' | 'ABSENT';
  total_duration_seconds: number;
  parent_user_id: number | null;
  parent_name: string;
}

import type { IncomingMessage, Server as HttpServer } from 'http';
import { URL } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { db } from '../db.ts';
import {
  hashToken,
  isAllowedSuperAdminEmailAsync,
  parseCookieHeader,
  SESSION_COOKIE_NAME,
  type AuthUser,
} from '../security.ts';
import { resolveUserRbacContext } from './rbacService.ts';
import {
  canUserAccessClassroom,
  computeAttendanceStatus,
  createWhiteboardVersionSnapshot,
  ensureDefaultWhiteboard,
  getClassroomById,
  getSchoolVirtualClassroomConfig,
  isClassroomModerator,
  logClassroomEvent,
  normalizeWhiteboardMode,
  nowUtcSql,
  safeJsonParse,
  type RoomRole,
} from './virtualClassroomService.ts';

interface ConnectedClient {
  ws: WebSocket;
  classroomId: number;
  schoolId: number;
  userId: number;
  userName: string;
  roleInRoom: RoomRole;
  isModerator: boolean;
  connectedAtMs: number;
  lastFlushMs: number;
  breakoutRoomId: number | null;
}

const roomClients = new Map<number, Set<ConnectedClient>>();
let attachedWss: WebSocketServer | null = null;

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // ignore send errors on closing socket
    }
  }
}

export function broadcastToClassroom(
  classroomId: number,
  event: Record<string, unknown>,
  options?: { excludeUserId?: number; targetUserIds?: number[]; moderatorsOnly?: boolean }
): void {
  const set = roomClients.get(classroomId);
  if (!set || set.size === 0) return;
  const serialized = JSON.stringify(event);
  for (const client of set) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;
    if (options?.excludeUserId && client.userId === options.excludeUserId) continue;
    if (options?.moderatorsOnly && !client.isModerator) continue;
    if (options?.targetUserIds && !options.targetUserIds.includes(client.userId)) continue;
    try {
      client.ws.send(serialized);
    } catch {
      // ignore closed socket
    }
  }
}

export function getOnlineUserIds(classroomId: number): number[] {
  const set = roomClients.get(classroomId);
  if (!set) return [];
  return Array.from(new Set(Array.from(set).map((c) => c.userId)));
}

export function disconnectUserFromClassroom(classroomId: number, userId: number, reason: string): void {
  const set = roomClients.get(classroomId);
  if (!set) return;
  for (const client of set) {
    if (client.userId === userId) {
      sendJson(client.ws, { type: 'room:kicked', reason });
      try {
        client.ws.close(4003, reason.slice(0, 100));
      } catch {
        // ignore
      }
    }
  }
}

async function authenticateWsRequest(req: IncomingMessage, url: URL): Promise<AuthUser | null> {
  const queryToken = String(url.searchParams.get('token') || '').trim();
  const authHeader = String(req.headers.authorization || '').trim();
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = String(cookies[SESSION_COOKIE_NAME] || '').trim();
  const token = queryToken || bearerToken || cookieToken;
  if (!token) return null;

  const row = (await db
    .prepare(
      `SELECT u.id, u.school_id, u.full_name, u.email, u.username, u.phone, u.role, u.language,
              u.mfa_enabled, u.email_verified, u.duty_post_id, u.department_id, u.portal_key,
              u.must_change_password, u.last_login_at, u.is_active, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(hashToken(token))) as Record<string, unknown> | undefined;

  if (!row || !Number(row.is_active)) return null;
  if (new Date(String(row.expires_at)).getTime() < Date.now()) return null;

  const role = String(row.role);
  const email = String(row.email);
  const isSuperAllowed = role === 'platform_super_admin' ? await isAllowedSuperAdminEmailAsync(email) : false;
  if (role === 'platform_super_admin' && !isSuperAllowed) return null;

  const rbac = await resolveUserRbacContext({
    id: Number(row.id),
    school_id: row.school_id === null ? null : Number(row.school_id),
    role,
    duty_post_id: row.duty_post_id === null ? null : Number(row.duty_post_id),
    portal_key: String(row.portal_key || ''),
  });

  return {
    id: Number(row.id),
    school_id: row.school_id === null ? null : Number(row.school_id),
    full_name: String(row.full_name || ''),
    email,
    username: String(row.username || ''),
    phone: String(row.phone || ''),
    role,
    language: row.language === 'fr' ? 'fr' : 'en',
    mfa_enabled: Number(row.mfa_enabled ?? 0),
    email_verified: Number(row.email_verified ?? 0),
    duty_post_id: row.duty_post_id === null ? null : Number(row.duty_post_id),
    department_id: row.department_id === null ? null : Number(row.department_id),
    portal_key: String(row.portal_key || ''),
    must_change_password: Number(row.must_change_password ?? 0),
    last_login_at: row.last_login_at ? String(row.last_login_at) : null,
    permissions: rbac.permissions,
    assignedRoles: rbac.assignedRoles,
    dutyPost: rbac.dutyPost,
    assignedPortal: rbac.assignedPortal,
    portalRouteSlug: rbac.portalRouteSlug,
    portalIsActive: rbac.portalIsActive,
    authorizedPortals: rbac.authorizedPortals,
    portalNeedsConfig: rbac.portalNeedsConfig,
    superAdminAllowlistVerified: isSuperAllowed,
  };
}

async function flushParticipantDuration(client: ConnectedClient, leaving: boolean): Promise<void> {
  const nowMs = Date.now();
  const deltaSec = Math.max(0, Math.min(3600, Math.floor((nowMs - client.lastFlushMs) / 1000)));
  client.lastFlushMs = nowMs;

  try {
    const room = await getClassroomById(client.classroomId);
    const pRow = (await db
      .prepare(
        `SELECT total_duration_seconds, joined_at, attendance_override
         FROM virtual_classroom_participants
         WHERE classroom_id = ? AND user_id = ?`
      )
      .get(client.classroomId, client.userId)) as
      | { total_duration_seconds: number; joined_at: string | null; attendance_override: number }
      | undefined;

    if (!pRow) return;
    const newTotal = Number(pRow.total_duration_seconds ?? 0) + deltaSec;
    const nowSql = nowUtcSql();
    const status =
      Number(pRow.attendance_override ?? 0) === 1
        ? undefined
        : computeAttendanceStatus({
            durationSeconds: newTotal,
            minAttendanceMinutes: Number(room?.min_attendance_minutes ?? 15),
            startedAt: room?.started_at ?? null,
            joinedAt: pRow.joined_at ?? nowSql,
          });

    if (status) {
      await db
        .prepare(
          `UPDATE virtual_classroom_participants
           SET total_duration_seconds = ?, last_seen_at = ?, ${leaving ? 'left_at = ?,' : ''} attendance_status = ?
           WHERE classroom_id = ? AND user_id = ?`
        )
        .run(
          ...(leaving
            ? [newTotal, nowSql, nowSql, status, client.classroomId, client.userId]
            : [newTotal, nowSql, status, client.classroomId, client.userId])
        );
    } else {
      await db
        .prepare(
          `UPDATE virtual_classroom_participants
           SET total_duration_seconds = ?, last_seen_at = ?${leaving ? ', left_at = ?' : ''}
           WHERE classroom_id = ? AND user_id = ?`
        )
        .run(
          ...(leaving
            ? [newTotal, nowSql, nowSql, client.classroomId, client.userId]
            : [newTotal, nowSql, client.classroomId, client.userId])
        );
    }
  } catch (err) {
    console.warn('[VirtualClassroom WS] Duration flush warning:', (err as Error).message);
  }
}

async function handleClientMessage(client: ConnectedClient, rawText: string): Promise<void> {
  if (rawText.length > 512_000) {
    sendJson(client.ws, { type: 'error', error: 'Message payload too large.' });
    return;
  }
  let msg: Record<string, unknown>;
  try {
    msg = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    return;
  }
  const type = String(msg.type || '');

  if (type === 'ping') {
    await flushParticipantDuration(client, false);
    sendJson(client.ws, { type: 'pong', ts: Date.now() });
    return;
  }

  const room = await getClassroomById(client.classroomId);
  if (!room) return;

  const participant = (await db
    .prepare(
      `SELECT admission_status, can_draw_whiteboard, hand_raised, is_muted_by_host
       FROM virtual_classroom_participants
       WHERE classroom_id = ? AND user_id = ?`
    )
    .get(client.classroomId, client.userId)) as
    | { admission_status: string; can_draw_whiteboard: number; hand_raised: number; is_muted_by_host: number }
    | undefined;

  if (!client.isModerator && participant && participant.admission_status !== 'ADMITTED') {
    sendJson(client.ws, { type: 'error', error: 'Waiting for host admission.' });
    return;
  }

  if (type === 'webrtc:signal') {
    const toUserId = Number(msg.toUserId || 0);
    const signalPayload = msg.signal;
    if (!toUserId || !signalPayload) return;
    // Relay strictly to the target user within the exact same classroom room
    broadcastToClassroom(
      client.classroomId,
      {
        type: 'webrtc:signal',
        fromUserId: client.userId,
        fromUserName: client.userName,
        fromRole: client.roleInRoom,
        signal: signalPayload,
      },
      { targetUserIds: [toUserId] }
    );
    return;
  }

  if (type === 'hand:toggle') {
    const raised = msg.raised === true || msg.raised === 1 ? 1 : 0;
    const nowSql = raised ? nowUtcSql() : null;
    await db
      .prepare(
        `UPDATE virtual_classroom_participants
         SET hand_raised = ?, hand_raised_at = ?, engagement_events_count = engagement_events_count + ?
         WHERE classroom_id = ? AND user_id = ?`
      )
      .run(raised, nowSql, raised ? 1 : 0, client.classroomId, client.userId);
    broadcastToClassroom(client.classroomId, {
      type: 'hand:updated',
      userId: client.userId,
      userName: client.userName,
      handRaised: Boolean(raised),
      handRaisedAt: nowSql,
    });
    return;
  }

  if (type === 'chat:send') {
    if (!client.isModerator && Number(room.chat_enabled) !== 1) {
      sendJson(client.ws, { type: 'error', error: 'Chat is currently disabled by the teacher.' });
      return;
    }
    const body = String(msg.body || '').trim().slice(0, 2000);
    if (!body) return;
    const recipientUserId = msg.recipientUserId ? Number(msg.recipientUserId) : null;
    const breakoutRoomId = msg.breakoutRoomId ? Number(msg.breakoutRoomId) : null;
    const inserted = await db
      .prepare(
        `INSERT INTO virtual_classroom_messages (
           classroom_id, school_id, breakout_room_id, sender_user_id, recipient_user_id,
           sender_name, sender_role, body
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING id, created_at`
      )
      .get(
        client.classroomId,
        client.schoolId,
        breakoutRoomId,
        client.userId,
        recipientUserId,
        client.userName,
        client.roleInRoom,
        body
      ) as { id: number; created_at: string };

    await db
      .prepare(
        `UPDATE virtual_classroom_participants
         SET engagement_events_count = engagement_events_count + 1
         WHERE classroom_id = ? AND user_id = ?`
      )
      .run(client.classroomId, client.userId);

    const outEvent = {
      type: 'chat:message',
      message: {
        id: inserted.id,
        classroom_id: client.classroomId,
        breakout_room_id: breakoutRoomId,
        sender_user_id: client.userId,
        recipient_user_id: recipientUserId,
        sender_name: client.userName,
        sender_role: client.roleInRoom,
        body,
        reactions: {},
        is_deleted: 0,
        created_at: inserted.created_at,
      },
    };
    if (recipientUserId) {
      // Private message: deliver strictly to sender, recipient, and room teacher/host
      broadcastToClassroom(client.classroomId, outEvent, {
        targetUserIds: [client.userId, recipientUserId, room.teacher_user_id],
      });
    } else {
      broadcastToClassroom(client.classroomId, outEvent);
    }
    return;
  }

  if (type === 'reaction:send') {
    const allowedEmojis = ['👍', '👏', '❤️', '🎉', '❓', '✋', '😄', '💡'];
    const emoji = String(msg.emoji || '');
    if (!allowedEmojis.includes(emoji)) return;
    broadcastToClassroom(client.classroomId, {
      type: 'reaction:received',
      id: `${client.userId}-${Date.now()}`,
      userId: client.userId,
      userName: client.userName,
      emoji,
    });
    return;
  }

  if (type === 'timer:update') {
    if (!client.isModerator) {
      sendJson(client.ws, { type: 'error', error: 'Only teachers can control the classroom timer.' });
      return;
    }
    const mode = msg.mode === 'stopwatch' || msg.mode === 'break' ? msg.mode : 'countdown';
    broadcastToClassroom(client.classroomId, {
      type: 'timer:updated',
      mode,
      running: Boolean(msg.running),
      secondsRemaining: Math.max(0, Math.min(14400, Number(msg.secondsRemaining ?? 0))),
      startedAtMs: msg.running ? Date.now() : null,
      label: String(msg.label || '').slice(0, 80),
      updatedBy: client.userId,
    });
    return;
  }

  if (type === 'room:pin_video') {
    if (!client.isModerator) return;
    broadcastToClassroom(client.classroomId, {
      type: 'room:pinned',
      targetUserId: msg.targetUserId ? Number(msg.targetUserId) : null,
      byUserId: client.userId,
    });
    return;
  }

  if (type === 'whiteboard:cursor') {
    const x = Number(msg.x);
    const y = Number(msg.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    broadcastToClassroom(
      client.classroomId,
      {
        type: 'whiteboard:cursor',
        userId: client.userId,
        userName: client.userName,
        x,
        y,
        pageIndex: Number.isFinite(Number(msg.pageIndex)) ? Number(msg.pageIndex) : 0,
        tool: String(msg.tool || 'pen').slice(0, 20),
        color: String(msg.color || '#059669').slice(0, 20),
      },
      { excludeUserId: client.userId }
    );
    return;
  }

  if (type === 'whiteboard:sync:request') {
    const wb = await ensureDefaultWhiteboard(client.classroomId, client.schoolId, client.userId);
    const pages = safeJsonParse<Array<Record<string, unknown>>>(wb.pages_json, [
      { id: 'page-1', name: 'Page 1', background: 'plain', strokes: [] },
    ]);
    sendJson(client.ws, {
      type: 'whiteboard:state',
      title: String(wb.title || 'Main Whiteboard'),
      boardMode: normalizeWhiteboardMode(wb.board_mode),
      presentationSync: Number(wb.presentation_sync ?? 1) === 1,
      pages,
      activePageIndex: Math.max(0, Math.min(pages.length - 1, Number(wb.active_page_index ?? 0))),
      version: Number(wb.version ?? 1),
    });
    return;
  }

  if (
    type === 'whiteboard:stroke' ||
    type === 'whiteboard:object:upsert' ||
    type === 'whiteboard:object:delete' ||
    type === 'whiteboard:batch' ||
    type === 'whiteboard:clear' ||
    type === 'whiteboard:page' ||
    type === 'whiteboard:pages:sync' ||
    type === 'whiteboard:mode'
  ) {
    const wb = await ensureDefaultWhiteboard(client.classroomId, client.schoolId, client.userId);
    const boardMode = normalizeWhiteboardMode(wb.board_mode);
    const studentAllowedByMode =
      boardMode === 'COLLABORATIVE'
        ? true
        : boardMode === 'READ_ONLY'
          ? false
          : Number(participant?.can_draw_whiteboard ?? 0) === 1;
    const canDraw = client.isModerator || studentAllowedByMode;

    if (type === 'whiteboard:mode') {
      if (!client.isModerator) {
        sendJson(client.ws, { type: 'error', error: 'Only teachers can change whiteboard collaboration mode.' });
        return;
      }
      const nextMode = normalizeWhiteboardMode(msg.boardMode);
      const nextSync = msg.presentationSync === undefined ? Number(wb.presentation_sync ?? 1) : msg.presentationSync ? 1 : 0;
      await db
        .prepare(
          `UPDATE virtual_classroom_whiteboards
           SET board_mode = ?, presentation_sync = ?, updated_by = ?, updated_at = ?
           WHERE classroom_id = ?`
        )
        .run(nextMode, nextSync, client.userId, nowUtcSql(), client.classroomId);
      broadcastToClassroom(client.classroomId, {
        type: 'whiteboard:mode',
        boardMode: nextMode,
        presentationSync: nextSync === 1,
        updatedBy: client.userId,
      });
      return;
    }

    if (!canDraw) {
      sendJson(client.ws, { type: 'error', error: 'Whiteboard editing is currently locked.' });
      return;
    }

    const schoolCfg = await getSchoolVirtualClassroomConfig(client.schoolId);
    const maxPages = Math.max(5, Math.min(100, schoolCfg.whiteboard_max_pages || 40));

    type RawPage = { id: string; name: string; background: string; strokes: Array<Record<string, unknown>> } & Record<string, unknown>;
    const pages = safeJsonParse<RawPage[]>(wb.pages_json, [
      { id: 'page-1', name: 'Page 1', background: 'plain', strokes: [] },
    ]);
    let activeIdx = Number(wb.active_page_index ?? 0);
    if (activeIdx < 0 || activeIdx >= pages.length) activeIdx = 0;

    if (type === 'whiteboard:stroke' && msg.stroke && typeof msg.stroke === 'object') {
      const targetIdx = Number.isFinite(Number(msg.pageIndex)) ? Number(msg.pageIndex) : activeIdx;
      const stroke = msg.stroke as Record<string, unknown>;
      if (pages[targetIdx]) {
        const list = Array.isArray(pages[targetIdx].strokes) ? pages[targetIdx].strokes : [];
        const sid = stroke.id ? String(stroke.id) : '';
        const existingIdx = sid ? list.findIndex((o) => String(o?.id || '') === sid) : -1;
        if (existingIdx >= 0) list[existingIdx] = stroke;
        else list.push(stroke);
        pages[targetIdx].strokes = list.slice(-2500);
        await db
          .prepare(
            `UPDATE virtual_classroom_whiteboards
             SET pages_json = ?, version = version + 1, updated_by = ?, updated_at = ?, last_saved_at = ?
             WHERE classroom_id = ?`
          )
          .run(JSON.stringify(pages), client.userId, nowUtcSql(), nowUtcSql(), client.classroomId);
        broadcastToClassroom(
          client.classroomId,
          {
            type: 'whiteboard:object:upsert',
            pageIndex: targetIdx,
            object: stroke,
            updatedBy: client.userId,
          },
          { excludeUserId: client.userId }
        );
      }
      return;
    }

    if (type === 'whiteboard:object:upsert' && msg.object && typeof msg.object === 'object') {
      const targetIdx = Number.isFinite(Number(msg.pageIndex)) ? Number(msg.pageIndex) : activeIdx;
      const obj = msg.object as Record<string, unknown>;
      const oid = String(obj.id || '').trim();
      if (pages[targetIdx] && oid) {
        const list = Array.isArray(pages[targetIdx].strokes) ? pages[targetIdx].strokes : [];
        const existingIdx = list.findIndex((o) => String(o?.id || '') === oid);
        if (existingIdx >= 0) list[existingIdx] = obj;
        else list.push(obj);
        pages[targetIdx].strokes = list.slice(-2500);
        await db
          .prepare(
            `UPDATE virtual_classroom_whiteboards
             SET pages_json = ?, version = version + 1, updated_by = ?, updated_at = ?, last_saved_at = ?
             WHERE classroom_id = ?`
          )
          .run(JSON.stringify(pages), client.userId, nowUtcSql(), nowUtcSql(), client.classroomId);
        broadcastToClassroom(
          client.classroomId,
          {
            type: 'whiteboard:object:upsert',
            pageIndex: targetIdx,
            object: obj,
            updatedBy: client.userId,
          },
          { excludeUserId: client.userId }
        );
      }
      return;
    }

    if (type === 'whiteboard:object:delete') {
      const targetIdx = Number.isFinite(Number(msg.pageIndex)) ? Number(msg.pageIndex) : activeIdx;
      const ids = Array.isArray(msg.objectIds)
        ? msg.objectIds.map(String)
        : msg.objectId
          ? [String(msg.objectId)]
          : [];
      if (pages[targetIdx] && ids.length > 0) {
        const idSet = new Set(ids);
        pages[targetIdx].strokes = (pages[targetIdx].strokes || []).filter(
          (o) => !idSet.has(String(o?.id || ''))
        );
        await db
          .prepare(
            `UPDATE virtual_classroom_whiteboards
             SET pages_json = ?, version = version + 1, updated_by = ?, updated_at = ?, last_saved_at = ?
             WHERE classroom_id = ?`
          )
          .run(JSON.stringify(pages), client.userId, nowUtcSql(), nowUtcSql(), client.classroomId);
        broadcastToClassroom(
          client.classroomId,
          {
            type: 'whiteboard:object:delete',
            pageIndex: targetIdx,
            objectIds: ids,
            updatedBy: client.userId,
          },
          { excludeUserId: client.userId }
        );
      }
      return;
    }

    if (type === 'whiteboard:batch') {
      const targetIdx = Number.isFinite(Number(msg.pageIndex)) ? Number(msg.pageIndex) : activeIdx;
      if (pages[targetIdx]) {
        let list = Array.isArray(pages[targetIdx].strokes) ? [...pages[targetIdx].strokes] : [];
        const deleteIds = Array.isArray(msg.deleteIds) ? msg.deleteIds.map(String) : [];
        if (deleteIds.length > 0) {
          const delSet = new Set(deleteIds);
          list = list.filter((o) => !delSet.has(String(o?.id || '')));
        }
        const upserts = Array.isArray(msg.upserts) ? (msg.upserts as Array<Record<string, unknown>>) : [];
        for (const obj of upserts) {
          const oid = String(obj?.id || '');
          if (!oid) continue;
          const idx = list.findIndex((o) => String(o?.id || '') === oid);
          if (idx >= 0) list[idx] = obj;
          else list.push(obj);
        }
        pages[targetIdx].strokes = list.slice(-2500);
        await db
          .prepare(
            `UPDATE virtual_classroom_whiteboards
             SET pages_json = ?, version = version + 1, updated_by = ?, updated_at = ?, last_saved_at = ?
             WHERE classroom_id = ?`
          )
          .run(JSON.stringify(pages), client.userId, nowUtcSql(), nowUtcSql(), client.classroomId);
        broadcastToClassroom(
          client.classroomId,
          {
            type: 'whiteboard:batch',
            pageIndex: targetIdx,
            upserts,
            deleteIds,
            updatedBy: client.userId,
          },
          { excludeUserId: client.userId }
        );
      }
      return;
    }

    if (type === 'whiteboard:clear') {
      const targetIdx = Number.isFinite(Number(msg.pageIndex)) ? Number(msg.pageIndex) : activeIdx;
      if (pages[targetIdx]) {
        // Auto-save snapshot before clearing so teacher can always restore accidental clears
        if ((pages[targetIdx].strokes || []).length > 0) {
          void createWhiteboardVersionSnapshot({
            whiteboardId: Number(wb.id),
            classroomId: client.classroomId,
            schoolId: client.schoolId,
            label: `Before clearing ${pages[targetIdx].name || `Page ${targetIdx + 1}`}`,
            pagesJson: JSON.stringify(pages),
            activePageIndex: activeIdx,
            versionNumber: Number(wb.version ?? 1),
            userId: client.userId,
          });
        }
        pages[targetIdx].strokes = [];
        await db
          .prepare(
            `UPDATE virtual_classroom_whiteboards
             SET pages_json = ?, version = version + 1, updated_by = ?, updated_at = ?, last_saved_at = ?
             WHERE classroom_id = ?`
          )
          .run(JSON.stringify(pages), client.userId, nowUtcSql(), nowUtcSql(), client.classroomId);
        broadcastToClassroom(client.classroomId, {
          type: 'whiteboard:clear',
          pageIndex: targetIdx,
          updatedBy: client.userId,
        });
      }
      return;
    }

    if (type === 'whiteboard:page') {
      if (msg.action === 'add' && pages.length < maxPages) {
        const bg = String(msg.background || 'plain');
        pages.push({
          id: `page-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: `Page ${pages.length + 1}`,
          background: bg,
          strokes: [],
        });
        activeIdx = pages.length - 1;
      } else if (Number.isFinite(Number(msg.pageIndex))) {
        activeIdx = Math.max(0, Math.min(pages.length - 1, Number(msg.pageIndex)));
      }
      await db
        .prepare(
          `UPDATE virtual_classroom_whiteboards
           SET pages_json = ?, active_page_index = ?, version = version + 1, updated_by = ?, updated_at = ?, last_saved_at = ?
           WHERE classroom_id = ?`
        )
        .run(JSON.stringify(pages), activeIdx, client.userId, nowUtcSql(), nowUtcSql(), client.classroomId);
      broadcastToClassroom(client.classroomId, {
        type: 'whiteboard:state',
        pages,
        activePageIndex: activeIdx,
        boardMode,
        presentationSync: Number(wb.presentation_sync ?? 1) === 1,
      });
      return;
    }

    if (type === 'whiteboard:pages:sync' && Array.isArray(msg.pages)) {
      const nextPages = (msg.pages as RawPage[]).slice(0, maxPages);
      if (nextPages.length === 0) return;
      const nextActive = Math.max(0, Math.min(nextPages.length - 1, Number(msg.activePageIndex ?? 0)));
      await db
        .prepare(
          `UPDATE virtual_classroom_whiteboards
           SET pages_json = ?, active_page_index = ?, version = version + 1, updated_by = ?, updated_at = ?, last_saved_at = ?
           WHERE classroom_id = ?`
        )
        .run(JSON.stringify(nextPages), nextActive, client.userId, nowUtcSql(), nowUtcSql(), client.classroomId);
      broadcastToClassroom(
        client.classroomId,
        {
          type: 'whiteboard:state',
          pages: nextPages,
          activePageIndex: nextActive,
          boardMode,
          presentationSync: Number(wb.presentation_sync ?? 1) === 1,
        },
        { excludeUserId: client.userId }
      );
      return;
    }
    return;
  }

  if (type === 'presence:quality') {
    const q = String(msg.quality || 'GOOD').toUpperCase();
    const safeQ = q === 'POOR' || q === 'FAIR' || q === 'EXCELLENT' ? q : 'GOOD';
    await db
      .prepare(
        `UPDATE virtual_classroom_participants SET connection_quality = ? WHERE classroom_id = ? AND user_id = ?`
      )
      .run(safeQ, client.classroomId, client.userId);
    broadcastToClassroom(client.classroomId, {
      type: 'presence:quality',
      userId: client.userId,
      quality: safeQ,
    });
  }
}

export function attachVirtualClassroomWebSocket(server: HttpServer): WebSocketServer {
  if (attachedWss) return attachedWss;
  const wss = new WebSocketServer({ noServer: true });
  attachedWss = wss;

  server.on('upgrade', async (req, socket, head) => {
    try {
      const host = req.headers.host || 'localhost:3000';
      const url = new URL(req.url || '/', `http://${host}`);
      if (url.pathname !== '/ws/virtual-classroom') return;

      const classroomId = Number(url.searchParams.get('classroomId') || 0);
      if (!Number.isFinite(classroomId) || classroomId <= 0) {
        socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
        socket.destroy();
        return;
      }

      const user = await authenticateWsRequest(req, url);
      if (!user) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      const room = await getClassroomById(classroomId);
      if (!room) {
        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
      }

      const access = await canUserAccessClassroom(user, room);
      if (!access.allowed) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      const isMod = isClassroomModerator(user, room);
      const existingPart = (await db
        .prepare(
          `SELECT admission_status, joined_at FROM virtual_classroom_participants WHERE classroom_id = ? AND user_id = ?`
        )
        .get(room.id, user.id)) as { admission_status: string; joined_at: string | null } | undefined;

      if (!isMod && (existingPart?.admission_status === 'BANNED' || existingPart?.admission_status === 'REMOVED')) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      if (!isMod && Number(room.room_locked) === 1 && existingPart?.admission_status !== 'ADMITTED') {
        socket.write('HTTP/1.1 423 Locked\r\n\r\n');
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req, { user, room, roleInRoom: access.roleInRoom, isMod, existingPart });
      });
    } catch (err) {
      console.error('[VirtualClassroom WS] Upgrade error:', err);
      try {
        socket.write('HTTP/1.1 500 Internal Server Error\r\n\r\n');
        socket.destroy();
      } catch {
        // ignore
      }
    }
  });

  wss.on(
    'connection',
    async (
      ws: WebSocket,
      _req: IncomingMessage,
      ctx: {
        user: AuthUser;
        room: Awaited<ReturnType<typeof getClassroomById>>;
        roleInRoom: RoomRole;
        isMod: boolean;
        existingPart?: { admission_status: string; joined_at: string | null };
      }
    ) => {
      if (!ctx.room) {
        ws.close(1011, 'Room not found');
        return;
      }
      const room = ctx.room;
      const user = ctx.user;
      const nowSql = nowUtcSql();
      const admissionStatus = ctx.isMod
        ? 'ADMITTED'
        : ctx.existingPart?.admission_status === 'ADMITTED'
          ? 'ADMITTED'
          : Number(room.waiting_room_enabled) === 1
            ? 'WAITING'
            : 'ADMITTED';

      await db
        .prepare(
          `INSERT INTO virtual_classroom_participants (
             classroom_id, school_id, user_id, role_in_room, admission_status,
             can_draw_whiteboard, joined_at, last_seen_at, reconnect_count, attendance_status
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
           ON CONFLICT (classroom_id, user_id) DO UPDATE SET
             last_seen_at = EXCLUDED.last_seen_at,
             joined_at = COALESCE(virtual_classroom_participants.joined_at, EXCLUDED.joined_at),
             reconnect_count = virtual_classroom_participants.reconnect_count + CASE WHEN virtual_classroom_participants.joined_at IS NOT NULL THEN 1 ELSE 0 END,
             role_in_room = EXCLUDED.role_in_room,
             can_draw_whiteboard = GREATEST(virtual_classroom_participants.can_draw_whiteboard, EXCLUDED.can_draw_whiteboard)`
        )
        .run(
          room.id,
          room.school_id,
          user.id,
          ctx.roleInRoom,
          admissionStatus,
          ctx.isMod ? 1 : 0,
          admissionStatus === 'ADMITTED' ? nowSql : null,
          nowSql,
          admissionStatus === 'ADMITTED' ? 'PARTIAL' : 'ABSENT'
        );

      const client: ConnectedClient = {
        ws,
        classroomId: room.id,
        schoolId: room.school_id,
        userId: user.id,
        userName: user.full_name,
        roleInRoom: ctx.roleInRoom,
        isModerator: ctx.isMod,
        connectedAtMs: Date.now(),
        lastFlushMs: Date.now(),
        breakoutRoomId: null,
      };

      let set = roomClients.get(room.id);
      if (!set) {
        set = new Set();
        roomClients.set(room.id, set);
      }
      set.add(client);

      sendJson(ws, {
        type: 'presence:sync',
        classroomId: room.id,
        admissionStatus,
        onlineUserIds: getOnlineUserIds(room.id),
      });

      broadcastToClassroom(
        room.id,
        {
          type: 'presence:joined',
          userId: user.id,
          userName: user.full_name,
          roleInRoom: ctx.roleInRoom,
          admissionStatus,
          onlineUserIds: getOnlineUserIds(room.id),
        },
        { excludeUserId: user.id }
      );

      void logClassroomEvent({
        classroomId: room.id,
        schoolId: room.school_id,
        actorUserId: user.id,
        eventType: 'USER_CONNECTED_WS',
        details: { roleInRoom: ctx.roleInRoom, admissionStatus },
      });

      ws.on('message', (data) => {
        void handleClientMessage(client, data.toString('utf8'));
      });

      ws.on('close', () => {
        const curSet = roomClients.get(room.id);
        if (curSet) {
          curSet.delete(client);
          if (curSet.size === 0) roomClients.delete(room.id);
        }
        void flushParticipantDuration(client, true);
        broadcastToClassroom(room.id, {
          type: 'presence:left',
          userId: user.id,
          onlineUserIds: getOnlineUserIds(room.id),
        });
      });

      ws.on('error', () => {
        // handled on close
      });
    }
  );

  return wss;
}

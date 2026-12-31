import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  Compass,
  Copy,
  Download,
  Eraser,
  FileText,
  FileUp,
  Grid,
  Hand,
  Hexagon,
  Highlighter,
  History,
  Image as ImageIcon,
  Layers,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  MousePointer2,
  Pen,
  Pencil,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  Save,
  Scissors,
  Shapes,
  Sigma,
  Square,
  Table2,
  Trash2,
  Triangle,
  Type,
  Undo2,
  Unlock,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { apiFormData, apiJson, getAuthToken, openBlobDocument } from '../../api';
import {
  drawBoardBackground,
  getStrokeBounds,
  pointInBounds,
  renderPdfFileToPageImages,
  renderWhiteboardObject,
  scaleStrokeFromBounds,
  translateStroke,
  type Bounds,
} from './whiteboardGeometry';
import {
  buildFunctionPlotStrokes,
  MATH_SYMBOLS,
  WHITEBOARD_TEMPLATES,
} from './whiteboardTemplates';
import type {
  WhiteboardBackground,
  WhiteboardMode,
  WhiteboardPage,
  WhiteboardPoint,
  WhiteboardRemoteCursor,
  WhiteboardSchoolLimits,
  WhiteboardStroke,
  WhiteboardVersionItem,
} from './types';

export type ActiveTool =
  | 'select'
  | 'hand'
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
  | 'equation';

interface CollaborativeWhiteboardProps {
  classroomId: number;
  boardTitle?: string;
  pages: WhiteboardPage[];
  activePageIndex: number;
  boardMode?: WhiteboardMode;
  presentationSync?: boolean;
  canEdit: boolean;
  isModerator?: boolean;
  language: 'en' | 'fr';
  remoteCursors?: WhiteboardRemoteCursor[];
  schoolLimits?: WhiteboardSchoolLimits;
  lastSavedLabel?: string;
  onObjectUpsert: (pageIdx: number, obj: WhiteboardStroke) => void;
  onObjectDelete: (pageIdx: number, ids: string[]) => void;
  onClearPage: (pageIdx: number) => void;
  onPagesSync: (nextPages: WhiteboardPage[], activeIdx: number) => void;
  onSaveFullBoard: (nextPages: WhiteboardPage[], activeIdx: number, opts?: { saveSnapshot?: boolean; label?: string }) => Promise<void> | void;
  onCursorMove?: (x: number, y: number, pageIndex: number, tool: string, color: string) => void;
  onChangeBoardMode?: (mode: WhiteboardMode, sync: boolean) => void;
  onUpdateTitle?: (title: string) => void;
}

const PALETTE = [
  '#0f172a', '#ffffff', '#dc2626', '#ea580c', '#ca8a04',
  '#15803d', '#0284c7', '#2563eb', '#7c3aed', '#db2777',
];

const BACKGROUNDS: Array<{ id: WhiteboardBackground; labelEn: string; labelFr: string }> = [
  { id: 'plain', labelEn: 'White', labelFr: 'Blanc' },
  { id: 'dark', labelEn: 'Blackboard', labelFr: 'Tableau noir' },
  { id: 'grid', labelEn: 'Grid', labelFr: 'Quadrillé' },
  { id: 'dotted', labelEn: 'Dotted', labelFr: 'Pointillé' },
  { id: 'lined', labelEn: 'Ruled', labelFr: 'Ligné' },
  { id: 'graph', labelEn: 'Graph Paper', labelFr: 'Millimétré' },
  { id: 'isometric', labelEn: 'Isometric', labelFr: 'Isométrique' },
  { id: 'handwriting', labelEn: 'Handwriting', labelFr: 'Écriture' },
];

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export const CollaborativeWhiteboard: React.FC<CollaborativeWhiteboardProps> = ({
  classroomId,
  boardTitle = 'Whiteboard',
  pages,
  activePageIndex,
  boardMode = 'TEACHER_ONLY',
  presentationSync = true,
  canEdit,
  isModerator = false,
  language,
  remoteCursors = [],
  schoolLimits,
  lastSavedLabel,
  onObjectUpsert,
  onObjectDelete,
  onClearPage,
  onPagesSync,
  onSaveFullBoard,
  onCursorMove,
  onChangeBoardMode,
  onUpdateTitle,
}) => {
  const isFr = language === 'fr';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const safeIdx = Math.max(0, Math.min(Math.max(0, pages.length - 1), activePageIndex));
  const currentPage: WhiteboardPage = useMemo(
    () => pages[safeIdx] || { id: 'page-1', name: 'Page 1', background: 'plain', strokes: [] },
    [pages, safeIdx]
  );

  // Viewport & layout state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 80, y: 50 });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [toolbarCollapsed, setToolbarCollapsed] = useState(false);
  const [canvasSize, setCanvasSize] = useState({ w: 1200, h: 680 });

  // Active tool & style state
  const [tool, setTool] = useState<ActiveTool>(canEdit ? 'pen' : 'hand');
  const [color, setColor] = useState('#0f172a');
  const [useFill, setUseFill] = useState(false);
  const [fillColor, setFillColor] = useState('#dbeafe');
  const [width, setWidth] = useState(3);
  const [opacity, setOpacity] = useState(1);
  const [dash, setDash] = useState<'solid' | 'dashed' | 'dotted'>('solid');
  const [snapToGrid, setSnapToGrid] = useState(false);

  // Selection, clipboard, undo/redo
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [clipboard, setClipboard] = useState<WhiteboardStroke[]>([]);
  const [undoStack, setUndoStack] = useState<WhiteboardStroke[][]>([]);
  const [redoStack, setRedoStack] = useState<WhiteboardStroke[][]>([]);

  // Inline text / equation editor
  const [inlineEditor, setInlineEditor] = useState<{
    x: number;
    y: number;
    screenX: number;
    screenY: number;
    value: string;
    isEquation: boolean;
    editId?: string;
  } | null>(null);

  // Panels & modals
  const [activePanel, setActivePanel] = useState<'none' | 'templates' | 'graph' | 'history' | 'pageStyle'>('none');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [deletePageConfirmIdx, setDeletePageConfirmIdx] = useState<number | null>(null);
  const [renamingIdx, setRenamingIdx] = useState<number | null>(null);
  const [renameText, setRenameText] = useState('');
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(boardTitle);

  // Academic geometry overlays
  const [showRuler, setShowRuler] = useState(false);
  const [rulerPos, setRulerPos] = useState({ x: 240, y: 200, angle: 0 });
  const [showProtractor, setShowProtractor] = useState(false);
  const [protractorPos, setProtractorPos] = useState({ x: 420, y: 260 });
  const [showCompass, setShowCompass] = useState(false);
  const [compassRadius, setCompassRadius] = useState(120);
  const [graphExpr, setGraphExpr] = useState('x^2 / 2 - 2');

  // Version history, save status & camera capture
  const [versions, setVersions] = useState<WhiteboardVersionItem[]>([]);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState('');
  const [importingPdf, setImportingPdf] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const camVideoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);

  // Interaction refs for low-latency rendering
  const drawingRef = useRef(false);
  const currentStrokeRef = useRef<WhiteboardStroke | null>(null);
  const dragModeRef = useRef<
    | { kind: 'none' }
    | { kind: 'pan'; startX: number; startY: number; origPanX: number; origPanY: number }
    | { kind: 'move'; startWorldX: number; startWorldY: number; origStrokes: Map<string, WhiteboardStroke> }
    | { kind: 'resize'; startWorldX: number; startWorldY: number; origBounds: Bounds; origStroke: WhiteboardStroke }
  >({ kind: 'none' });
  const lastCursorSentRef = useRef(0);
  const spacePanRef = useRef(false);
  const renderTickRef = useRef(0);

  useEffect(() => {
    setTitleDraft(boardTitle);
  }, [boardTitle]);

  useEffect(() => {
    if (!canEdit && tool !== 'hand' && tool !== 'select') {
      setTool('hand');
    }
  }, [canEdit, tool]);

  // Responsive canvas sizing via ResizeObserver without losing object positions
  useEffect(() => {
    const el = canvasWrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(300, Math.floor(entry.contentRect.width));
        const h = Math.max(260, Math.floor(entry.contentRect.height));
        setCanvasSize({ w, h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Track Fullscreen API state
  useEffect(() => {
    const onFs = () => setIsFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const flashNotice = useCallback((msg: string) => {
    setSaveNotice(msg);
    window.setTimeout(() => setSaveNotice((cur) => (cur === msg ? '' : cur)), 3200);
  }, []);

  const pushUndoSnapshot = useCallback(() => {
    setUndoStack((prev) => [...prev.slice(-29), currentPage.strokes.map((s) => ({ ...s }))]);
    setRedoStack([]);
  }, [currentPage.strokes]);

  const toWorld = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      let wx = (sx - pan.x) / zoom;
      let wy = (sy - pan.y) / zoom;
      if (snapToGrid) {
        const g = currentPage.gridSize || 32;
        wx = Math.round(wx / g) * g;
        wy = Math.round(wy / g) * g;
      }
      return { x: Math.round(wx * 10) / 10, y: Math.round(wy * 10) / 10 };
    },
    [currentPage.gridSize, pan.x, pan.y, snapToGrid, zoom]
  );

  // Main high-DPI render loop
  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const targetW = Math.floor(canvasSize.w * dpr);
    const targetH = Math.floor(canvasSize.h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawBoardBackground(
      ctx,
      currentPage.background || 'plain',
      canvasSize.w,
      canvasSize.h,
      pan.x,
      pan.y,
      zoom,
      currentPage.bgColor,
      currentPage.gridColor,
      currentPage.gridSize || 32
    );

    ctx.save();
    ctx.translate(pan.x, pan.y);
    ctx.scale(zoom, zoom);

    // Optional imported PDF background page layer
    if (currentPage.pdfBgDataUrl) {
      let pdfImg = imageCacheRef.current.get(currentPage.pdfBgDataUrl);
      if (!pdfImg) {
        pdfImg = new Image();
        pdfImg.onload = () => {
          renderTickRef.current++;
          redraw();
        };
        pdfImg.src = currentPage.pdfBgDataUrl;
        imageCacheRef.current.set(currentPage.pdfBgDataUrl, pdfImg);
      }
      if (pdfImg.complete && pdfImg.naturalWidth > 0) {
        ctx.shadowColor = 'rgba(15,23,42,0.16)';
        ctx.shadowBlur = 18;
        ctx.drawImage(pdfImg, 0, 0);
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.5 / zoom;
        ctx.strokeRect(0, 0, pdfImg.naturalWidth, pdfImg.naturalHeight);
      }
    }

    const sorted = [...(currentPage.strokes || [])].sort(
      (a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0)
    );
    for (const s of sorted) {
      renderWhiteboardObject(ctx, s, imageCacheRef.current, () => redraw());
    }

    if (currentStrokeRef.current) {
      renderWhiteboardObject(ctx, currentStrokeRef.current, imageCacheRef.current);
    }

    // Selection bounding box & resize handle
    if (selectedIds.length > 0) {
      const selSet = new Set(selectedIds);
      const selected = sorted.filter((s) => selSet.has(s.id));
      for (const s of selected) {
        const b = getStrokeBounds(s);
        ctx.save();
        ctx.strokeStyle = s.locked ? '#f59e0b' : '#2563eb';
        ctx.lineWidth = 1.6 / zoom;
        ctx.setLineDash([5 / zoom, 4 / zoom]);
        ctx.strokeRect(b.x, b.y, b.w, b.h);
        ctx.setLineDash([]);
        if (selected.length === 1 && !s.locked) {
          const hs = 9 / zoom;
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#2563eb';
          ctx.lineWidth = 2 / zoom;
          ctx.fillRect(b.x + b.w - hs / 2, b.y + b.h - hs / 2, hs, hs);
          ctx.strokeRect(b.x + b.w - hs / 2, b.y + b.h - hs / 2, hs, hs);
        }
        ctx.restore();
      }
    }

    // Live remote cursors
    const now = Date.now();
    for (const c of remoteCursors) {
      if (c.pageIndex !== safeIdx || now - c.lastSeenMs > 8000) continue;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.fillStyle = c.color || '#059669';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(14 / zoom, 6 / zoom);
      ctx.lineTo(6 / zoom, 14 / zoom);
      ctx.closePath();
      ctx.fill();
      ctx.font = `bold ${Math.max(10, 12 / zoom)}px system-ui, sans-serif`;
      const tw = ctx.measureText(c.userName).width;
      ctx.fillRect(10 / zoom, 12 / zoom, tw + 10 / zoom, 18 / zoom);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(c.userName, 15 / zoom, 24 / zoom);
      ctx.restore();
    }

    ctx.restore();
  }, [canvasSize.h, canvasSize.w, currentPage, pan.x, pan.y, remoteCursors, safeIdx, selectedIds, zoom]);

  useEffect(() => {
    redraw();
  }, [redraw]);

  // Fit-to-screen & fit-to-content
  const handleFitToContent = useCallback(() => {
    const objs = currentPage.strokes || [];
    if (objs.length === 0) {
      setZoom(1);
      setPan({ x: 80, y: 50 });
      return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const s of objs) {
      const b = getStrokeBounds(s);
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.w);
      maxY = Math.max(maxY, b.y + b.h);
    }
    const contentW = Math.max(100, maxX - minX + 80);
    const contentH = Math.max(100, maxY - minY + 80);
    const nextZoom = Math.max(0.2, Math.min(2.5, Math.min(canvasSize.w / contentW, canvasSize.h / contentH)));
    setZoom(nextZoom);
    setPan({
      x: (canvasSize.w - (maxX - minX) * nextZoom) / 2 - minX * nextZoom,
      y: (canvasSize.h - (maxY - minY) * nextZoom) / 2 - minY * nextZoom,
    });
  }, [canvasSize.h, canvasSize.w, currentPage.strokes]);

  const handleFitToScreen = useCallback(() => {
    setZoom(1);
    setPan({ x: 40, y: 30 });
  }, []);

  // Pointer handlers (mouse, touch, stylus with pressure!)
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (inlineEditor) return;
    const isPanning = !canEdit || tool === 'hand' || spacePanRef.current || e.button === 1;
    if (isPanning) {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragModeRef.current = { kind: 'pan', startX: e.clientX, startY: e.clientY, origPanX: pan.x, origPanY: pan.y };
      return;
    }

    const pt = toWorld(e.clientX, e.clientY);
    const pressure = e.pressure > 0 ? e.pressure : 0.5;

    if (tool === 'text' || tool === 'equation') {
      const rect = canvasWrapRef.current?.getBoundingClientRect();
      const existing = [...currentPage.strokes]
        .reverse()
        .find((s) => (s.tool === 'text' || s.tool === 'equation') && !s.locked && pointInBounds(pt.x, pt.y, getStrokeBounds(s)));
      setInlineEditor({
        x: existing ? existing.x1 ?? pt.x : pt.x,
        y: existing ? existing.y1 ?? pt.y : pt.y,
        screenX: rect ? e.clientX - rect.left : 100,
        screenY: rect ? e.clientY - rect.top : 100,
        value: existing?.text || '',
        isEquation: existing ? existing.tool === 'equation' : tool === 'equation',
        editId: existing?.id,
      });
      return;
    }

    if (tool === 'select') {
      const sorted = [...currentPage.strokes].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
      // Check resize handle on single selected object first
      if (selectedIds.length === 1) {
        const sel = sorted.find((s) => s.id === selectedIds[0]);
        if (sel && !sel.locked) {
          const b = getStrokeBounds(sel);
          const hx = b.x + b.w;
          const hy = b.y + b.h;
          if (Math.hypot(pt.x - hx, pt.y - hy) <= 14 / zoom) {
            e.currentTarget.setPointerCapture(e.pointerId);
            pushUndoSnapshot();
            dragModeRef.current = { kind: 'resize', startWorldX: pt.x, startWorldY: pt.y, origBounds: b, origStroke: sel };
            return;
          }
        }
      }

      const hit = [...sorted].reverse().find((s) => pointInBounds(pt.x, pt.y, getStrokeBounds(s)));
      if (hit) {
        let nextSel = selectedIds;
        if (hit.groupId) {
          nextSel = sorted.filter((s) => s.groupId === hit.groupId).map((s) => s.id);
        } else if (e.shiftKey) {
          nextSel = selectedIds.includes(hit.id) ? selectedIds.filter((id) => id !== hit.id) : [...selectedIds, hit.id];
        } else if (!selectedIds.includes(hit.id)) {
          nextSel = [hit.id];
        }
        setSelectedIds(nextSel);

        if (!hit.locked) {
          e.currentTarget.setPointerCapture(e.pointerId);
          pushUndoSnapshot();
          const map = new Map<string, WhiteboardStroke>();
          sorted.filter((s) => nextSel.includes(s.id)).forEach((s) => map.set(s.id, s));
          dragModeRef.current = { kind: 'move', startWorldX: pt.x, startWorldY: pt.y, origStrokes: map };
        }
      } else {
        setSelectedIds([]);
      }
      return;
    }

    if (tool === 'eraser') {
      const hit = [...currentPage.strokes].reverse().find((s) => !s.locked && pointInBounds(pt.x, pt.y, getStrokeBounds(s), 8));
      if (hit) {
        pushUndoSnapshot();
        onObjectDelete(safeIdx, [hit.id]);
      }
      drawingRef.current = true;
      return;
    }

    // Drawing tools
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const isFree = tool === 'pen' || tool === 'pencil' || tool === 'highlighter' || tool === 'marker' || tool === 'calligraphy';
    const maxZ = currentPage.strokes.reduce((m, s) => Math.max(m, s.zIndex ?? 0), 0);
    currentStrokeRef.current = {
      id: uid(tool),
      tool,
      color,
      fillColor: useFill && ['rect', 'circle', 'triangle', 'polygon'].includes(tool) ? fillColor : undefined,
      width,
      opacity,
      dash,
      zIndex: maxZ + 1,
      updatedAt: Date.now(),
      ...(isFree
        ? { points: [{ x: pt.x, y: pt.y, p: pressure }] }
        : { x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y }),
    };
    redraw();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = toWorld(e.clientX, e.clientY);
    const now = Date.now();
    if (onCursorMove && now - lastCursorSentRef.current > 65) {
      lastCursorSentRef.current = now;
      onCursorMove(pt.x, pt.y, safeIdx, tool, color);
    }

    const dm = dragModeRef.current;
    if (dm.kind === 'pan') {
      setPan({ x: dm.origPanX + (e.clientX - dm.startX), y: dm.origPanY + (e.clientY - dm.startY) });
      return;
    }
    if (dm.kind === 'move') {
      const dx = pt.x - dm.startWorldX;
      const dy = pt.y - dm.startWorldY;
      dm.origStrokes.forEach((orig) => {
        onObjectUpsert(safeIdx, translateStroke(orig, dx, dy));
      });
      return;
    }
    if (dm.kind === 'resize') {
      const nb: Bounds = {
        x: dm.origBounds.x,
        y: dm.origBounds.y,
        w: Math.max(24, pt.x - dm.origBounds.x),
        h: Math.max(24, pt.y - dm.origBounds.y),
      };
      onObjectUpsert(safeIdx, scaleStrokeFromBounds(dm.origStroke, dm.origBounds, nb));
      return;
    }

    if (!drawingRef.current) return;
    if (tool === 'eraser') {
      const hit = [...currentPage.strokes].reverse().find((s) => !s.locked && pointInBounds(pt.x, pt.y, getStrokeBounds(s), 8));
      if (hit) {
        onObjectDelete(safeIdx, [hit.id]);
      }
      return;
    }

    const cur = currentStrokeRef.current;
    if (!cur) return;
    if (cur.points) {
      const pressure = e.pressure > 0 ? e.pressure : 0.5;
      const nextPt: WhiteboardPoint = { x: pt.x, y: pt.y, p: pressure };
      const last = cur.points[cur.points.length - 1];
      if (!last || Math.hypot(nextPt.x - last.x, nextPt.y - last.y) >= 1.5) {
        cur.points.push(nextPt);
      }
    } else {
      cur.x2 = pt.x;
      cur.y2 = pt.y;
    }
    redraw();
  };

  const handlePointerUp = () => {
    dragModeRef.current = { kind: 'none' };
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const finalized = currentStrokeRef.current;
    currentStrokeRef.current = null;
    if (finalized) {
      if (finalized.tool === 'dimension') {
        const dist = Math.round(Math.hypot((finalized.x2 ?? 0) - (finalized.x1 ?? 0), (finalized.y2 ?? 0) - (finalized.y1 ?? 0)));
        finalized.label = `${dist} mm`;
      }
      pushUndoSnapshot();
      onObjectUpsert(safeIdx, finalized);
    }
    redraw();
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      const nextZoom = Math.max(0.2, Math.min(4, zoom * factor));
      const rect = canvasRef.current?.getBoundingClientRect();
      if (rect) {
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        setPan({
          x: mx - ((mx - pan.x) / zoom) * nextZoom,
          y: my - ((my - pan.y) / zoom) * nextZoom,
        });
      }
      setZoom(nextZoom);
    } else {
      setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
    }
  };

  // Undo / Redo (synced cleanly to room)
  const handleUndo = useCallback(() => {
    if (!canEdit || undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, currentPage.strokes.map((o) => ({ ...o }))]);
    const nextPages = pages.map((p, i) => (i === safeIdx ? { ...p, strokes: prev } : p));
    onPagesSync(nextPages, safeIdx);
  }, [canEdit, currentPage.strokes, onPagesSync, pages, safeIdx, undoStack]);

  const handleRedo = useCallback(() => {
    if (!canEdit || redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, currentPage.strokes.map((o) => ({ ...o }))]);
    const nextPages = pages.map((p, i) => (i === safeIdx ? { ...p, strokes: next } : p));
    onPagesSync(nextPages, safeIdx);
  }, [canEdit, currentPage.strokes, onPagesSync, pages, redoStack, safeIdx]);

  // Selection operations
  const handleDeleteSelected = useCallback(() => {
    if (!canEdit || selectedIds.length === 0) return;
    const unlocked = currentPage.strokes
      .filter((s) => selectedIds.includes(s.id) && !s.locked)
      .map((s) => s.id);
    if (unlocked.length === 0) return;
    pushUndoSnapshot();
    onObjectDelete(safeIdx, unlocked);
    setSelectedIds([]);
  }, [canEdit, currentPage.strokes, onObjectDelete, pushUndoSnapshot, safeIdx, selectedIds]);

  const handleDuplicateSelected = useCallback(() => {
    if (!canEdit || selectedIds.length === 0) return;
    pushUndoSnapshot();
    const newIds: string[] = [];
    for (const s of currentPage.strokes) {
      if (!selectedIds.includes(s.id)) continue;
      const copy = translateStroke({ ...s, id: uid(s.tool), locked: false }, 24, 24);
      newIds.push(copy.id);
      onObjectUpsert(safeIdx, copy);
    }
    setSelectedIds(newIds);
  }, [canEdit, currentPage.strokes, onObjectUpsert, pushUndoSnapshot, safeIdx, selectedIds]);

  const handleToggleLockSelected = () => {
    if (!canEdit || selectedIds.length === 0) return;
    const sel = currentPage.strokes.filter((s) => selectedIds.includes(s.id));
    const allLocked = sel.every((s) => s.locked);
    sel.forEach((s) => onObjectUpsert(safeIdx, { ...s, locked: !allLocked }));
  };

  const handleGroupSelected = () => {
    if (!canEdit || selectedIds.length < 2) return;
    const sel = currentPage.strokes.filter((s) => selectedIds.includes(s.id));
    const commonGroup = sel[0].groupId && sel.every((s) => s.groupId === sel[0].groupId) ? undefined : uid('grp');
    sel.forEach((s) => onObjectUpsert(safeIdx, { ...s, groupId: commonGroup }));
    flashNotice(commonGroup ? (isFr ? 'Objets groupés' : 'Grouped objects') : (isFr ? 'Objets dégroupés' : 'Ungrouped objects'));
  };

  const handleRotateSelected = (deg: number) => {
    if (!canEdit || selectedIds.length === 0) return;
    pushUndoSnapshot();
    currentPage.strokes
      .filter((s) => selectedIds.includes(s.id) && !s.locked)
      .forEach((s) => onObjectUpsert(safeIdx, { ...s, rotation: ((s.rotation ?? 0) + deg + 360) % 360 }));
  };

  const handleLayerOrder = (dir: 'front' | 'back') => {
    if (!canEdit || selectedIds.length === 0) return;
    const zVals = currentPage.strokes.map((s) => s.zIndex ?? 0);
    const targetZ = dir === 'front' ? Math.max(0, ...zVals) + 1 : Math.min(0, ...zVals) - 1;
    currentPage.strokes
      .filter((s) => selectedIds.includes(s.id))
      .forEach((s) => onObjectUpsert(safeIdx, { ...s, zIndex: targetZ }));
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
      if (e.code === 'Space') spacePanRef.current = true;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); handleUndo(); }
      else if (mod && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); handleRedo(); }
      else if (mod && e.key.toLowerCase() === 'c' && selectedIds.length > 0) {
        setClipboard(currentPage.strokes.filter((s) => selectedIds.includes(s.id)));
        flashNotice(isFr ? 'Copié' : 'Copied');
      } else if (mod && e.key.toLowerCase() === 'x' && selectedIds.length > 0 && canEdit) {
        setClipboard(currentPage.strokes.filter((s) => selectedIds.includes(s.id)));
        handleDeleteSelected();
      } else if (mod && e.key.toLowerCase() === 'v' && clipboard.length > 0 && canEdit) {
        e.preventDefault();
        pushUndoSnapshot();
        const ids: string[] = [];
        clipboard.forEach((s) => {
          const copy = translateStroke({ ...s, id: uid(s.tool), locked: false }, 28, 28);
          ids.push(copy.id);
          onObjectUpsert(safeIdx, copy);
        });
        setSelectedIds(ids);
      } else if (mod && e.key.toLowerCase() === 'd' && selectedIds.length > 0 && canEdit) {
        e.preventDefault();
        handleDuplicateSelected();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.length > 0 && canEdit) {
        e.preventDefault();
        handleDeleteSelected();
      } else if (!mod && canEdit) {
        const k = e.key.toLowerCase();
        if (k === 'v') setTool('select');
        else if (k === 'h') setTool('hand');
        else if (k === 'p') setTool('pen');
        else if (k === 'e') setTool('eraser');
        else if (k === 't') setTool('text');
        else if (k === 'l') setTool('line');
        else if (k === 'r') setTool('rect');
        else if (k === 'c') setTool('circle');
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') spacePanRef.current = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [canEdit, clipboard, currentPage.strokes, flashNotice, handleDeleteSelected, handleDuplicateSelected, handleRedo, handleUndo, isFr, onObjectUpsert, pushUndoSnapshot, safeIdx, selectedIds]);

  // Image paste (Ctrl+V screenshot) & drag-drop onto board
  const insertImageDataUrl = useCallback(
    (dataUrl: string, fileName?: string) => {
      if (!canEdit) return;
      const img = new Image();
      img.onload = () => {
        const maxW = 520;
        const ratio = img.width > maxW ? maxW / img.width : 1;
        const w = Math.round(img.width * ratio);
        const h = Math.round(img.height * ratio);
        const center = { x: Math.round((canvasSize.w / 2 - pan.x) / zoom - w / 2), y: Math.round((canvasSize.h / 2 - pan.y) / zoom - h / 2) };
        pushUndoSnapshot();
        onObjectUpsert(safeIdx, {
          id: uid('img'),
          tool: 'image',
          color: '#000000',
          width: 1,
          x1: center.x,
          y1: center.y,
          w,
          h,
          dataUrl,
          label: fileName,
          zIndex: currentPage.strokes.reduce((m, s) => Math.max(m, s.zIndex ?? 0), 0) + 1,
        });
      };
      img.src = dataUrl;
    },
    [canEdit, canvasSize.h, canvasSize.w, currentPage.strokes, onObjectUpsert, pan.x, pan.y, pushUndoSnapshot, safeIdx, zoom]
  );

  const handleImageFile = async (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        insertImageDataUrl(reader.result, file.name);
      }
    };
    reader.readAsDataURL(file);
    // Also persist original asset in cloud storage in background for teachers
    if (isModerator && classroomId > 0) {
      const fd = new FormData();
      fd.append('file', file);
      void apiFormData(`/api/virtual-classrooms/${classroomId}/whiteboard/assets`, fd).catch(() => {});
    }
  };

  const handlePdfImport = async (file: File) => {
    if (!canEdit || !file) return;
    if (schoolLimits && !schoolLimits.pdfImportEnabled) {
      flashNotice(isFr ? 'Import PDF désactivé par l’école.' : 'PDF import is disabled by your school.');
      return;
    }
    setImportingPdf(true);
    flashNotice(isFr ? 'Importation du PDF...' : 'Importing PDF pages...');
    try {
      let fileUuid = '';
      if (isModerator && classroomId > 0) {
        const fd = new FormData();
        fd.append('file', file);
        const up = await apiFormData<{ asset: { file_uuid: string } }>(
          `/api/virtual-classrooms/${classroomId}/whiteboard/assets`,
          fd
        );
        fileUuid = up.asset?.file_uuid || '';
      }
      const rendered = await renderPdfFileToPageImages(file);
      const maxAllowed = schoolLimits?.maxPages || 40;
      const roomLeft = Math.max(1, maxAllowed - pages.length);
      const importedPages: WhiteboardPage[] = rendered.slice(0, roomLeft).map((rp) => ({
        id: uid('pdfpage'),
        name: `${file.name.replace(/\.pdf$/i, '').slice(0, 18)} p.${rp.pageNumber}`,
        background: 'plain',
        pdfAssetUuid: fileUuid,
        pdfPageNumber: rp.pageNumber,
        pdfBgDataUrl: rp.dataUrl,
        strokes: [],
      }));
      if (importedPages.length > 0) {
        const nextPages = [...pages, ...importedPages];
        const nextIdx = pages.length;
        onPagesSync(nextPages, nextIdx);
        setPan({ x: 30, y: 20 });
        setZoom(Math.min(1, (canvasSize.w - 60) / Math.max(rendered[0].width, 1)));
        flashNotice(
          isFr
            ? `${importedPages.length} page(s) PDF ajoutée(s) pour annotation.`
            : `Imported ${importedPages.length} PDF page(s) ready for annotation.`
        );
      }
    } catch (err) {
      flashNotice((err as Error).message || 'Unable to import PDF.');
    } finally {
      setImportingPdf(false);
    }
  };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (!canEdit) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) void handleImageFile(blob);
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  // Camera Capture
  const openCamera = async () => {
    setCameraModalOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      camStreamRef.current = stream;
      if (camVideoRef.current) camVideoRef.current.srcObject = stream;
    } catch {
      flashNotice(isFr ? 'Caméra inaccessible.' : 'Unable to access camera.');
      setCameraModalOpen(false);
    }
  };

  const snapCameraPhoto = () => {
    const v = camVideoRef.current;
    if (!v) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth || 640;
    c.height = v.videoHeight || 480;
    c.getContext('2d')?.drawImage(v, 0, 0, c.width, c.height);
    insertImageDataUrl(c.toDataURL('image/jpeg', 0.85), 'camera-capture.jpg');
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    camStreamRef.current = null;
    setCameraModalOpen(false);
  };

  // Inline text/equation submit
  const commitInlineEditor = () => {
    if (!inlineEditor) return;
    const text = inlineEditor.value.trim();
    if (text) {
      pushUndoSnapshot();
      const obj: WhiteboardStroke = {
        id: inlineEditor.editId || uid(inlineEditor.isEquation ? 'eq' : 'txt'),
        tool: inlineEditor.isEquation ? 'equation' : 'text',
        color,
        width,
        fontSize: Math.max(16, Math.min(48, width * 5 + 8)),
        x1: inlineEditor.x,
        y1: inlineEditor.y,
        text,
        zIndex: currentPage.strokes.reduce((m, s) => Math.max(m, s.zIndex ?? 0), 0) + 1,
      };
      onObjectUpsert(safeIdx, obj);
    }
    setInlineEditor(null);
  };

  // Page management
  const maxPages = schoolLimits?.maxPages || 40;
  const handleAddPage = (bg: WhiteboardBackground = 'plain') => {
    if (!canEdit || pages.length >= maxPages) return;
    const next: WhiteboardPage = {
      id: uid('page'),
      name: `Page ${pages.length + 1}`,
      background: bg,
      bgColor: bg === 'dark' ? '#0f172a' : '#ffffff',
      gridColor: bg === 'graph' ? '#bfdbfe' : '#cbd5e1',
      gridSize: 32,
      strokes: [],
    };
    onPagesSync([...pages, next], pages.length);
    setSelectedIds([]);
  };

  const handleDuplicatePage = (idx: number) => {
    if (!canEdit || pages.length >= maxPages) return;
    const src = pages[idx];
    if (!src) return;
    const copy: WhiteboardPage = {
      ...src,
      id: uid('page'),
      name: `${src.name} (Copy)`,
      strokes: src.strokes.map((s) => ({ ...s, id: uid(s.tool) })),
    };
    const next = [...pages.slice(0, idx + 1), copy, ...pages.slice(idx + 1)];
    onPagesSync(next, idx + 1);
  };

  const handleMovePage = (idx: number, dir: -1 | 1) => {
    if (!canEdit) return;
    const target = idx + dir;
    if (target < 0 || target >= pages.length) return;
    const next = [...pages];
    [next[idx], next[target]] = [next[target], next[idx]];
    onPagesSync(next, target);
  };

  const handleDeletePage = (idx: number) => {
    if (!canEdit || pages.length <= 1) return;
    const next = pages.filter((_, i) => i !== idx);
    onPagesSync(next, Math.max(0, Math.min(idx, next.length - 1)));
    setDeletePageConfirmIdx(null);
  };

  const handleUpdatePageStyle = (patch: Partial<WhiteboardPage>) => {
    if (!canEdit) return;
    const next = pages.map((p, i) => (i === safeIdx ? { ...p, ...patch } : p));
    onPagesSync(next, safeIdx);
  };

  // Render any whiteboard page cleanly to an offscreen PNG dataUrl for PNG/PDF export
  const renderPageToDataUrl = async (pg: WhiteboardPage, targetW = 1400, targetH = 820): Promise<string> => {
    const off = document.createElement('canvas');
    off.width = targetW;
    off.height = targetH;
    const ctx = off.getContext('2d');
    if (!ctx) return '';
    drawBoardBackground(ctx, pg.background || 'plain', targetW, targetH, 0, 0, 1, pg.bgColor, pg.gridColor, pg.gridSize || 32);

    // Compute auto-fit so all content appears cleanly on exported PDF/PNG
    const objs = pg.strokes || [];
    let minX = 0, minY = 0, maxX = targetW, maxY = targetH;
    if (objs.length > 0) {
      minX = Infinity; minY = Infinity; maxX = -Infinity; maxY = -Infinity;
      for (const s of objs) {
        const b = getStrokeBounds(s);
        minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
        maxX = Math.max(maxX, b.x + b.w); maxY = Math.max(maxY, b.y + b.h);
      }
      if (pg.pdfBgDataUrl) { minX = Math.min(0, minX); minY = Math.min(0, minY); }
    }
    const cw = Math.max(400, maxX - minX + 80);
    const ch = Math.max(260, maxY - minY + 80);
    const scale = Math.min(1.5, Math.min(targetW / cw, targetH / ch));
    const tx = (targetW - (maxX - minX) * scale) / 2 - minX * scale;
    const ty = (targetH - (maxY - minY) * scale) / 2 - minY * scale;

    ctx.save();
    ctx.translate(tx, ty);
    ctx.scale(scale, scale);

    if (pg.pdfBgDataUrl) {
      const img = imageCacheRef.current.get(pg.pdfBgDataUrl);
      if (img && img.complete) ctx.drawImage(img, 0, 0);
    }
    const sorted = [...objs].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
    for (const s of sorted) {
      renderWhiteboardObject(ctx, s, imageCacheRef.current);
    }
    ctx.restore();
    return off.toDataURL('image/png');
  };

  const handleExportPng = async () => {
    const url = await renderPageToDataUrl(currentPage);
    if (!url) return;
    const a = document.createElement('a');
    a.download = `${boardTitle.replace(/[^a-z0-9_-]+/gi, '-')}-${currentPage.name.replace(/\s+/g, '-')}.png`;
    a.href = url;
    a.click();
    flashNotice(isFr ? 'PNG exporté.' : 'Page exported as PNG.');
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      const pageImages = [];
      for (const pg of pages) {
        pageImages.push({ name: pg.name, dataUrl: await renderPageToDataUrl(pg, 1280, 740) });
      }
      const token = getAuthToken() || '';
      const res = await fetch(`/api/virtual-classrooms/${classroomId}/whiteboard/export-pdf`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ title: boardTitle, pageImages }),
      });
      if (!res.ok) throw new Error('PDF export failed.');
      const blob = await res.blob();
      openBlobDocument(URL.createObjectURL(blob), `${boardTitle.replace(/[^a-z0-9_-]+/gi, '-')}.pdf`);
      flashNotice(isFr ? 'PDF multi-pages exporté.' : 'Multi-page PDF exported.');
    } catch (err) {
      flashNotice((err as Error).message);
    } finally {
      setExportingPdf(false);
    }
  };

  const handleManualSave = async (withSnapshot = false) => {
    if (!canEdit) return;
    setSaving(true);
    try {
      await onSaveFullBoard(pages, safeIdx, {
        saveSnapshot: withSnapshot,
        label: withSnapshot ? (snapshotLabel.trim() || `Saved ${new Date().toLocaleTimeString()}`) : undefined,
      });
      if (withSnapshot) {
        setSnapshotLabel('');
        void loadVersions();
      }
      flashNotice(isFr ? 'Tableau enregistré.' : 'Board saved permanently.');
    } catch (err) {
      flashNotice((err as Error).message || 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const loadVersions = useCallback(async () => {
    try {
      const res = await apiJson<{ versions: WhiteboardVersionItem[] }>(
        `/api/virtual-classrooms/${classroomId}/whiteboard/versions`
      );
      setVersions(res.versions || []);
    } catch {
      // ignore
    }
  }, [classroomId]);

  const handleRestoreVersion = async (verId: number) => {
    try {
      const res = await apiJson<{ pages: WhiteboardPage[]; activePageIndex: number }>(
        `/api/virtual-classrooms/${classroomId}/whiteboard/versions/${verId}/restore`,
        { method: 'POST' }
      );
      onPagesSync(res.pages || [], res.activePageIndex || 0);
      flashNotice(isFr ? 'Version restaurée.' : 'Snapshot restored.');
      void loadVersions();
    } catch (err) {
      flashNotice((err as Error).message);
    }
  };

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    if (document.fullscreenElement === containerRef.current) {
      await document.exitFullscreen().catch(() => {});
    } else {
      await containerRef.current.requestFullscreen?.().catch(() => {});
    }
  };

  const availableTemplates = useMemo(() => {
    const allowed = schoolLimits?.allowedTemplates;
    if (!allowed || allowed.length === 0) return WHITEBOARD_TEMPLATES;
    return WHITEBOARD_TEMPLATES.filter((t) => allowed.includes(t.group));
  }, [schoolLimits?.allowedTemplates]);

  const insertTemplate = (tplId: string) => {
    const tpl = WHITEBOARD_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl || !canEdit) return;
    const ox = Math.round((canvasSize.w / 2 - pan.x) / zoom);
    const oy = Math.round((canvasSize.h / 2 - pan.y) / zoom);
    const objs = tpl.buildObjects(ox, oy, color);
    pushUndoSnapshot();
    const nextPages = pages.map((p, i) =>
      i === safeIdx ? { ...p, background: tpl.background, strokes: [...p.strokes, ...objs] } : p
    );
    onPagesSync(nextPages, safeIdx);
    setActivePanel('none');
    flashNotice(`${isFr ? 'Modèle inséré' : 'Inserted template'}: ${isFr ? tpl.nameFr : tpl.nameEn}`);
  };

  const insertFunctionPlot = () => {
    if (!canEdit || !graphExpr.trim()) return;
    const ox = Math.round((canvasSize.w / 2 - pan.x) / zoom);
    const oy = Math.round((canvasSize.h / 2 - pan.y) / zoom);
    const strokes = buildFunctionPlotStrokes(graphExpr.trim(), ox, oy, 42, -6, 6, color === '#ffffff' ? '#2563eb' : color);
    pushUndoSnapshot();
    const nextPages = pages.map((p, i) =>
      i === safeIdx ? { ...p, background: 'graph' as WhiteboardBackground, strokes: [...p.strokes, ...strokes] } : p
    );
    onPagesSync(nextPages, safeIdx);
    setActivePanel('none');
  };

  const insertTable = () => {
    if (!canEdit) return;
    const ox = Math.round((canvasSize.w / 2 - pan.x) / zoom - 220);
    const oy = Math.round((canvasSize.h / 2 - pan.y) / zoom - 110);
    pushUndoSnapshot();
    onObjectUpsert(safeIdx, {
      id: uid('tbl'),
      tool: 'table',
      color,
      width: 2,
      x1: ox,
      y1: oy,
      w: 440,
      h: 220,
      rows: 4,
      cols: 3,
      cells: ['Header 1', 'Header 2', 'Header 3', '', '', '', '', '', '', '', '', ''],
    });
  };

  const drawCompassCircle = () => {
    if (!canEdit) return;
    const cx = Math.round((canvasSize.w / 2 - pan.x) / zoom);
    const cy = Math.round((canvasSize.h / 2 - pan.y) / zoom);
    pushUndoSnapshot();
    onObjectUpsert(safeIdx, {
      id: uid('circle'),
      tool: 'circle',
      color,
      width,
      x1: cx - compassRadius,
      y1: cy - compassRadius,
      x2: cx + compassRadius,
      y2: cy + compassRadius,
    });
  };

  const toolButton = (id: ActiveTool, icon: React.ReactNode, label: string) => (
    <button
      key={id}
      type="button"
      disabled={!canEdit && id !== 'hand' && id !== 'select'}
      onClick={() => setTool(id)}
      title={label}
      className={`p-1.5 rounded-lg border text-xs transition flex items-center gap-1 ${
        tool === id
          ? 'bg-emerald-700 border-emerald-700 text-white shadow-sm'
          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40'
      }`}
    >
      {icon}
    </button>
  );

  return (
    <div
      ref={containerRef}
      className="flex flex-col h-full min-h-[460px] rounded-2xl border border-slate-300 bg-white overflow-hidden shadow-lg relative text-slate-900"
    >
      {/* Top Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-slate-900 text-white text-xs">
        <div className="flex items-center gap-2 min-w-0">
          {editingTitle && isModerator ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setEditingTitle(false);
                if (titleDraft.trim() && onUpdateTitle) onUpdateTitle(titleDraft.trim());
              }}
              className="flex items-center gap-1"
            >
              <input
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                autoFocus
                className="rounded bg-slate-800 border border-slate-600 px-2 py-0.5 text-xs text-white"
              />
              <button type="submit" className="p-1 rounded bg-emerald-600"><Check className="w-3 h-3" /></button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => isModerator && setEditingTitle(true)}
              className="font-bold truncate max-w-[200px] hover:underline"
              title={isModerator ? 'Click to rename whiteboard' : boardTitle}
            >
              {boardTitle}
            </button>
          )}
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-emerald-300 font-semibold">
            {currentPage.strokes.length} {isFr ? 'objets' : 'objs'}
          </span>
          {(saveNotice || lastSavedLabel) && (
            <span className="text-[10px] text-emerald-300 font-medium truncate">
              {saveNotice || lastSavedLabel}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isModerator && onChangeBoardMode && (
            <>
              <select
                value={boardMode}
                onChange={(e) => onChangeBoardMode(e.target.value as WhiteboardMode, presentationSync)}
                className="rounded-md bg-slate-800 border border-slate-700 px-2 py-1 text-[11px] font-semibold text-white"
                title="Collaboration mode"
              >
                <option value="TEACHER_ONLY">{isFr ? 'Enseignant seul' : 'Teacher Only'}</option>
                <option value="COLLABORATIVE">{isFr ? 'Collaboratif (tous)' : 'Collaborative (All)'}</option>
                <option value="READ_ONLY">{isFr ? 'Lecture seule' : 'Read Only'}</option>
              </select>
              <button
                type="button"
                onClick={() => onChangeBoardMode(boardMode, !presentationSync)}
                className={`px-2 py-1 rounded-md text-[10px] font-bold border ${
                  presentationSync ? 'bg-emerald-700 border-emerald-500 text-white' : 'bg-slate-800 border-slate-600 text-slate-300'
                }`}
                title="Sync active page to students"
              >
                {presentationSync ? (isFr ? 'Sync Page: ON' : 'Sync: ON') : (isFr ? 'Sync Page: OFF' : 'Sync: OFF')}
              </button>
            </>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={() => void handleManualSave(false)}
              disabled={saving}
              className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[11px]"
            >
              <Save className="w-3.5 h-3.5" /> {saving ? '...' : (isFr ? 'Sauver' : 'Save')}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const next = activePanel === 'history' ? 'none' : 'history';
              setActivePanel(next);
              if (next === 'history') void loadVersions();
            }}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-[11px]"
            title="Version History"
          >
            <History className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleExportPng()}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-[11px]"
            title="Export PNG"
          >
            <Download className="w-3.5 h-3.5" /> PNG
          </button>
          <button
            type="button"
            onClick={() => void handleExportPdf()}
            disabled={exportingPdf}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-[11px]"
            title="Export Multi-Page PDF"
          >
            <FileText className="w-3.5 h-3.5" /> {exportingPdf ? '...' : 'PDF'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="p-1 rounded-md bg-slate-800 hover:bg-slate-700"
            title="Print notes"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setToolbarCollapsed((v) => !v)}
            className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-[10px]"
            title="Expand / Collapse Toolbar"
          >
            {toolbarCollapsed ? (isFr ? 'Outils' : 'Show Tools') : (isFr ? 'Réduire' : 'Hide Tools')}
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="p-1 rounded-md bg-emerald-700 hover:bg-emerald-600"
            title="True Fullscreen Whiteboard"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Main Drawing Toolbar */}
      {!toolbarCollapsed && (
        <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-2 border-b border-slate-200 bg-slate-50">
          {/* Primary & Writing Tools */}
          <div className="flex items-center gap-1 pr-2 border-r border-slate-200">
            {toolButton('select', <MousePointer2 className="w-4 h-4" />, 'Select / Move / Resize (V)')}
            {toolButton('hand', <Hand className="w-4 h-4" />, 'Pan Canvas (H / Space)')}
            {toolButton('pen', <Pen className="w-4 h-4" />, 'Pen (P)')}
            {toolButton('pencil', <Pencil className="w-4 h-4" />, 'Pencil')}
            {toolButton('highlighter', <Highlighter className="w-4 h-4" />, 'Highlighter')}
            {toolButton('marker', <Pen className="w-4 h-4 stroke-[3]" />, 'Marker')}
            {toolButton('calligraphy', <Pencil className="w-4 h-4 italic" />, 'Calligraphy Pen')}
            {toolButton('eraser', <Eraser className="w-4 h-4" />, 'Object Eraser (E)')}
          </div>

          {/* Shapes & Technical Tools */}
          <div className="flex items-center gap-1 pr-2 border-r border-slate-200">
            {toolButton('line', <Minus className="w-4 h-4" />, 'Line (L)')}
            {toolButton('arrow', <ArrowRight className="w-4 h-4" />, 'Arrow')}
            {toolButton('dimension', <Ruler className="w-4 h-4" />, 'Technical Dimension Line')}
            {toolButton('rect', <Square className="w-4 h-4" />, 'Rectangle (R)')}
            {toolButton('circle', <Circle className="w-4 h-4" />, 'Circle / Ellipse (C)')}
            {toolButton('triangle', <Triangle className="w-4 h-4" />, 'Triangle')}
            {toolButton('polygon', <Hexagon className="w-4 h-4" />, 'Polygon')}
            {toolButton('text', <Type className="w-4 h-4" />, 'Text (T)')}
            {toolButton('equation', <Sigma className="w-4 h-4" />, 'Math Equation / Symbol')}
            <button type="button" disabled={!canEdit} onClick={insertTable} title="Insert Table" className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40">
              <Table2 className="w-4 h-4" />
            </button>
          </div>

          {/* Colors & Stroke Styling */}
          {canEdit && (
            <div className="flex flex-wrap items-center gap-1.5 pr-2 border-r border-slate-200">
              <div className="flex items-center gap-0.5">
                {PALETTE.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={`w-4 h-4 rounded-full border ${color === c ? 'ring-2 ring-emerald-600 scale-110 border-white' : 'border-slate-300'}`}
                    style={{ backgroundColor: c }}
                  />
                ))}
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent"
                  title="Custom Color"
                />
              </div>
              <label className="flex items-center gap-1 text-[10px] font-semibold text-slate-600">
                <input type="checkbox" checked={useFill} onChange={(e) => setUseFill(e.target.checked)} className="accent-emerald-700" />
                Fill
              </label>
              {useFill && (
                <input type="color" value={fillColor} onChange={(e) => setFillColor(e.target.value)} className="w-5 h-5 rounded cursor-pointer" title="Fill Color" />
              )}
              <select value={dash} onChange={(e) => setDash(e.target.value as typeof dash)} className="rounded border border-slate-300 bg-white px-1 py-0.5 text-[10px]">
                <option value="solid">Solid</option>
                <option value="dashed">Dashed</option>
                <option value="dotted">Dotted</option>
              </select>
              <input type="range" min={1} max={18} value={width} onChange={(e) => setWidth(Number(e.target.value))} className="w-16 accent-emerald-700" title={`Thickness: ${width}px`} />
              <input type="range" min={0.2} max={1} step={0.1} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} className="w-12 accent-emerald-700" title={`Opacity: ${Math.round(opacity * 100)}%`} />
              <button
                type="button"
                onClick={() => setSnapToGrid((v) => !v)}
                className={`p-1 rounded border text-[10px] ${snapToGrid ? 'bg-emerald-100 border-emerald-400 text-emerald-800' : 'bg-white border-slate-200 text-slate-600'}`}
                title="Snap to Grid"
              >
                <Grid className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Academic, Import & Geometry Tools */}
          <div className="flex flex-wrap items-center gap-1 pr-2 border-r border-slate-200">
            <button
              type="button"
              onClick={() => setActivePanel(activePanel === 'templates' ? 'none' : 'templates')}
              className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 ${
                activePanel === 'templates' ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Shapes className="w-3.5 h-3.5" /> {isFr ? 'Modèles' : 'Templates'}
            </button>
            <button
              type="button"
              onClick={() => setActivePanel(activePanel === 'graph' ? 'none' : 'graph')}
              className={`px-2 py-1 rounded-lg border text-[11px] font-semibold ${
                activePanel === 'graph' ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
              title="Function Graph Plotter"
            >
              f(x)
            </button>
            <button type="button" onClick={() => setShowRuler((v) => !v)} className={`p-1.5 rounded-lg border ${showRuler ? 'bg-amber-100 border-amber-400 text-amber-900' : 'bg-white border-slate-200 text-slate-700'}`} title="Interactive Ruler">
              <Ruler className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => setShowProtractor((v) => !v)} className={`p-1.5 rounded-lg border ${showProtractor ? 'bg-amber-100 border-amber-400 text-amber-900' : 'bg-white border-slate-200 text-slate-700'}`} title="Protractor (Angles)">
              <span className="text-[11px] font-bold">∠°</span>
            </button>
            <button type="button" onClick={() => setShowCompass((v) => !v)} className={`p-1.5 rounded-lg border ${showCompass ? 'bg-amber-100 border-amber-400 text-amber-900' : 'bg-white border-slate-200 text-slate-700'}`} title="Compass Circle Tool">
              <Compass className="w-3.5 h-3.5" />
            </button>
            {canEdit && (
              <>
                <button type="button" onClick={() => fileInputRef.current?.click()} className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100" title="Import Image">
                  <ImageIcon className="w-3.5 h-3.5" />
                </button>
                <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleImageFile(f); e.target.value = ''; }} />
                <button type="button" disabled={importingPdf} onClick={() => pdfInputRef.current?.click()} className="px-2 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold flex items-center gap-1" title="Import PDF for live annotation">
                  <FileUp className="w-3.5 h-3.5" /> {importingPdf ? '...' : 'PDF'}
                </button>
                <input ref={pdfInputRef} type="file" accept="application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handlePdfImport(f); e.target.value = ''; }} />
                <button type="button" onClick={() => void openCamera()} className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100" title="Capture Camera Photo">
                  <Camera className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>

          {/* Undo / Redo / Clear */}
          <div className="flex items-center gap-1 ml-auto">
            {canEdit && (
              <>
                <button type="button" onClick={handleUndo} disabled={undoStack.length === 0} className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40" title="Undo (Ctrl+Z)">
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={handleRedo} disabled={redoStack.length === 0} className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40" title="Redo (Ctrl+Y)">
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => setConfirmClearOpen(true)} className="p-1.5 rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100" title="Clear Page">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            <button type="button" onClick={() => setZoom((z) => Math.max(0.2, z - 0.15))} className="p-1 rounded border border-slate-200 bg-white" title="Zoom Out">
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={handleFitToScreen} className="px-1.5 py-0.5 text-[11px] font-bold text-slate-700 hover:bg-slate-200 rounded" title="Reset Zoom">
              {Math.round(zoom * 100)}%
            </button>
            <button type="button" onClick={() => setZoom((z) => Math.min(4, z + 0.15))} className="p-1 rounded border border-slate-200 bg-white" title="Zoom In">
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={handleFitToContent} className="px-2 py-1 rounded border border-slate-200 bg-white text-[10px] font-semibold hover:bg-slate-100" title="Fit All Content">
              Fit
            </button>
          </div>
        </div>
      )}

      {/* Contextual Selection Bar */}
      {canEdit && selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 px-3 py-1.5 bg-blue-50 border-b border-blue-200 text-[11px]">
          <span className="font-bold text-blue-900">{selectedIds.length} selected:</span>
          <button type="button" onClick={handleDuplicateSelected} className="px-2 py-0.5 rounded bg-white border border-blue-200 hover:bg-blue-100 flex items-center gap-1"><Copy className="w-3 h-3" /> Duplicate</button>
          <button type="button" onClick={() => { setClipboard(currentPage.strokes.filter((s) => selectedIds.includes(s.id))); handleDeleteSelected(); }} className="px-2 py-0.5 rounded bg-white border border-blue-200 hover:bg-blue-100 flex items-center gap-1"><Scissors className="w-3 h-3" /> Cut</button>
          <button type="button" onClick={() => handleRotateSelected(-15)} className="px-2 py-0.5 rounded bg-white border border-blue-200 hover:bg-blue-100"><RotateCcw className="w-3 h-3" /></button>
          <button type="button" onClick={() => handleRotateSelected(15)} className="px-2 py-0.5 rounded bg-white border border-blue-200 hover:bg-blue-100"><RotateCw className="w-3 h-3" /></button>
          {selectedIds.length >= 2 && (
            <button type="button" onClick={handleGroupSelected} className="px-2 py-0.5 rounded bg-white border border-blue-200 hover:bg-blue-100">Group/Ungroup</button>
          )}
          <button type="button" onClick={handleToggleLockSelected} className="px-2 py-0.5 rounded bg-white border border-blue-200 hover:bg-blue-100 flex items-center gap-1">
            {currentPage.strokes.some((s) => selectedIds.includes(s.id) && s.locked) ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />} Lock
          </button>
          <button type="button" onClick={() => handleLayerOrder('front')} className="px-2 py-0.5 rounded bg-white border border-blue-200 hover:bg-blue-100 flex items-center gap-1"><Layers className="w-3 h-3" /> Front</button>
          <button type="button" onClick={() => handleLayerOrder('back')} className="px-2 py-0.5 rounded bg-white border border-blue-200 hover:bg-blue-100">Back</button>
          <button type="button" onClick={handleDeleteSelected} className="px-2 py-0.5 rounded bg-red-600 text-white hover:bg-red-700 flex items-center gap-1"><Trash2 className="w-3 h-3" /> Delete</button>
        </div>
      )}

      {/* Main Canvas Workspace + Optional Side Drawer */}
      <div className="flex-1 flex min-h-0 relative">
        <div
          ref={canvasWrapRef}
          className="flex-1 min-h-0 relative overflow-hidden bg-slate-100"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (!canEdit) return;
            const file = e.dataTransfer.files?.[0];
            if (!file) return;
            if (file.type === 'application/pdf') void handlePdfImport(file);
            else if (file.type.startsWith('image/')) void handleImageFile(file);
          }}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            className={`w-full h-full block touch-none ${
              !canEdit || tool === 'hand' ? 'cursor-grab active:cursor-grabbing' : tool === 'select' ? 'cursor-default' : 'cursor-crosshair'
            }`}
          />

          {/* Interactive Draggable/Rotatable Ruler Overlay */}
          {showRuler && (
            <div
              className="absolute z-20 select-none bg-amber-100/90 border-2 border-amber-600 rounded-md shadow-lg px-2 py-1 flex flex-col cursor-move"
              style={{ left: rulerPos.x, top: rulerPos.y, width: 380, transform: `rotate(${rulerPos.angle}deg)`, transformOrigin: 'left center' }}
              onPointerDown={(e) => {
                const startX = e.clientX;
                const startY = e.clientY;
                const ox = rulerPos.x;
                const oy = rulerPos.y;
                const onMove = (ev: PointerEvent) => setRulerPos((r) => ({ ...r, x: ox + ev.clientX - startX, y: oy + ev.clientY - startY }));
                const onUp = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
              }}
            >
              <div className="flex justify-between text-[9px] font-bold text-amber-900">
                {Array.from({ length: 11 }, (_, i) => (
                  <span key={i} className="border-l border-amber-700 pl-0.5">{i}cm</span>
                ))}
              </div>
              <div className="flex items-center justify-end gap-1 mt-1">
                <button type="button" onClick={(e) => { e.stopPropagation(); setRulerPos((r) => ({ ...r, angle: r.angle - 15 })); }} className="px-1 bg-white rounded border text-[9px]">-15°</button>
                <button type="button" onClick={(e) => { e.stopPropagation(); setRulerPos((r) => ({ ...r, angle: r.angle + 15 })); }} className="px-1 bg-white rounded border text-[9px]">+15°</button>
                <button type="button" onClick={(e) => { e.stopPropagation(); setShowRuler(false); }} className="px-1 bg-red-600 text-white rounded text-[9px]">×</button>
              </div>
            </div>
          )}

          {/* Interactive Protractor Overlay */}
          {showProtractor && (
            <div
              className="absolute z-20 select-none cursor-move"
              style={{ left: protractorPos.x, top: protractorPos.y }}
              onPointerDown={(e) => {
                const startX = e.clientX;
                const startY = e.clientY;
                const ox = protractorPos.x;
                const oy = protractorPos.y;
                const onMove = (ev: PointerEvent) => setProtractorPos({ x: ox + ev.clientX - startX, y: oy + ev.clientY - startY });
                const onUp = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
              }}
            >
              <svg width="240" height="135" viewBox="0 0 240 135" className="drop-shadow-lg">
                <path d="M 10 120 A 110 110 0 0 1 230 120 Z" fill="rgba(254,243,199,0.72)" stroke="#b45309" strokeWidth="2" />
                {Array.from({ length: 13 }, (_, i) => {
                  const deg = i * 15;
                  const rad = (deg * Math.PI) / 180;
                  const x1 = 120 + Math.cos(Math.PI - rad) * 96;
                  const y1 = 120 - Math.sin(Math.PI - rad) * 96;
                  const x2 = 120 + Math.cos(Math.PI - rad) * 110;
                  const y2 = 120 - Math.sin(Math.PI - rad) * 110;
                  const lx = 120 + Math.cos(Math.PI - rad) * 82;
                  const ly = 120 - Math.sin(Math.PI - rad) * 82;
                  return (
                    <g key={deg}>
                      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#92400e" strokeWidth={deg % 45 === 0 ? 2 : 1} />
                      {deg % 30 === 0 && (
                        <text x={lx} y={ly} textAnchor="middle" dominantBaseline="middle" fontSize="9" fontWeight="bold" fill="#78350f">{deg}°</text>
                      )}
                    </g>
                  );
                })}
                <circle cx="120" cy="120" r="3" fill="#b45309" />
              </svg>
              <button type="button" onClick={(e) => { e.stopPropagation(); setShowProtractor(false); }} className="absolute top-1 right-1 px-1.5 py-0.5 bg-red-600 text-white rounded text-[10px]">×</button>
            </div>
          )}

          {/* Compass Circle Control */}
          {showCompass && (
            <div className="absolute top-3 left-3 z-20 rounded-xl bg-white/95 border border-amber-300 shadow-lg p-2.5 flex items-center gap-2 text-xs">
              <Compass className="w-4 h-4 text-amber-700" />
              <span>R: {compassRadius}px</span>
              <input type="range" min={30} max={280} value={compassRadius} onChange={(e) => setCompassRadius(Number(e.target.value))} className="w-24 accent-amber-600" />
              <button type="button" onClick={drawCompassCircle} className="px-2 py-1 rounded bg-emerald-700 text-white font-semibold">Draw Circle</button>
              <button type="button" onClick={() => setShowCompass(false)} className="text-slate-500"><X className="w-4 h-4" /></button>
            </div>
          )}

          {/* Inline Floating Text / Equation Editor */}
          {inlineEditor && (
            <div
              className="absolute z-30 bg-white border-2 border-emerald-600 rounded-xl shadow-2xl p-2 space-y-1.5 w-[280px]"
              style={{ left: Math.min(canvasSize.w - 295, Math.max(8, inlineEditor.screenX)), top: Math.min(canvasSize.h - 190, Math.max(8, inlineEditor.screenY)) }}
            >
              <div className="flex items-center justify-between text-[10px] font-bold text-emerald-800">
                <span>{inlineEditor.isEquation ? 'Math Equation / Symbol' : 'Text Note'}</span>
                <button type="button" onClick={() => setInlineEditor(null)}><X className="w-3.5 h-3.5" /></button>
              </div>
              <textarea
                rows={2}
                autoFocus
                value={inlineEditor.value}
                onChange={(e) => setInlineEditor((prev) => (prev ? { ...prev, value: e.target.value } : null))}
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) commitInlineEditor(); }}
                placeholder={inlineEditor.isEquation ? 'e.g. x = (-b ± √Δ) / 2a' : 'Type text here...'}
                className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
              />
              {inlineEditor.isEquation && (
                <div className="flex flex-wrap gap-0.5 max-h-20 overflow-y-auto">
                  {MATH_SYMBOLS.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => setInlineEditor((prev) => (prev ? { ...prev, value: `${prev.value}${sym}` } : null))}
                      className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-emerald-100 text-[11px] font-semibold"
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex justify-end gap-1.5">
                <button type="button" onClick={() => setInlineEditor(null)} className="px-2 py-1 rounded border text-[11px]">Cancel</button>
                <button type="button" onClick={commitInlineEditor} className="px-3 py-1 rounded bg-emerald-700 text-white font-semibold text-[11px]">Insert</button>
              </div>
            </div>
          )}

          {!canEdit && (
            <div className="absolute top-3 right-3 rounded-lg bg-slate-900/85 text-white px-3 py-1.5 text-[11px] font-semibold shadow">
              {boardMode === 'READ_ONLY'
                ? (isFr ? 'Mode lecture seule' : 'Read-Only Mode')
                : (isFr ? 'Mode spectateur — Pan/Zoom actif' : 'View Only — Pan & Zoom enabled')}
            </div>
          )}
        </div>

        {/* Right Side Pop-Over Drawer (Templates / Graph Plotter / History / Page Style) */}
        {activePanel !== 'none' && (
          <div className="w-[270px] border-l border-slate-200 bg-white flex flex-col overflow-y-auto p-3 space-y-3 text-xs shrink-0">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="font-bold text-slate-900 capitalize">
                {activePanel === 'templates' && (isFr ? 'Modèles pédagogiques' : 'Academic Templates')}
                {activePanel === 'graph' && (isFr ? 'Traceur f(x)' : 'Function Graph Plotter')}
                {activePanel === 'history' && (isFr ? 'Historique versions' : 'Version History')}
                {activePanel === 'pageStyle' && (isFr ? 'Fond de page' : 'Page Background')}
              </span>
              <button type="button" onClick={() => setActivePanel('none')} className="p-1 hover:bg-slate-100 rounded"><X className="w-4 h-4" /></button>
            </div>

            {activePanel === 'templates' && (
              <div className="space-y-2">
                {availableTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => insertTemplate(tpl.id)}
                    className="w-full text-left rounded-xl border border-slate-200 p-2.5 hover:border-emerald-500 hover:bg-emerald-50 disabled:opacity-50"
                  >
                    <span className="text-[9px] font-bold uppercase tracking-wide text-emerald-700">{tpl.group.replace('_', ' / ')}</span>
                    <p className="font-bold text-slate-900 text-xs">{isFr ? tpl.nameFr : tpl.nameEn}</p>
                    <p className="text-[10px] text-slate-600">{tpl.descriptionEn}</p>
                  </button>
                ))}
              </div>
            )}

            {activePanel === 'graph' && (
              <div className="space-y-2.5">
                <p className="text-[11px] text-slate-600">Plot any math function directly onto editable axes (supports sin, cos, tan, sqrt, abs, log, ln, exp, ^, pi, e).</p>
                <div>
                  <label className="block font-semibold mb-1">y =</label>
                  <input value={graphExpr} onChange={(e) => setGraphExpr(e.target.value)} placeholder="x^2 / 2 - 2" className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono" />
                </div>
                <div className="flex flex-wrap gap-1">
                  {['x^2 / 2 - 2', 'sin(x) * 2', 'cos(x) * 2', '2*x - 1', '1/x', 'sqrt(x)'].map((ex) => (
                    <button key={ex} type="button" onClick={() => setGraphExpr(ex)} className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 font-mono text-[10px]">{ex}</button>
                  ))}
                </div>
                <button type="button" disabled={!canEdit} onClick={insertFunctionPlot} className="w-full py-2 rounded-lg bg-emerald-700 text-white font-bold disabled:opacity-40">
                  Plot on Board
                </button>
              </div>
            )}

            {activePanel === 'history' && (
              <div className="space-y-2.5">
                {canEdit && (
                  <div className="space-y-1.5 pb-2 border-b border-slate-100">
                    <input value={snapshotLabel} onChange={(e) => setSnapshotLabel(e.target.value)} placeholder="Snapshot name (optional)..." className="w-full rounded border border-slate-300 px-2 py-1 text-xs" />
                    <button type="button" onClick={() => void handleManualSave(true)} className="w-full py-1.5 rounded bg-emerald-700 text-white font-bold flex items-center justify-center gap-1">
                      <Upload className="w-3.5 h-3.5" /> Save Named Snapshot
                    </button>
                  </div>
                )}
                {versions.length === 0 ? (
                  <p className="text-slate-500 text-center py-4">No snapshots saved yet.</p>
                ) : (
                  versions.map((v) => (
                    <div key={v.id} className="rounded-lg border border-slate-200 p-2 space-y-1">
                      <p className="font-bold text-slate-900">{v.label}</p>
                      <p className="text-[10px] text-slate-500">v{v.version_number} · {v.created_at.slice(0, 16)}</p>
                      {canEdit && (
                        <button type="button" onClick={() => void handleRestoreVersion(v.id)} className="text-emerald-700 hover:underline font-semibold text-[11px]">
                          Restore this version
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {activePanel === 'pageStyle' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-1.5">
                  {BACKGROUNDS.map((bg) => (
                    <button
                      key={bg.id}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => handleUpdatePageStyle({ background: bg.id, bgColor: bg.id === 'dark' ? '#0f172a' : '#ffffff' })}
                      className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold ${
                        currentPage.background === bg.id ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {isFr ? bg.labelFr : bg.labelEn}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-semibold">Background Color</span>
                  <input type="color" value={currentPage.bgColor || '#ffffff'} onChange={(e) => handleUpdatePageStyle({ bgColor: e.target.value })} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-semibold">Grid Line Color</span>
                  <input type="color" value={currentPage.gridColor || '#cbd5e1'} onChange={(e) => handleUpdatePageStyle({ gridColor: e.target.value })} />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Grid Size: {currentPage.gridSize || 32}px</label>
                  <input type="range" min={16} max={96} value={currentPage.gridSize || 32} onChange={(e) => handleUpdatePageStyle({ gridSize: Number(e.target.value) })} className="w-full accent-emerald-700" />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Multi-Page Navigation Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-slate-50 border-t border-slate-200 text-xs">
        <div className="flex items-center gap-1 overflow-x-auto max-w-full">
          <button
            type="button"
            disabled={safeIdx <= 0}
            onClick={() => onPagesSync(pages, safeIdx - 1)}
            className="p-1 rounded border border-slate-200 bg-white disabled:opacity-40"
            title="Previous Page"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          {pages.map((p, idx) => (
            <div key={p.id} className="flex items-center">
              {renamingIdx === idx ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (renameText.trim()) {
                      onPagesSync(pages.map((pg, i) => (i === idx ? { ...pg, name: renameText.trim().slice(0, 40) } : pg)), safeIdx);
                    }
                    setRenamingIdx(null);
                  }}
                >
                  <input
                    autoFocus
                    value={renameText}
                    onChange={(e) => setRenameText(e.target.value)}
                    onBlur={() => setRenamingIdx(null)}
                    className="w-24 rounded border border-emerald-500 px-1.5 py-0.5 text-[11px]"
                  />
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => onPagesSync(pages, idx)}
                  onDoubleClick={() => { if (canEdit) { setRenamingIdx(idx); setRenameText(p.name); } }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap ${
                    idx === safeIdx ? 'bg-emerald-700 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                  title={canEdit ? 'Double-click to rename' : p.name}
                >
                  {p.name}
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            disabled={safeIdx >= pages.length - 1}
            onClick={() => onPagesSync(pages, safeIdx + 1)}
            className="p-1 rounded border border-slate-200 bg-white disabled:opacity-40"
            title="Next Page"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          {canEdit && (
            <button
              type="button"
              disabled={pages.length >= maxPages}
              onClick={() => handleAddPage(currentPage.background)}
              className="ml-1 px-2 py-1 rounded-md bg-emerald-50 border border-emerald-300 text-emerald-800 font-semibold text-[11px] flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> {isFr ? 'Page' : 'Add Page'}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActivePanel(activePanel === 'pageStyle' ? 'none' : 'pageStyle')}
            className="px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-semibold hover:bg-slate-100"
          >
            {currentPage.background}
          </button>
          {canEdit && (
            <>
              <button type="button" disabled={safeIdx <= 0} onClick={() => handleMovePage(safeIdx, -1)} className="px-1.5 py-0.5 rounded border border-slate-200 bg-white text-[10px] disabled:opacity-40" title="Move Page Left">←</button>
              <button type="button" disabled={safeIdx >= pages.length - 1} onClick={() => handleMovePage(safeIdx, 1)} className="px-1.5 py-0.5 rounded border border-slate-200 bg-white text-[10px] disabled:opacity-40" title="Move Page Right">→</button>
              <button type="button" onClick={() => handleDuplicatePage(safeIdx)} className="p-1 rounded border border-slate-200 bg-white" title="Duplicate Page"><Copy className="w-3 h-3" /></button>
              {pages.length > 1 && (
                <button type="button" onClick={() => setDeletePageConfirmIdx(safeIdx)} className="p-1 rounded border border-red-200 bg-red-50 text-red-700" title="Delete Page"><Trash2 className="w-3 h-3" /></button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Confirm Clear Modal */}
      {confirmClearOpen && (
        <div className="absolute inset-0 z-40 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="rounded-2xl bg-white p-5 max-w-sm w-full space-y-3 shadow-2xl">
            <h4 className="font-bold text-slate-900">{isFr ? 'Effacer cette page ?' : 'Clear this whiteboard page?'}</h4>
            <p className="text-xs text-slate-600">{isFr ? 'Une sauvegarde automatique sera créée avant effacement dans l’historique.' : 'An automatic backup snapshot will be saved in Version History before clearing.'}</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmClearOpen(false)} className="px-3 py-1.5 rounded-lg border text-xs font-semibold">Cancel</button>
              <button type="button" onClick={() => { pushUndoSnapshot(); onClearPage(safeIdx); setConfirmClearOpen(false); }} className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold">Clear Page</button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Page Modal */}
      {deletePageConfirmIdx !== null && (
        <div className="absolute inset-0 z-40 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="rounded-2xl bg-white p-5 max-w-sm w-full space-y-3 shadow-2xl">
            <h4 className="font-bold text-slate-900">{isFr ? 'Supprimer cette page ?' : 'Delete this page?'}</h4>
            <p className="text-xs text-slate-600">{pages[deletePageConfirmIdx]?.name}</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeletePageConfirmIdx(null)} className="px-3 py-1.5 rounded-lg border text-xs font-semibold">Cancel</button>
              <button type="button" onClick={() => handleDeletePage(deletePageConfirmIdx)} className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold">Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* Camera Capture Modal */}
      {cameraModalOpen && (
        <div className="absolute inset-0 z-40 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="rounded-2xl bg-white p-4 max-w-md w-full space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-sm">{isFr ? 'Capturer une photo' : 'Capture Camera Image'}</h4>
              <button type="button" onClick={() => { camStreamRef.current?.getTracks().forEach((t) => t.stop()); setCameraModalOpen(false); }}><X className="w-4 h-4" /></button>
            </div>
            <video ref={camVideoRef} autoPlay playsInline className="w-full rounded-xl bg-black aspect-video object-cover" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={snapCameraPhoto} className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-bold">Insert Snapshot</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

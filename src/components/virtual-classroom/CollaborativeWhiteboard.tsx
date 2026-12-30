import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Circle,
  Download,
  Eraser,
  Highlighter,
  Image as ImageIcon,
  Minus,
  PenTool,
  Plus,
  Redo2,
  Square,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react';
import type { WhiteboardPage, WhiteboardStroke } from './types';

interface CollaborativeWhiteboardProps {
  pages: WhiteboardPage[];
  activePageIndex: number;
  canEdit: boolean;
  language: 'en' | 'fr';
  onStroke: (pageIndex: number, stroke: WhiteboardStroke) => void;
  onClearPage: (pageIndex: number) => void;
  onChangePage: (action: 'switch' | 'add', pageIndex: number, background?: WhiteboardPage['background']) => void;
  onSaveFullBoard: (pages: WhiteboardPage[], activePageIndex: number) => void;
}

const MATH_SYMBOLS = ['π', '√', '∑', '∫', '÷', '×', '±', '≤', '≥', '≠', 'α', 'β', 'θ', '²', '³', '∞'];
const COLORS = ['#0f172a', '#059669', '#dc2626', '#2563eb', '#d97706', '#7c3aed', '#ffffff'];

export const CollaborativeWhiteboard: React.FC<CollaborativeWhiteboardProps> = ({
  pages,
  activePageIndex,
  canEdit,
  language,
  onStroke,
  onClearPage,
  onChangePage,
  onSaveFullBoard,
}) => {
  const isFr = language === 'fr';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tool, setTool] = useState<WhiteboardStroke['tool']>('pen');
  const [color, setColor] = useState('#0f172a');
  const [width, setWidth] = useState(3);
  const [zoom, setZoom] = useState(1);
  const [drawing, setDrawing] = useState(false);
  const [draftStroke, setDraftStroke] = useState<WhiteboardStroke | null>(null);
  const [redoStack, setRedoStack] = useState<WhiteboardStroke[]>([]);
  const [showMath, setShowMath] = useState(false);
  const [textInput, setTextInput] = useState('');
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const currentPage: WhiteboardPage = pages[activePageIndex] || {
    id: 'page-1',
    name: 'Page 1',
    background: 'plain',
    strokes: [],
  };

  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    // Background
    if (currentPage.background === 'dark') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, W, H);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
    }

    if (currentPage.background === 'grid') {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      for (let x = 0; x < W; x += 32) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
      }
      for (let y = 0; y < H; y += 32) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      }
    } else if (currentPage.background === 'lined') {
      ctx.strokeStyle = '#dbeafe';
      ctx.lineWidth = 1;
      for (let y = 36; y < H; y += 36) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      }
    }

    const drawStroke = (s: WhiteboardStroke) => {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (s.tool === 'eraser') {
        ctx.strokeStyle = currentPage.background === 'dark' ? '#0f172a' : '#ffffff';
        ctx.lineWidth = Math.max(14, s.width * 4);
      } else if (s.tool === 'highlighter') {
        ctx.strokeStyle = s.color;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = Math.max(12, s.width * 4);
      } else {
        ctx.strokeStyle = s.color;
        ctx.fillStyle = s.color;
        ctx.lineWidth = s.width;
      }

      if ((s.tool === 'pen' || s.tool === 'highlighter' || s.tool === 'eraser') && s.points && s.points.length > 0) {
        ctx.beginPath();
        ctx.moveTo(s.points[0].x, s.points[0].y);
        for (let i = 1; i < s.points.length; i++) {
          ctx.lineTo(s.points[i].x, s.points[i].y);
        }
        ctx.stroke();
      } else if (s.tool === 'line' && s.x1 !== undefined && s.y1 !== undefined && s.x2 !== undefined && s.y2 !== undefined) {
        ctx.beginPath();
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
        ctx.stroke();
      } else if (s.tool === 'arrow' && s.x1 !== undefined && s.y1 !== undefined && s.x2 !== undefined && s.y2 !== undefined) {
        ctx.beginPath();
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
        ctx.stroke();
        const angle = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
        const head = 14;
        ctx.beginPath();
        ctx.moveTo(s.x2, s.y2);
        ctx.lineTo(s.x2 - head * Math.cos(angle - Math.PI / 6), s.y2 - head * Math.sin(angle - Math.PI / 6));
        ctx.moveTo(s.x2, s.y2);
        ctx.lineTo(s.x2 - head * Math.cos(angle + Math.PI / 6), s.y2 - head * Math.sin(angle + Math.PI / 6));
        ctx.stroke();
      } else if (s.tool === 'rect' && s.x1 !== undefined && s.y1 !== undefined && s.x2 !== undefined && s.y2 !== undefined) {
        ctx.strokeRect(s.x1, s.y1, s.x2 - s.x1, s.y2 - s.y1);
      } else if (s.tool === 'circle' && s.x1 !== undefined && s.y1 !== undefined && s.x2 !== undefined && s.y2 !== undefined) {
        const rx = Math.abs(s.x2 - s.x1) / 2;
        const ry = Math.abs(s.y2 - s.y1) / 2;
        const cx = (s.x1 + s.x2) / 2;
        const cy = (s.y1 + s.y2) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (s.tool === 'text' && s.text && s.x1 !== undefined && s.y1 !== undefined) {
        ctx.font = `bold ${Math.max(18, s.width * 5)}px system-ui, sans-serif`;
        ctx.fillText(s.text, s.x1, s.y1);
      } else if (s.tool === 'image' && s.dataUrl && s.x1 !== undefined && s.y1 !== undefined) {
        const cached = imageCacheRef.current.get(s.dataUrl);
        if (cached && cached.complete) {
          ctx.drawImage(cached, s.x1, s.y1, s.w || 260, s.h || 180);
        } else {
          const img = new Image();
          img.onload = () => {
            imageCacheRef.current.set(s.dataUrl!, img);
            renderCanvas();
          };
          img.src = s.dataUrl;
        }
      }
      ctx.restore();
    };

    (currentPage.strokes || []).forEach(drawStroke);
    if (draftStroke) drawStroke(draftStroke);
  }, [currentPage, draftStroke]);

  useEffect(() => {
    renderCanvas();
  }, [renderCanvas]);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = e.currentTarget.width / rect.width;
    const scaleY = e.currentTarget.height / rect.height;
    return {
      x: Math.round((e.clientX - rect.left) * scaleX),
      y: Math.round((e.clientY - rect.top) * scaleY),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canEdit) return;
    const pt = getCoords(e);
    if (tool === 'text') {
      const value = textInput.trim() || window.prompt(isFr ? 'Saisir le texte' : 'Enter text') || '';
      if (!value) return;
      const stroke: WhiteboardStroke = {
        id: `s-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tool: 'text',
        color,
        width,
        x1: pt.x,
        y1: pt.y,
        text: value,
      };
      onStroke(activePageIndex, stroke);
      setTextInput('');
      setRedoStack([]);
      return;
    }

    setDrawing(true);
    setDraftStroke({
      id: `s-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tool,
      color,
      width,
      points: [pt],
      x1: pt.x,
      y1: pt.y,
      x2: pt.x,
      y2: pt.y,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing || !draftStroke) return;
    const pt = getCoords(e);
    if (tool === 'pen' || tool === 'highlighter' || tool === 'eraser') {
      setDraftStroke({ ...draftStroke, points: [...(draftStroke.points || []), pt] });
    } else {
      setDraftStroke({ ...draftStroke, x2: pt.x, y2: pt.y });
    }
  };

  const handlePointerUp = () => {
    if (!drawing || !draftStroke) return;
    setDrawing(false);
    onStroke(activePageIndex, draftStroke);
    setDraftStroke(null);
    setRedoStack([]);
  };

  const handleUndo = () => {
    if (!canEdit || !currentPage.strokes.length) return;
    const last = currentPage.strokes[currentPage.strokes.length - 1];
    const nextPages = pages.map((p, idx) =>
      idx === activePageIndex ? { ...p, strokes: p.strokes.slice(0, -1) } : p
    );
    setRedoStack((r) => [...r, last]);
    onSaveFullBoard(nextPages, activePageIndex);
  };

  const handleRedo = () => {
    if (!canEdit || !redoStack.length) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    onStroke(activePageIndex, next);
  };

  const handleImageInsert = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !canEdit) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl.startsWith('data:image/')) return;
      onStroke(activePageIndex, {
        id: `img-${Date.now()}`,
        tool: 'image',
        color,
        width,
        x1: 60,
        y1: 60,
        w: 320,
        h: 220,
        dataUrl,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `whiteboard-page-${activePageIndex + 1}.png`;
    a.click();
  };

  const tools: Array<{ key: WhiteboardStroke['tool']; label: string; icon: React.ReactNode }> = [
    { key: 'pen', label: isFr ? 'Stylo' : 'Pen', icon: <PenTool className="w-4 h-4" /> },
    { key: 'highlighter', label: isFr ? 'Surligneur' : 'Highlighter', icon: <Highlighter className="w-4 h-4" /> },
    { key: 'eraser', label: isFr ? 'Gomme' : 'Eraser', icon: <Eraser className="w-4 h-4" /> },
    { key: 'line', label: isFr ? 'Ligne' : 'Line', icon: <Minus className="w-4 h-4" /> },
    { key: 'arrow', label: isFr ? 'Flèche' : 'Arrow', icon: <ArrowUpRight className="w-4 h-4" /> },
    { key: 'rect', label: isFr ? 'Rectangle' : 'Rect', icon: <Square className="w-4 h-4" /> },
    { key: 'circle', label: isFr ? 'Cercle' : 'Circle', icon: <Circle className="w-4 h-4" /> },
    { key: 'text', label: isFr ? 'Texte' : 'Text', icon: <Type className="w-4 h-4" /> },
  ];

  return (
    <div className="flex flex-col h-full rounded-xl border border-slate-200 bg-white overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1">
          {canEdit ? (
            <>
              {tools.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTool(t.key)}
                  title={t.label}
                  className={`p-2 rounded-lg border text-xs transition ${
                    tool === t.key
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {t.icon}
                </button>
              ))}
              <div className="h-5 w-px bg-slate-300 mx-1" />
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`w-6 h-6 rounded-full border-2 ${color === c ? 'border-emerald-600 scale-110' : 'border-slate-300'}`}
                  style={{ backgroundColor: c }}
                />
              ))}
              <input
                type="range"
                min={1}
                max={10}
                value={width}
                onChange={(e) => setWidth(Number(e.target.value))}
                className="w-16 ml-1 accent-emerald-700"
                title={isFr ? 'Épaisseur' : 'Thickness'}
              />
              <button
                type="button"
                onClick={() => setShowMath((s) => !s)}
                className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                ∑
              </button>
              <label className="p-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer" title={isFr ? 'Insérer image' : 'Insert image'}>
                <ImageIcon className="w-4 h-4" />
                <input type="file" accept="image/*" className="hidden" onChange={handleImageInsert} />
              </label>
              <button type="button" onClick={handleUndo} className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100" title="Undo">
                <Undo2 className="w-4 h-4" />
              </button>
              <button type="button" onClick={handleRedo} className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100" title="Redo">
                <Redo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onClearPage(activePageIndex)}
                className="p-2 rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                title={isFr ? 'Effacer la page' : 'Clear page'}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          ) : (
            <span className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1">
              {isFr ? 'Lecture seule — demandez l’autorisation à l’enseignant' : 'View Only — ask teacher for drawing access'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.1) * 10) / 10))}
            className="px-2 py-1 rounded border border-slate-200 bg-white text-xs"
          >
            -
          </button>
          <span className="text-xs text-slate-600 font-mono w-10 text-center">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.6, Math.round((z + 0.1) * 10) / 10))}
            className="px-2 py-1 rounded border border-slate-200 bg-white text-xs"
          >
            +
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" /> PNG
          </button>
        </div>
      </div>

      {showMath && canEdit && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-emerald-50/60 px-3 py-1.5">
          <input
            type="text"
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder={isFr ? 'Formule ou texte puis cliquez sur le tableau...' : 'Formula or text, then click canvas...'}
            className="flex-1 min-w-[180px] rounded border border-slate-300 bg-white px-2 py-1 text-xs"
          />
          {MATH_SYMBOLS.map((sym) => (
            <button
              key={sym}
              type="button"
              onClick={() => {
                setTool('text');
                setTextInput((prev) => `${prev}${sym}`);
              }}
              className="px-2 py-1 rounded border border-slate-300 bg-white text-xs font-bold hover:bg-emerald-100"
            >
              {sym}
            </button>
          ))}
        </div>
      )}

      {/* Canvas stage */}
      <div className="flex-1 overflow-auto bg-slate-100 flex items-center justify-center p-2">
        <canvas
          ref={canvasRef}
          width={1100}
          height={620}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
          className={`max-w-full max-h-full rounded-lg shadow-md border border-slate-300 bg-white touch-none ${
            canEdit ? 'cursor-crosshair' : 'cursor-default'
          }`}
        />
      </div>

      {/* Multi-page footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-1.5">
        <div className="flex items-center gap-1 overflow-x-auto">
          {pages.map((p, idx) => (
            <button
              key={p.id || idx}
              type="button"
              onClick={() => onChangePage('switch', idx)}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold border ${
                idx === activePageIndex
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {p.name || `Page ${idx + 1}`}
            </button>
          ))}
        </div>
        {canEdit && (
          <div className="flex items-center gap-1.5">
            {(['plain', 'grid', 'lined', 'dark'] as const).map((bg) => (
              <button
                key={bg}
                type="button"
                onClick={() => onChangePage('add', pages.length, bg)}
                className="flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-medium hover:bg-slate-100"
              >
                <Plus className="w-3 h-3" /> {bg}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

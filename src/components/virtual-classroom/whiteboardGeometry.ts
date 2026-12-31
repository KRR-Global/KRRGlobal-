import type { WhiteboardBackground, WhiteboardPoint, WhiteboardStroke } from './types';

export interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function getStrokeBounds(s: WhiteboardStroke): Bounds {
  if (s.tool === 'image' || s.tool === 'table') {
    const x = s.x1 ?? 0;
    const y = s.y1 ?? 0;
    const w = s.w ?? (s.tool === 'table' ? 400 : 240);
    const h = s.h ?? (s.tool === 'table' ? 180 : 180);
    return { x, y, w, h };
  }
  if (s.tool === 'text' || s.tool === 'equation') {
    const fs = s.fontSize ?? Math.max(18, (s.width || 2) * 5);
    const lines = String(s.text || 'Text').split('\n');
    const maxLen = Math.max(4, ...lines.map((l) => l.length));
    const w = Math.max(60, maxLen * fs * 0.58);
    const h = Math.max(fs * 1.3, lines.length * fs * 1.35);
    return { x: (s.x1 ?? 0), y: (s.y1 ?? 0) - fs, w, h };
  }
  if (s.points && s.points.length > 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of s.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const pad = Math.max(6, s.width * 0.8);
    return {
      x: minX - pad,
      y: minY - pad,
      w: Math.max(12, maxX - minX + pad * 2),
      h: Math.max(12, maxY - minY + pad * 2),
    };
  }
  const x1 = s.x1 ?? 0;
  const y1 = s.y1 ?? 0;
  const x2 = s.x2 ?? x1 + 40;
  const y2 = s.y2 ?? y1 + 40;
  const pad = Math.max(6, (s.width || 2) * 1.2);
  return {
    x: Math.min(x1, x2) - pad,
    y: Math.min(y1, y2) - pad,
    w: Math.max(12, Math.abs(x2 - x1) + pad * 2),
    h: Math.max(12, Math.abs(y2 - y1) + pad * 2),
  };
}

export function pointInBounds(px: number, py: number, b: Bounds, margin = 6): boolean {
  return (
    px >= b.x - margin &&
    px <= b.x + b.w + margin &&
    py >= b.y - margin &&
    py <= b.y + b.h + margin
  );
}

export function translateStroke(s: WhiteboardStroke, dx: number, dy: number): WhiteboardStroke {
  const next: WhiteboardStroke = { ...s, updatedAt: Date.now() };
  if (s.points) {
    next.points = s.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }));
  }
  if (typeof s.x1 === 'number') next.x1 = s.x1 + dx;
  if (typeof s.y1 === 'number') next.y1 = s.y1 + dy;
  if (typeof s.x2 === 'number') next.x2 = s.x2 + dx;
  if (typeof s.y2 === 'number') next.y2 = s.y2 + dy;
  return next;
}

export function scaleStrokeFromBounds(
  s: WhiteboardStroke,
  origBounds: Bounds,
  newBounds: Bounds
): WhiteboardStroke {
  const sx = origBounds.w > 1 ? newBounds.w / origBounds.w : 1;
  const sy = origBounds.h > 1 ? newBounds.h / origBounds.h : 1;
  const mapX = (x: number) => newBounds.x + (x - origBounds.x) * sx;
  const mapY = (y: number) => newBounds.y + (y - origBounds.y) * sy;

  const next: WhiteboardStroke = { ...s, updatedAt: Date.now() };
  if (s.tool === 'image' || s.tool === 'table') {
    next.x1 = newBounds.x;
    next.y1 = newBounds.y;
    next.w = Math.max(30, newBounds.w);
    next.h = Math.max(30, newBounds.h);
    return next;
  }
  if (s.tool === 'text' || s.tool === 'equation') {
    const scaleAvg = Math.max(0.4, Math.min(4, (sx + sy) / 2));
    next.fontSize = Math.max(12, Math.min(96, Math.round((s.fontSize ?? 20) * scaleAvg)));
    next.x1 = newBounds.x;
    next.y1 = newBounds.y + next.fontSize;
    return next;
  }
  if (s.points) {
    next.points = s.points.map((p) => ({ ...p, x: mapX(p.x), y: mapY(p.y) }));
  }
  if (typeof s.x1 === 'number') next.x1 = mapX(s.x1);
  if (typeof s.y1 === 'number') next.y1 = mapY(s.y1);
  if (typeof s.x2 === 'number') next.x2 = mapX(s.x2);
  if (typeof s.y2 === 'number') next.y2 = mapY(s.y2);
  return next;
}

export function drawBoardBackground(
  ctx: CanvasRenderingContext2D,
  background: WhiteboardBackground,
  viewW: number,
  viewH: number,
  panX: number,
  panY: number,
  zoom: number,
  bgColor?: string,
  gridColor?: string,
  gridSize = 32
) {
  const defaultBg = background === 'dark' ? '#0f172a' : '#ffffff';
  ctx.fillStyle = bgColor || defaultBg;
  ctx.fillRect(0, 0, viewW, viewH);

  if (background === 'plain' || background === 'dark') return;

  const leftWorld = -panX / zoom;
  const topWorld = -panY / zoom;
  const rightWorld = (viewW - panX) / zoom;
  const bottomWorld = (viewH - panY) / zoom;
  const step = Math.max(16, Math.min(128, gridSize));

  ctx.save();
  ctx.translate(panX, panY);
  ctx.scale(zoom, zoom);

  const gColor = gridColor || (background === 'graph' ? '#bfdbfe' : '#e2e8f0');

  if (background === 'grid' || background === 'graph') {
    const startX = Math.floor(leftWorld / step) * step;
    const startY = Math.floor(topWorld / step) * step;
    ctx.strokeStyle = gColor;
    ctx.lineWidth = 1 / zoom;
    ctx.beginPath();
    for (let x = startX; x <= rightWorld; x += step) {
      ctx.moveTo(x, topWorld);
      ctx.lineTo(x, bottomWorld);
    }
    for (let y = startY; y <= bottomWorld; y += step) {
      ctx.moveTo(leftWorld, y);
      ctx.lineTo(rightWorld, y);
    }
    ctx.stroke();

    if (background === 'graph') {
      const major = step * 5;
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 1.6 / zoom;
      ctx.beginPath();
      for (let x = Math.floor(leftWorld / major) * major; x <= rightWorld; x += major) {
        ctx.moveTo(x, topWorld);
        ctx.lineTo(x, bottomWorld);
      }
      for (let y = Math.floor(topWorld / major) * major; y <= bottomWorld; y += major) {
        ctx.moveTo(leftWorld, y);
        ctx.lineTo(rightWorld, y);
      }
      ctx.stroke();
    }
  } else if (background === 'dotted') {
    ctx.fillStyle = gridColor || '#94a3b8';
    const startX = Math.floor(leftWorld / step) * step;
    const startY = Math.floor(topWorld / step) * step;
    const r = Math.max(1.2, 2 / Math.sqrt(zoom));
    for (let x = startX; x <= rightWorld; x += step) {
      for (let y = startY; y <= bottomWorld; y += step) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (background === 'lined') {
    const lineStep = Math.max(28, step);
    const startY = Math.floor(topWorld / lineStep) * lineStep;
    ctx.strokeStyle = gridColor || '#cbd5e1';
    ctx.lineWidth = 1 / zoom;
    ctx.beginPath();
    for (let y = startY; y <= bottomWorld; y += lineStep) {
      ctx.moveTo(leftWorld, y);
      ctx.lineTo(rightWorld, y);
    }
    ctx.stroke();
    // Red vertical margin line
    ctx.strokeStyle = '#fca5a5';
    ctx.lineWidth = 1.5 / zoom;
    ctx.beginPath();
    ctx.moveTo(100, topWorld);
    ctx.lineTo(100, bottomWorld);
    ctx.stroke();
  } else if (background === 'handwriting') {
    const band = 90;
    const startY = Math.floor(topWorld / band) * band;
    for (let y = startY; y <= bottomWorld; y += band) {
      ctx.strokeStyle = '#93c5fd';
      ctx.lineWidth = 1.2 / zoom;
      ctx.beginPath();
      ctx.moveTo(leftWorld, y);
      ctx.lineTo(rightWorld, y);
      ctx.moveTo(leftWorld, y + 60);
      ctx.lineTo(rightWorld, y + 60);
      ctx.stroke();

      ctx.strokeStyle = '#f87171';
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(leftWorld, y + 30);
      ctx.lineTo(rightWorld, y + 30);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  } else if (background === 'isometric') {
    const iso = Math.max(28, step);
    ctx.strokeStyle = gridColor || '#cbd5e1';
    ctx.lineWidth = 1 / zoom;
    const startY = Math.floor(topWorld / iso) * iso;
    ctx.beginPath();
    for (let x = Math.floor(leftWorld / iso) * iso - iso * 20; x <= rightWorld + iso * 20; x += iso) {
      ctx.moveTo(x, topWorld);
      ctx.lineTo(x + (bottomWorld - topWorld) * 0.577, bottomWorld);
      ctx.moveTo(x, topWorld);
      ctx.lineTo(x - (bottomWorld - topWorld) * 0.577, bottomWorld);
    }
    for (let y = startY; y <= bottomWorld; y += iso) {
      ctx.moveTo(leftWorld, y);
      ctx.lineTo(rightWorld, y);
    }
    ctx.stroke();
  }

  ctx.restore();
}

function drawFreehand(ctx: CanvasRenderingContext2D, points: WhiteboardPoint[], s: WhiteboardStroke) {
  if (points.length === 0) return;
  ctx.lineCap = s.tool === 'calligraphy' ? 'butt' : 'round';
  ctx.lineJoin = 'round';
  if (s.tool === 'highlighter') {
    ctx.globalAlpha = s.opacity ?? 0.32;
  } else if (s.tool === 'pencil') {
    ctx.globalAlpha = s.opacity ?? 0.72;
  } else if (s.tool === 'marker') {
    ctx.globalAlpha = s.opacity ?? 0.85;
  } else {
    ctx.globalAlpha = s.opacity ?? 1;
  }

  const baseWidth = s.tool === 'highlighter' ? Math.max(12, s.width * 3) : s.tool === 'marker' ? Math.max(5, s.width * 1.8) : s.width;
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;

  if (points.length === 1) {
    ctx.beginPath();
    ctx.arc(points[0].x, points[0].y, baseWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // If pressure data varies or calligraphy tool, draw variable-width segments
  const hasPressure = s.tool === 'calligraphy' || points.some((p) => p.p !== undefined && p.p !== 0.5);
  if (hasPressure) {
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const curr = points[i];
      const pressure = curr.p ?? 0.5;
      if (s.tool === 'calligraphy') {
        const angleFactor = Math.abs(Math.cos(Math.atan2(curr.y - prev.y, curr.x - prev.x) - Math.PI / 4));
        ctx.lineWidth = Math.max(1.5, baseWidth * (0.45 + angleFactor * 1.45) * (0.6 + pressure * 0.8));
      } else {
        ctx.lineWidth = Math.max(1, baseWidth * (0.4 + pressure * 1.25));
      }
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.stroke();
    }
    return;
  }

  // Smooth quadratic interpolation for low-latency crisp curves
  ctx.lineWidth = baseWidth;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i].x + points[i + 1].x) / 2;
    const midY = (points[i].y + points[i + 1].y) / 2;
    ctx.quadraticCurveTo(points[i].x, points[i].y, midX, midY);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

export function renderWhiteboardObject(
  ctx: CanvasRenderingContext2D,
  s: WhiteboardStroke,
  imageCache: Map<string, HTMLImageElement>,
  onImageLoaded?: () => void
) {
  ctx.save();
  if (s.rotation) {
    const b = getStrokeBounds(s);
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    ctx.translate(cx, cy);
    ctx.rotate((s.rotation * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }

  ctx.globalAlpha = s.opacity ?? 1;
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineWidth = s.width || 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (s.dash === 'dashed') ctx.setLineDash([Math.max(8, s.width * 3), Math.max(6, s.width * 2)]);
  else if (s.dash === 'dotted') ctx.setLineDash([2, Math.max(6, s.width * 2.5)]);
  else ctx.setLineDash([]);

  if (s.tool === 'pen' || s.tool === 'pencil' || s.tool === 'highlighter' || s.tool === 'marker' || s.tool === 'calligraphy') {
    if (s.points) drawFreehand(ctx, s.points, s);
  } else if (s.tool === 'eraser') {
    if (s.points && s.points.length > 0) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = Math.max(14, s.width * 3.5);
      ctx.beginPath();
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (const p of s.points) ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
  } else if (s.tool === 'line') {
    ctx.beginPath();
    ctx.moveTo(s.x1 ?? 0, s.y1 ?? 0);
    ctx.lineTo(s.x2 ?? 0, s.y2 ?? 0);
    ctx.stroke();
  } else if (s.tool === 'arrow') {
    const x1 = s.x1 ?? 0;
    const y1 = s.y1 ?? 0;
    const x2 = s.x2 ?? 0;
    const y2 = s.y2 ?? 0;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);
    const ang = Math.atan2(y2 - y1, x2 - x1);
    const len = Math.max(10, s.width * 3.8);
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - len * Math.cos(ang - 0.45), y2 - len * Math.sin(ang - 0.45));
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - len * Math.cos(ang + 0.45), y2 - len * Math.sin(ang + 0.45));
    ctx.stroke();
  } else if (s.tool === 'dimension') {
    const x1 = s.x1 ?? 0;
    const y1 = s.y1 ?? 0;
    const x2 = s.x2 ?? 0;
    const y2 = s.y2 ?? 0;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    const perpX = -Math.sin(ang) * 10;
    const perpY = Math.cos(ang) * 10;

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    // Extension ticks
    ctx.moveTo(x1 - perpX, y1 - perpY);
    ctx.lineTo(x1 + perpX, y1 + perpY);
    ctx.moveTo(x2 - perpX, y2 - perpY);
    ctx.lineTo(x2 + perpX, y2 + perpY);
    ctx.stroke();

    // Arrowheads
    const head = 9;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + head * Math.cos(ang - 0.4), y1 + head * Math.sin(ang - 0.4));
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + head * Math.cos(ang + 0.4), y1 + head * Math.sin(ang + 0.4));
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - head * Math.cos(ang - 0.4), y2 - head * Math.sin(ang - 0.4));
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - head * Math.cos(ang + 0.4), y2 - head * Math.sin(ang + 0.4));
    ctx.stroke();

    // Label in middle
    const label = s.label || `${Math.round(dist)} px`;
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    ctx.font = 'bold 13px system-ui, sans-serif';
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillRect(mx - tw / 2 - 4, my - 9, tw + 8, 18);
    ctx.fillStyle = s.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, mx, my);
  } else if (s.tool === 'rect') {
    const rx = Math.min(s.x1 ?? 0, s.x2 ?? 0);
    const ry = Math.min(s.y1 ?? 0, s.y2 ?? 0);
    const rw = Math.abs((s.x2 ?? 0) - (s.x1 ?? 0));
    const rh = Math.abs((s.y2 ?? 0) - (s.y1 ?? 0));
    if (s.fillColor) {
      ctx.fillStyle = s.fillColor;
      ctx.fillRect(rx, ry, rw, rh);
    }
    ctx.strokeRect(rx, ry, rw, rh);
  } else if (s.tool === 'circle') {
    const cx = ((s.x1 ?? 0) + (s.x2 ?? 0)) / 2;
    const cy = ((s.y1 ?? 0) + (s.y2 ?? 0)) / 2;
    const rx = Math.max(2, Math.abs((s.x2 ?? 0) - (s.x1 ?? 0)) / 2);
    const ry = Math.max(2, Math.abs((s.y2 ?? 0) - (s.y1 ?? 0)) / 2);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    if (s.fillColor) {
      ctx.fillStyle = s.fillColor;
      ctx.fill();
    }
    ctx.stroke();
  } else if (s.tool === 'triangle') {
    const x1 = s.x1 ?? 0;
    const y1 = s.y1 ?? 0;
    const x2 = s.x2 ?? 0;
    const y2 = s.y2 ?? 0;
    const left = Math.min(x1, x2);
    const right = Math.max(x1, x2);
    const top = Math.min(y1, y2);
    const bottom = Math.max(y1, y2);
    ctx.beginPath();
    ctx.moveTo((left + right) / 2, top);
    ctx.lineTo(right, bottom);
    ctx.lineTo(left, bottom);
    ctx.closePath();
    if (s.fillColor) {
      ctx.fillStyle = s.fillColor;
      ctx.fill();
    }
    ctx.stroke();
  } else if (s.tool === 'polygon') {
    const cx = ((s.x1 ?? 0) + (s.x2 ?? 0)) / 2;
    const cy = ((s.y1 ?? 0) + (s.y2 ?? 0)) / 2;
    const r = Math.max(10, Math.hypot((s.x2 ?? 0) - (s.x1 ?? 0), (s.y2 ?? 0) - (s.y1 ?? 0)) / 2);
    const sides = 6;
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 - Math.PI / 2;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    if (s.fillColor) {
      ctx.fillStyle = s.fillColor;
      ctx.fill();
    }
    ctx.stroke();
  } else if (s.tool === 'table') {
    const x = s.x1 ?? 0;
    const y = s.y1 ?? 0;
    const w = s.w ?? 400;
    const h = s.h ?? 180;
    const rows = Math.max(1, s.rows ?? 3);
    const cols = Math.max(1, s.cols ?? 3);
    const cw = w / cols;
    const rh = h / rows;

    ctx.fillStyle = s.fillColor || '#ffffff';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(6, 95, 70, 0.08)';
    ctx.fillRect(x, y, w, rh);
    ctx.strokeRect(x, y, w, h);
    ctx.beginPath();
    for (let r = 1; r < rows; r++) {
      ctx.moveTo(x, y + r * rh);
      ctx.lineTo(x + w, y + r * rh);
    }
    for (let c = 1; c < cols; c++) {
      ctx.moveTo(x + c * cw, y);
      ctx.lineTo(x + c * cw, y + h);
    }
    ctx.stroke();
    if (s.cells && s.cells.length > 0) {
      ctx.fillStyle = s.color;
      ctx.textBaseline = 'middle';
      for (let r = 0; r < rows; r++) {
        ctx.font = r === 0 ? 'bold 13px system-ui, sans-serif' : '13px system-ui, sans-serif';
        for (let c = 0; c < cols; c++) {
          const val = s.cells[r * cols + c] || '';
          if (val) ctx.fillText(val, x + c * cw + 8, y + r * rh + rh / 2, cw - 16);
        }
      }
    }
  } else if ((s.tool === 'text' || s.tool === 'equation') && s.text) {
    const fs = s.fontSize ?? Math.max(18, (s.width || 2) * 5);
    if (s.tool === 'equation') {
      const b = getStrokeBounds(s);
      ctx.fillStyle = s.fillColor || 'rgba(239, 246, 255, 0.92)';
      ctx.strokeStyle = '#93c5fd';
      ctx.lineWidth = 1.5;
      ctx.fillRect(b.x - 6, b.y - 4, b.w + 12, b.h + 8);
      ctx.strokeRect(b.x - 6, b.y - 4, b.w + 12, b.h + 8);
      ctx.font = `italic 600 ${fs}px Georgia, Cambria, serif`;
    } else {
      ctx.font = `600 ${fs}px ${s.fontFamily || 'system-ui, -apple-system, sans-serif'}`;
    }
    ctx.fillStyle = s.color;
    const lines = String(s.text).split('\n');
    lines.forEach((line, i) => {
      ctx.fillText(line, s.x1 ?? 0, (s.y1 ?? 0) + i * fs * 1.35);
    });
  } else if (s.tool === 'image' && s.dataUrl) {
    let img = imageCache.get(s.dataUrl);
    if (!img) {
      img = new Image();
      img.onload = () => onImageLoaded?.();
      img.src = s.dataUrl;
      imageCache.set(s.dataUrl, img);
    }
    if (img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, s.x1 ?? 0, s.y1 ?? 0, s.w ?? 240, s.h ?? 180);
    }
  }

  ctx.restore();
}

export async function renderPdfFileToPageImages(
  fileOrBuffer: File | ArrayBuffer
): Promise<Array<{ pageNumber: number; dataUrl: string; width: number; height: number }>> {
  const pdfjs = await import('pdfjs-dist');
  // Use CDN-less inline Vite worker URL if supported
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    try {
      const workerUrl = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url);
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl.toString();
    } catch {
      pdfjs.GlobalWorkerOptions.workerSrc = '';
    }
  }
  const bytes = fileOrBuffer instanceof ArrayBuffer ? fileOrBuffer : await fileOrBuffer.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(bytes) });
  const pdf = await loadingTask.promise;
  const maxPages = Math.min(20, pdf.numPages);
  const out: Array<{ pageNumber: number; dataUrl: string; width: number; height: number }> = [];

  for (let p = 1; p <= maxPages; p++) {
    const page = await pdf.getPage(p);
    const baseVp = page.getViewport({ scale: 1 });
    const targetScale = Math.min(1.6, 1280 / Math.max(baseVp.width, 1));
    const vp = page.getViewport({ scale: targetScale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
      out.push({
        pageNumber: p,
        dataUrl: canvas.toDataURL('image/jpeg', 0.84),
        width: canvas.width,
        height: canvas.height,
      });
    }
  }
  return out;
}

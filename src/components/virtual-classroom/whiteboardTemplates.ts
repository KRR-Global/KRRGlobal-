import type { WhiteboardBackground, WhiteboardStroke } from './types';

export interface WhiteboardTemplateDef {
  id: string;
  group: 'GENERAL' | 'MATH_SCIENCE' | 'TECHNICAL_CONSTRUCTION' | 'NURSERY_PRIMARY';
  nameEn: string;
  nameFr: string;
  descriptionEn: string;
  background: WhiteboardBackground;
  buildObjects: (originX: number, originY: number, color: string) => WhiteboardStroke[];
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export const MATH_SYMBOLS = [
  'α', 'β', 'γ', 'θ', 'λ', 'π', 'σ', 'Ω', 'Δ', 'Σ',
  '±', '×', '÷', '≠', '≈', '≤', '≥', '∞', '√', '∛',
  '∫', '∂', '∑', '∏', '∈', '∉', '⊂', '∪', '∩', '∠',
  '⊥', '∥', '°', '′', '″', '→', '⇒', '⇔', '∴', '∵',
  '½', '⅓', '⅔', '¼', '¾', 'x²', 'x³', 'xⁿ', 'a/b', 'f(x)',
];

// Safe recursive-descent math expression parser (no eval / no Function constructor)
export function evaluateMathExpression(rawExpr: string, xVal: number): number | null {
  const expr = rawExpr
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/π/g, 'pi')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-');
  if (!expr) return null;
  let pos = 0;

  const peek = () => expr[pos] || '';
  const consume = () => expr[pos++] || '';

  function parseExpression(): number {
    let val = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      val = op === '+' ? val + right : val - right;
    }
    return val;
  }

  function parseTerm(): number {
    let val = parsePower();
    while (peek() === '*' || peek() === '/') {
      const op = consume();
      const right = parsePower();
      val = op === '*' ? val * right : right === 0 ? NaN : val / right;
    }
    return val;
  }

  function parsePower(): number {
    let base = parseUnary();
    if (peek() === '^') {
      consume();
      const exp = parsePower();
      base = Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek() === '-') {
      consume();
      return -parseUnary();
    }
    if (peek() === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    if (peek() === '(') {
      consume();
      const v = parseExpression();
      if (peek() === ')') consume();
      return v;
    }
    if (/[0-9.]/.test(peek())) {
      const start = pos;
      while (/[0-9.]/.test(peek())) consume();
      return Number(expr.slice(start, pos));
    }
    if (/[a-z]/.test(peek())) {
      const start = pos;
      while (/[a-z]/.test(peek())) consume();
      const ident = expr.slice(start, pos);
      if (ident === 'x') return xVal;
      if (ident === 'pi') return Math.PI;
      if (ident === 'e') return Math.E;
      if (peek() === '(') {
        consume();
        const arg = parseExpression();
        if (peek() === ')') consume();
        if (ident === 'sin') return Math.sin(arg);
        if (ident === 'cos') return Math.cos(arg);
        if (ident === 'tan') return Math.tan(arg);
        if (ident === 'sqrt') return Math.sqrt(arg);
        if (ident === 'abs') return Math.abs(arg);
        if (ident === 'log') return Math.log10(arg);
        if (ident === 'ln') return Math.log(arg);
        if (ident === 'exp') return Math.exp(arg);
      }
      return NaN;
    }
    return NaN;
  }

  try {
    const out = parseExpression();
    if (pos < expr.length || !Number.isFinite(out) || Math.abs(out) > 1e6) return null;
    return out;
  } catch {
    return null;
  }
}

export function buildFunctionPlotStrokes(
  expr: string,
  originX: number,
  originY: number,
  scalePxPerUnit = 40,
  xMin = -6,
  xMax = 6,
  color = '#2563eb'
): WhiteboardStroke[] {
  const strokes: WhiteboardStroke[] = [
    // X and Y axes
    { id: makeId('axis-x'), tool: 'arrow', color: '#334155', width: 2, x1: originX + xMin * scalePxPerUnit - 20, y1: originY, x2: originX + xMax * scalePxPerUnit + 25, y2: originY },
    { id: makeId('axis-y'), tool: 'arrow', color: '#334155', width: 2, x1: originX, y1: originY + 220, x2: originX, y2: originY - 220 },
    { id: makeId('lbl-x'), tool: 'text', color: '#0f172a', width: 2, x1: originX + xMax * scalePxPerUnit + 28, y1: originY - 8, text: 'x', fontSize: 16 },
    { id: makeId('lbl-y'), tool: 'text', color: '#0f172a', width: 2, x1: originX + 10, y1: originY - 230, text: `y = ${expr}`, fontSize: 16 },
  ];

  // Plot curve segments (split on asymptotes / invalid values)
  let currentPts: Array<{ x: number; y: number }> = [];
  const step = (xMax - xMin) / 160;
  for (let x = xMin; x <= xMax + 1e-6; x += step) {
    const y = evaluateMathExpression(expr, x);
    if (y === null || Math.abs(y * scalePxPerUnit) > 260) {
      if (currentPts.length >= 2) {
        strokes.push({
          id: makeId('curve'),
          tool: 'pen',
          color,
          width: 3,
          points: currentPts,
        });
      }
      currentPts = [];
    } else {
      currentPts.push({
        x: Math.round((originX + x * scalePxPerUnit) * 10) / 10,
        y: Math.round((originY - y * scalePxPerUnit) * 10) / 10,
      });
    }
  }
  if (currentPts.length >= 2) {
    strokes.push({ id: makeId('curve'), tool: 'pen', color, width: 3, points: currentPts });
  }
  return strokes;
}

export const WHITEBOARD_TEMPLATES: WhiteboardTemplateDef[] = [
  // ---- GENERAL ----
  {
    id: 'lesson-header',
    group: 'GENERAL',
    nameEn: 'Structured Lesson Outline',
    nameFr: 'Plan de leçon structuré',
    descriptionEn: 'Title, Objectives, Key Notes & Homework boxes',
    background: 'plain',
    buildObjects: (ox, oy, c) => [
      { id: makeId('r'), tool: 'rect', color: '#065f46', fillColor: '#ecfdf5', width: 3, x1: ox - 380, y1: oy - 240, x2: ox + 380, y2: oy - 165 },
      { id: makeId('t'), tool: 'text', color: '#065f46', width: 2, x1: ox - 360, y1: oy - 210, text: 'LESSON TITLE: ___________________________   DATE: __________   CLASS: __________', fontSize: 18 },
      { id: makeId('r'), tool: 'rect', color: c, width: 2, x1: ox - 380, y1: oy - 145, x2: ox + 380, y2: oy - 55 },
      { id: makeId('t'), tool: 'text', color: c, width: 2, x1: ox - 360, y1: oy - 120, text: '1. Learning Objectives:', fontSize: 16 },
      { id: makeId('r'), tool: 'rect', color: '#475569', width: 2, x1: ox - 380, y1: oy - 35, x2: ox + 120, y2: oy + 230 },
      { id: makeId('t'), tool: 'text', color: '#0f172a', width: 2, x1: ox - 360, y1: oy - 10, text: '2. Explanation & Worked Examples:', fontSize: 16 },
      { id: makeId('r'), tool: 'rect', color: '#1d4ed8', fillColor: '#eff6ff', width: 2, x1: ox + 140, y1: oy - 35, x2: ox + 380, y2: oy + 230 },
      { id: makeId('t'), tool: 'text', color: '#1d4ed8', width: 2, x1: ox + 158, y1: oy - 10, text: '3. Key Terms / HW:', fontSize: 16 },
    ],
  },
  {
    id: 'comparison-table',
    group: 'GENERAL',
    nameEn: '3×4 Comparison Table',
    nameFr: 'Tableau comparatif 3×4',
    descriptionEn: 'Clean editable grid for summaries and comparisons',
    background: 'plain',
    buildObjects: (ox, oy) => [
      {
        id: makeId('tbl'),
        tool: 'table',
        color: '#0f172a',
        width: 2,
        x1: ox - 300,
        y1: oy - 140,
        w: 600,
        h: 260,
        rows: 4,
        cols: 3,
        cells: ['Topic / Item', 'Description', 'Example', '', '', '', '', '', '', '', '', ''],
      },
    ],
  },

  // ---- MATH & SCIENCE ----
  {
    id: 'coordinate-axes',
    group: 'MATH_SCIENCE',
    nameEn: 'Cartesian Coordinate Axes',
    nameFr: 'Repère orthonormé (O, x, y)',
    descriptionEn: 'Labeled X/Y axes with tick marks on graph paper',
    background: 'graph',
    buildObjects: (ox, oy) => {
      const objs: WhiteboardStroke[] = [
        { id: makeId('ax'), tool: 'arrow', color: '#0f172a', width: 3, x1: ox - 320, y1: oy, x2: ox + 320, y2: oy },
        { id: makeId('ay'), tool: 'arrow', color: '#0f172a', width: 3, x1: ox, y1: oy + 240, x2: ox, y2: oy - 240 },
        { id: makeId('tx'), tool: 'text', color: '#0f172a', width: 2, x1: ox + 326, y1: oy - 8, text: 'x', fontSize: 18 },
        { id: makeId('ty'), tool: 'text', color: '#0f172a', width: 2, x1: ox + 10, y1: oy - 252, text: 'y', fontSize: 18 },
        { id: makeId('to'), tool: 'text', color: '#0f172a', width: 2, x1: ox - 22, y1: oy + 18, text: 'O', fontSize: 16 },
      ];
      for (let i = -7; i <= 7; i++) {
        if (i === 0) continue;
        objs.push({ id: makeId('tkx'), tool: 'line', color: '#334155', width: 2, x1: ox + i * 40, y1: oy - 5, x2: ox + i * 40, y2: oy + 5 });
        objs.push({ id: makeId('lbx'), tool: 'text', color: '#334155', width: 1, x1: ox + i * 40 - 6, y1: oy + 18, text: String(i), fontSize: 12 });
      }
      for (let j = -5; j <= 5; j++) {
        if (j === 0) continue;
        objs.push({ id: makeId('tky'), tool: 'line', color: '#334155', width: 2, x1: ox - 5, y1: oy - j * 40, x2: ox + 5, y2: oy - j * 40 });
        objs.push({ id: makeId('lby'), tool: 'text', color: '#334155', width: 1, x1: ox - 24, y1: oy - j * 40 + 4, text: String(j), fontSize: 12 });
      }
      return objs;
    },
  },
  {
    id: 'unit-circle',
    group: 'MATH_SCIENCE',
    nameEn: 'Trigonometric Unit Circle',
    nameFr: 'Cercle trigonométrique',
    descriptionEn: 'Circle with axes, radius vector & angle label',
    background: 'grid',
    buildObjects: (ox, oy) => [
      { id: makeId('ax'), tool: 'arrow', color: '#334155', width: 2, x1: ox - 220, y1: oy, x2: ox + 220, y2: oy },
      { id: makeId('ay'), tool: 'arrow', color: '#334155', width: 2, x1: ox, y1: oy + 220, x2: ox, y2: oy - 220 },
      { id: makeId('cc'), tool: 'circle', color: '#065f46', width: 3, x1: ox - 150, y1: oy - 150, x2: ox + 150, y2: oy + 150 },
      { id: makeId('rd'), tool: 'arrow', color: '#dc2626', width: 3, x1: ox, y1: oy, x2: ox + 106, y2: oy - 106 },
      { id: makeId('dr'), tool: 'line', color: '#2563eb', width: 2, dash: 'dashed', x1: ox + 106, y1: oy - 106, x2: ox + 106, y2: oy },
      { id: makeId('t1'), tool: 'text', color: '#dc2626', width: 2, x1: ox + 114, y1: oy - 114, text: 'P(cos θ, sin θ)', fontSize: 15 },
      { id: makeId('t2'), tool: 'text', color: '#2563eb', width: 2, x1: ox + 112, y1: oy - 50, text: 'sin θ', fontSize: 14 },
      { id: makeId('t3'), tool: 'text', color: '#0f172a', width: 2, x1: ox + 36, y1: oy + 20, text: 'cos θ', fontSize: 14 },
    ],
  },
  {
    id: 'circuit-diagram',
    group: 'MATH_SCIENCE',
    nameEn: 'Basic DC Circuit Diagram',
    nameFr: 'Circuit électrique CC',
    descriptionEn: 'Battery, resistor, switch & bulb schematic frame',
    background: 'dotted',
    buildObjects: (ox, oy) => [
      { id: makeId('l1'), tool: 'line', color: '#0f172a', width: 3, x1: ox - 200, y1: oy - 100, x2: ox + 200, y2: oy - 100 },
      { id: makeId('l2'), tool: 'line', color: '#0f172a', width: 3, x1: ox + 200, y1: oy - 100, x2: ox + 200, y2: oy + 100 },
      { id: makeId('l3'), tool: 'line', color: '#0f172a', width: 3, x1: ox + 200, y1: oy + 100, x2: ox - 200, y2: oy + 100 },
      { id: makeId('l4'), tool: 'line', color: '#0f172a', width: 3, x1: ox - 200, y1: oy + 100, x2: ox - 200, y2: oy - 100 },
      { id: makeId('res'), tool: 'rect', color: '#b45309', fillColor: '#fef3c7', width: 3, x1: ox - 55, y1: oy - 118, x2: ox + 55, y2: oy - 82 },
      { id: makeId('rt'), tool: 'text', color: '#92400e', width: 2, x1: ox - 36, y1: oy - 132, text: 'R (Ω)', fontSize: 16 },
      { id: makeId('blb'), tool: 'circle', color: '#047857', fillColor: '#d1fae5', width: 3, x1: ox - 28, y1: oy + 72, x2: ox + 28, y2: oy + 128 },
      { id: makeId('bt'), tool: 'text', color: '#065f46', width: 2, x1: ox - 18, y1: oy + 148, text: 'Lamp', fontSize: 14 },
      { id: makeId('vt'), tool: 'text', color: '#dc2626', width: 2, x1: ox - 260, y1: oy, text: '+ V -', fontSize: 16 },
      { id: makeId('it'), tool: 'text', color: '#2563eb', width: 2, x1: ox + 214, y1: oy, text: 'I (A)', fontSize: 16 },
    ],
  },

  // ---- TECHNICAL DRAWING & BUILDING CONSTRUCTION ----
  {
    id: 'tech-title-block',
    group: 'TECHNICAL_CONSTRUCTION',
    nameEn: 'ISO Drawing Sheet & Title Block',
    nameFr: 'Cadre ISO & cartouche technique',
    descriptionEn: 'Border, projection frame, scale & title block',
    background: 'grid',
    buildObjects: (ox, oy) => [
      { id: makeId('frm'), tool: 'rect', color: '#0f172a', width: 4, x1: ox - 440, y1: oy - 280, x2: ox + 440, y2: oy + 280 },
      { id: makeId('tb'), tool: 'rect', color: '#0f172a', fillColor: '#f8fafc', width: 3, x1: ox + 80, y1: oy + 190, x2: ox + 440, y2: oy + 280 },
      { id: makeId('ln1'), tool: 'line', color: '#0f172a', width: 2, x1: ox + 80, y1: oy + 235, x2: ox + 440, y2: oy + 235 },
      { id: makeId('ln2'), tool: 'line', color: '#0f172a', width: 2, x1: ox + 280, y1: oy + 190, x2: ox + 280, y2: oy + 280 },
      { id: makeId('tt1'), tool: 'text', color: '#0f172a', width: 2, x1: ox + 92, y1: oy + 216, text: 'TITLE: ___________________', fontSize: 14 },
      { id: makeId('tt2'), tool: 'text', color: '#0f172a', width: 2, x1: ox + 292, y1: oy + 216, text: 'SCALE: 1:50', fontSize: 14 },
      { id: makeId('tt3'), tool: 'text', color: '#0f172a', width: 2, x1: ox + 92, y1: oy + 260, text: 'DRAWN BY: ________________', fontSize: 14 },
      { id: makeId('tt4'), tool: 'text', color: '#0f172a', width: 2, x1: ox + 292, y1: oy + 260, text: 'UNIT: mm  DWG: 01', fontSize: 14 },
    ],
  },
  {
    id: 'floor-plan-starter',
    group: 'TECHNICAL_CONSTRUCTION',
    nameEn: 'Building Floor Plan Starter',
    nameFr: 'Plan de niveau (bâtiment)',
    descriptionEn: 'Exterior walls, interior partition, door swing & dimensions',
    background: 'grid',
    buildObjects: (ox, oy) => [
      { id: makeId('w-out'), tool: 'rect', color: '#0f172a', fillColor: '#f1f5f9', width: 8, x1: ox - 280, y1: oy - 180, x2: ox + 280, y2: oy + 160 },
      { id: makeId('w-mid'), tool: 'line', color: '#0f172a', width: 6, x1: ox - 20, y1: oy - 180, x2: ox - 20, y2: oy + 70 },
      { id: makeId('dim1'), tool: 'dimension', color: '#b91c1c', width: 2, x1: ox - 280, y1: oy - 220, x2: ox + 280, y2: oy - 220, label: '6000 mm' },
      { id: makeId('dim2'), tool: 'dimension', color: '#b91c1c', width: 2, x1: ox + 320, y1: oy - 180, x2: ox + 320, y2: oy + 160, label: '3600 mm' },
      { id: makeId('door'), tool: 'line', color: '#0284c7', width: 3, x1: ox - 20, y1: oy + 160, x2: ox - 20, y2: oy + 100 },
      { id: makeId('darc'), tool: 'circle', color: '#0284c7', width: 2, dash: 'dashed', x1: ox - 50, y1: oy + 100, x2: ox + 10, y2: oy + 160 },
      { id: makeId('win'), tool: 'rect', color: '#0369a1', fillColor: '#bae6fd', width: 2, x1: ox - 180, y1: oy - 186, x2: ox - 90, y2: oy - 174 },
      { id: makeId('t-r1'), tool: 'text', color: '#0f172a', width: 2, x1: ox - 210, y1: oy - 10, text: 'CLASSROOM / ROOM A', fontSize: 15 },
      { id: makeId('t-r2'), tool: 'text', color: '#0f172a', width: 2, x1: ox + 65, y1: oy - 10, text: 'OFFICE / ROOM B', fontSize: 15 },
      { id: makeId('t-sc'), tool: 'text', color: '#b91c1c', width: 2, x1: ox - 280, y1: oy + 205, text: 'PLAN VIEW — SCALE 1:50 (DIMENSIONS IN mm)', fontSize: 14 },
    ],
  },
  {
    id: 'orthographic-views',
    group: 'TECHNICAL_CONSTRUCTION',
    nameEn: 'Orthographic 3-View Layout',
    nameFr: 'Projection orthogonale (3 vues)',
    descriptionEn: 'Front, Side & Plan view axes with 45° miter line',
    background: 'isometric',
    buildObjects: (ox, oy) => [
      { id: makeId('vx'), tool: 'line', color: '#dc2626', width: 2, dash: 'dashed', x1: ox - 360, y1: oy, x2: ox + 360, y2: oy },
      { id: makeId('vy'), tool: 'line', color: '#dc2626', width: 2, dash: 'dashed', x1: ox, y1: oy - 240, x2: ox, y2: oy + 240 },
      { id: makeId('m45'), tool: 'line', color: '#2563eb', width: 2, dash: 'dotted', x1: ox, y1: oy, x2: ox + 220, y2: oy + 220 },
      { id: makeId('f-lbl'), tool: 'text', color: '#0f172a', width: 2, x1: ox - 250, y1: oy - 180, text: 'FRONT ELEVATION', fontSize: 15 },
      { id: makeId('s-lbl'), tool: 'text', color: '#0f172a', width: 2, x1: ox + 90, y1: oy - 180, text: 'SIDE ELEVATION', fontSize: 15 },
      { id: makeId('p-lbl'), tool: 'text', color: '#0f172a', width: 2, x1: ox - 230, y1: oy + 190, text: 'PLAN / TOP VIEW', fontSize: 15 },
    ],
  },
  {
    id: 'structural-section',
    group: 'TECHNICAL_CONSTRUCTION',
    nameEn: 'Foundation & Wall Section',
    nameFr: 'Coupe fondation & mur',
    descriptionEn: 'Strip footing, DPC, blockwork & ground level line',
    background: 'graph',
    buildObjects: (ox, oy) => [
      { id: makeId('gl'), tool: 'line', color: '#15803d', width: 4, x1: ox - 280, y1: oy + 20, x2: ox + 280, y2: oy + 20 },
      { id: makeId('ftg'), tool: 'rect', color: '#334155', fillColor: '#cbd5e1', width: 3, x1: ox - 120, y1: oy + 120, x2: ox + 120, y2: oy + 185 },
      { id: makeId('wall'), tool: 'rect', color: '#0f172a', fillColor: '#e2e8f0', width: 3, x1: ox - 38, y1: oy - 150, x2: ox + 38, y2: oy + 120 },
      { id: makeId('dpc'), tool: 'line', color: '#dc2626', width: 5, x1: ox - 42, y1: oy - 10, x2: ox + 42, y2: oy - 10 },
      { id: makeId('t1'), tool: 'text', color: '#15803d', width: 2, x1: ox + 135, y1: oy + 12, text: 'GL (Ground Level)', fontSize: 13 },
      { id: makeId('t2'), tool: 'text', color: '#dc2626', width: 2, x1: ox + 55, y1: oy - 10, text: 'DPC Layer', fontSize: 13 },
      { id: makeId('t3'), tool: 'text', color: '#0f172a', width: 2, x1: ox + 135, y1: oy + 155, text: 'Concrete Strip Footing', fontSize: 13 },
      { id: makeId('dim'), tool: 'dimension', color: '#b91c1c', width: 2, x1: ox - 120, y1: oy + 215, x2: ox + 120, y2: oy + 215, label: '600 mm' },
    ],
  },

  // ---- NURSERY & PRIMARY ----
  {
    id: 'handwriting-tracing',
    group: 'NURSERY_PRIMARY',
    nameEn: 'Handwriting & Letter Tracing',
    nameFr: 'Écriture & tracé des lettres',
    descriptionEn: '4-line ruled sheet with tracing vowels & digits',
    background: 'handwriting',
    buildObjects: (ox, oy) => [
      { id: makeId('t1'), tool: 'text', color: '#94a3b8', width: 2, x1: ox - 300, y1: oy - 80, text: 'A  a   B  b   C  c   D  d   E  e', fontSize: 42 },
      { id: makeId('t2'), tool: 'text', color: '#94a3b8', width: 2, x1: ox - 300, y1: oy + 40, text: '1   2   3   4   5   6   7   8   9   10', fontSize: 42 },
    ],
  },
  {
    id: 'counting-matching',
    group: 'NURSERY_PRIMARY',
    nameEn: 'Shapes, Counting & Matching',
    nameFr: 'Formes, comptage & association',
    descriptionEn: 'Color shapes and matching columns for early learners',
    background: 'plain',
    buildObjects: (ox, oy) => [
      { id: makeId('h1'), tool: 'text', color: '#065f46', width: 2, x1: ox - 280, y1: oy - 200, text: 'Draw a line to match the shape to its name!', fontSize: 22 },
      { id: makeId('s1'), tool: 'circle', color: '#dc2626', fillColor: '#fecaca', width: 4, x1: ox - 260, y1: oy - 130, x2: ox - 180, y2: oy - 50 },
      { id: makeId('s2'), tool: 'rect', color: '#2563eb', fillColor: '#bfdbfe', width: 4, x1: ox - 260, y1: oy - 10, x2: ox - 180, y2: oy + 70 },
      { id: makeId('s3'), tool: 'triangle', color: '#ca8a04', fillColor: '#fef08a', width: 4, x1: ox - 260, y1: oy + 110, x2: ox - 180, y2: oy + 190 },
      { id: makeId('w1'), tool: 'text', color: '#0f172a', width: 2, x1: ox + 120, y1: oy - 80, text: '• Triangle', fontSize: 26 },
      { id: makeId('w2'), tool: 'text', color: '#0f172a', width: 2, x1: ox + 120, y1: oy + 40, text: '• Circle', fontSize: 26 },
      { id: makeId('w3'), tool: 'text', color: '#0f172a', width: 2, x1: ox + 120, y1: oy + 160, text: '• Square', fontSize: 26 },
    ],
  },
];

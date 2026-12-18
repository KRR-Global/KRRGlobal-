import { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  History,
  Lock,
  RotateCcw,
  Save,
  Unlock,
} from 'lucide-react';
import { apiJson } from '../../api';
import type {
  BrandingAsset,
  CoverBlock,
  CoverLayoutConfig,
  CoverPageLayout,
  ReportCardTemplate,
  ReportCardTemplateVersion,
} from '../../types';

interface CoverDesignerEditorProps {
  template: ReportCardTemplate;
  assets: BrandingAsset[];
  onTemplateUpdated: (next: ReportCardTemplate) => void;
  onNotify: (type: 'success' | 'error', msg: string) => void;
}

const DEFAULT_COVER_FALLBACK: CoverLayoutConfig = {
  front: {
    backgroundHex: '#FFFFFF',
    borderHex: '#0F2942',
    borderWidthPt: 1.5,
    marginMm: 12,
    paddingMm: 6,
    blocks: [
      { id: 'ministry_header', label: 'Ministry Header', kind: 'header', visible: true, xPct: 5, yPct: 4, wPct: 90, hPct: 10, align: 'center', fontSizePt: 8, fontWeight: 'bold', colorHex: '#0F172A' },
      { id: 'school_banner', label: 'School Banner & Logo', kind: 'banner', visible: true, xPct: 5, yPct: 15, wPct: 90, hPct: 11, align: 'center', fontSizePt: 15, fontWeight: 'bold', colorHex: '#FFFFFF', bgHex: '#0F2942' },
      { id: 'report_title', label: 'Report Card Title', kind: 'title', visible: true, xPct: 8, yPct: 28, wPct: 84, hPct: 8, align: 'center', fontSizePt: 18, fontWeight: 'bold', colorHex: '#0F2942' },
      { id: 'class_badge', label: 'Class Emblem', kind: 'badge', visible: true, xPct: 36, yPct: 38, wPct: 28, hPct: 11, lockAspect: true, align: 'center', fontSizePt: 14, fontWeight: 'bold', colorHex: '#0F2942' },
      { id: 'student_card', label: 'Student Identification Card', kind: 'student_card', visible: true, xPct: 5, yPct: 52, wPct: 90, hPct: 29, align: 'left', fontSizePt: 9, fontWeight: 'normal', colorHex: '#0F172A', bgHex: '#F8FAFC' },
      { id: 'cover_footer', label: 'QR Verification Footer', kind: 'footer', visible: true, xPct: 5, yPct: 85, wPct: 90, hPct: 10, align: 'left', fontSizePt: 8, fontWeight: 'normal', colorHex: '#475569', bgHex: '#F8FAFC' },
    ],
  },
  back: {
    backgroundHex: '#FFFFFF',
    borderHex: '#0F2942',
    borderWidthPt: 1.5,
    marginMm: 12,
    paddingMm: 6,
    photoCaptions: {
      CAMPUS_PHOTO: 'Main Campus',
      LAB_PHOTO: 'Science & Computing Lab',
      CAMPUS_PHOTO_2: 'Academic Block II',
      TRADE_PHOTO: 'Technical & Vocational Showcase',
      WORKSHOP_PHOTO: 'Practical Workshop',
    },
    blocks: [
      { id: 'back_logo', label: 'Institution Emblem', kind: 'logo', visible: true, xPct: 42, yPct: 5, wPct: 16, hPct: 10, lockAspect: true, align: 'center', fit: 'contain' },
      { id: 'back_headline', label: 'Back Cover Headline', kind: 'title', visible: true, xPct: 8, yPct: 17, wPct: 84, hPct: 9, align: 'center', fontSizePt: 15, fontWeight: 'bold', colorHex: '#0F2942' },
      { id: 'back_body', label: 'Institution Overview & Programmes', kind: 'text', visible: true, xPct: 6, yPct: 28, wPct: 88, hPct: 26, align: 'left', fontSizePt: 9, fontWeight: 'normal', colorHex: '#1E293B', bgHex: '#F8FAFC' },
      { id: 'school_photos', label: 'Campus & Workshop Gallery', kind: 'photos', visible: true, xPct: 6, yPct: 56, wPct: 88, hPct: 23, align: 'center', fit: 'cover' },
      { id: 'back_contact', label: 'Contact & Verification Strip', kind: 'contact', visible: true, xPct: 6, yPct: 82, wPct: 88, hPct: 13, align: 'left', fontSizePt: 9, fontWeight: 'normal', colorHex: '#FFFFFF', bgHex: '#0F2942' },
    ],
  },
};

const BG_PRESETS = [
  { hex: '#FFFFFF', label: 'Crisp White' },
  { hex: '#14532D', label: 'Forest Green' },
  { hex: '#0F2942', label: 'Royal Navy' },
  { hex: '#1F2942', label: 'Midnight Slate' },
  { hex: '#F8FAFC', label: 'Soft Ivory' },
];

const PHOTO_SLOT_TYPES = [
  'CAMPUS_PHOTO',
  'LAB_PHOTO',
  'CAMPUS_PHOTO_2',
  'TRADE_PHOTO',
  'WORKSHOP_PHOTO',
] as const;

type DragHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se';

export function CoverDesignerEditor({
  template,
  assets,
  onTemplateUpdated,
  onNotify,
}: CoverDesignerEditorProps) {
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [coverLayout, setCoverLayout] = useState<CoverLayoutConfig>(
    template.coverLayout || DEFAULT_COVER_FALLBACK
  );
  const [selectedBlockId, setSelectedBlockId] = useState<string>(
    (template.coverLayout || DEFAULT_COVER_FALLBACK).front.blocks[0]?.id || ''
  );
  const [saving, setSaving] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versions, setVersions] = useState<ReportCardTemplateVersion[]>([]);
  const [dupName, setDupName] = useState('');

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    blockId: string;
    handle: DragHandle;
    startX: number;
    startY: number;
    origBlock: CoverBlock;
    canvasW: number;
    canvasH: number;
  } | null>(null);

  useEffect(() => {
    const nextLayout = template.coverLayout || DEFAULT_COVER_FALLBACK;
    setCoverLayout(nextLayout);
    setSelectedBlockId((prev) => {
      const sideBlocks = nextLayout[side].blocks;
      return sideBlocks.some((b) => b.id === prev) ? prev : sideBlocks[0]?.id || '';
    });
  }, [template.id, template.versionNumber]);

  const currentSideLayout: CoverPageLayout = coverLayout[side];
  const selectedBlock =
    currentSideLayout.blocks.find((b) => b.id === selectedBlockId) ||
    currentSideLayout.blocks[0] ||
    null;

  const activeAssetsMap = new Map<string, BrandingAsset>();
  for (const a of assets) {
    if (Number(a.is_active) === 1 && !activeAssetsMap.has(a.asset_type)) {
      activeAssetsMap.set(a.asset_type, a);
    }
  }

  function updateSideLayout(patch: Partial<CoverPageLayout>) {
    setCoverLayout((prev) => ({
      ...prev,
      [side]: { ...prev[side], ...patch },
    }));
  }

  function updateBlock(blockId: string, patch: Partial<CoverBlock>) {
    setCoverLayout((prev) => ({
      ...prev,
      [side]: {
        ...prev[side],
        blocks: prev[side].blocks.map((b) =>
          b.id === blockId ? { ...b, ...patch } : b
        ),
      },
    }));
  }

  function switchSide(nextSide: 'front' | 'back') {
    setSide(nextSide);
    setSelectedBlockId(coverLayout[nextSide].blocks[0]?.id || '');
  }

  function beginDrag(
    e: React.PointerEvent<HTMLElement>,
    block: CoverBlock,
    handle: DragHandle
  ) {
    e.stopPropagation();
    e.preventDefault();
    setSelectedBlockId(block.id);
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    dragStateRef.current = {
      blockId: block.id,
      handle,
      startX: e.clientX,
      startY: e.clientY,
      origBlock: { ...block },
      canvasW: rect.width,
      canvasH: rect.height,
    };

    const handleMove = (mv: PointerEvent) => {
      const st = dragStateRef.current;
      if (!st) return;
      const dxPct = ((mv.clientX - st.startX) / st.canvasW) * 100;
      const dyPct = ((mv.clientY - st.startY) / st.canvasH) * 100;
      const orig = st.origBlock;
      const round1 = (n: number) => Math.round(n * 10) / 10;
      const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

      let xPct = orig.xPct;
      let yPct = orig.yPct;
      let wPct = orig.wPct;
      let hPct = orig.hPct;

      if (st.handle === 'move') {
        xPct = round1(clamp(orig.xPct + dxPct, 0, 100 - orig.wPct));
        yPct = round1(clamp(orig.yPct + dyPct, 0, 100 - orig.hPct));
      } else {
        const aspect = orig.wPct > 0 && orig.hPct > 0 ? orig.wPct / orig.hPct : 1;
        if (st.handle === 'se') {
          wPct = round1(clamp(orig.wPct + dxPct, 10, 100 - orig.xPct));
          hPct = orig.lockAspect
            ? round1(clamp(wPct / aspect, 4, 100 - orig.yPct))
            : round1(clamp(orig.hPct + dyPct, 4, 100 - orig.yPct));
        } else if (st.handle === 'sw') {
          const nextW = clamp(orig.wPct - dxPct, 10, orig.xPct + orig.wPct);
          xPct = round1(orig.xPct + orig.wPct - nextW);
          wPct = round1(nextW);
          hPct = orig.lockAspect
            ? round1(clamp(wPct / aspect, 4, 100 - orig.yPct))
            : round1(clamp(orig.hPct + dyPct, 4, 100 - orig.yPct));
        } else if (st.handle === 'ne') {
          wPct = round1(clamp(orig.wPct + dxPct, 10, 100 - orig.xPct));
          const nextH = orig.lockAspect
            ? clamp(wPct / aspect, 4, orig.yPct + orig.hPct)
            : clamp(orig.hPct - dyPct, 4, orig.yPct + orig.hPct);
          yPct = round1(orig.yPct + orig.hPct - nextH);
          hPct = round1(nextH);
        } else if (st.handle === 'nw') {
          const nextW = clamp(orig.wPct - dxPct, 10, orig.xPct + orig.wPct);
          xPct = round1(orig.xPct + orig.wPct - nextW);
          wPct = round1(nextW);
          const nextH = orig.lockAspect
            ? clamp(wPct / aspect, 4, orig.yPct + orig.hPct)
            : clamp(orig.hPct - dyPct, 4, orig.yPct + orig.hPct);
          yPct = round1(orig.yPct + orig.hPct - nextH);
          hPct = round1(nextH);
        }
      }

      updateBlock(st.blockId, { xPct, yPct, wPct, hPct });
    };

    const handleUp = () => {
      dragStateRef.current = null;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  }

  async function handleSaveCoverLayout() {
    setSaving(true);
    try {
      const res = await apiJson<{ ok: boolean; template: ReportCardTemplate }>(
        '/api/school/report-card-config/template',
        {
          method: 'PUT',
          body: JSON.stringify({
            ...template,
            coverLayout,
            versionLabel: `Cover Designer v${(template.versionNumber || 1) + 1}`,
          }),
        }
      );
      onTemplateUpdated(res.template);
      onNotify('success', 'Visual A4 front & back cover layout saved and versioned.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleResetCover() {
    setSaving(true);
    try {
      const res = await apiJson<{ ok: boolean; template: ReportCardTemplate }>(
        '/api/school/report-card-config/template/reset',
        { method: 'POST', body: JSON.stringify({}) }
      );
      if (res.template.coverLayout) {
        setCoverLayout(res.template.coverLayout);
      }
      onTemplateUpdated(res.template);
      onNotify('success', 'Cover layout reset to institutional defaults.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDuplicateTemplate() {
    setSaving(true);
    try {
      const res = await apiJson<{ ok: boolean; template: ReportCardTemplate }>(
        '/api/school/report-card-config/template/duplicate',
        {
          method: 'POST',
          body: JSON.stringify({ name: dupName.trim() || `${template.name} (Copy)` }),
        }
      );
      setDupName('');
      onTemplateUpdated(res.template);
      onNotify('success', `Duplicated template as "${res.template.name}".`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function loadVersions() {
    try {
      const res = await apiJson<{ versions: ReportCardTemplateVersion[] }>(
        '/api/school/report-card-config/template/versions'
      );
      setVersions(res.versions || []);
      setVersionsOpen(true);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleRestoreVersion(vid: number) {
    setSaving(true);
    try {
      const res = await apiJson<{ ok: boolean; template: ReportCardTemplate }>(
        `/api/school/report-card-config/template/versions/${vid}/restore`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      if (res.template.coverLayout) {
        setCoverLayout(res.template.coverLayout);
      }
      onTemplateUpdated(res.template);
      setVersionsOpen(false);
      onNotify('success', 'Restored template & cover layout from version snapshot.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const coatAsset = activeAssetsMap.get('COAT_OF_ARMS') || activeAssetsMap.get('MAIN_LOGO');
  const bannerAsset = activeAssetsMap.get('FRONT_BANNER') || activeAssetsMap.get('BANNER');
  const uploadedPhotos = PHOTO_SLOT_TYPES.map((t) => ({
    slotType: t,
    asset: activeAssetsMap.get(t),
    caption: currentSideLayout.photoCaptions?.[t] || t.replace(/_/g, ' '),
  })).filter((p) => Boolean(p.asset));

  const borderPx = Math.max(0, Math.round((currentSideLayout.borderWidthPt || 0) * 1.33));

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Visual A4 Front & Back Cover Designer (v{template.versionNumber || 1})
          </h3>
          <p className="text-slate-500 text-[11px] mt-0.5">
            Drag blocks to reposition or use corner handles to resize. Layouts synchronize directly with interactive preview, A4 PDF, and Word (.docx) exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => switchSide('front')}
              className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                side === 'front'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Front Cover
            </button>
            <button
              type="button"
              onClick={() => switchSide('back')}
              className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                side === 'back'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Back Cover
            </button>
          </div>

          <button
            type="button"
            onClick={loadVersions}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <History className="w-3.5 h-3.5" /> Version History
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={handleResetCover}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset Layout
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={handleSaveCoverLayout}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#0F2942] text-white font-semibold hover:bg-[#163A5C] disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save Cover Design'}
          </button>
        </div>
      </div>

      {/* Duplicate Template Bar & Version Drawer */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={dupName}
            onChange={(e) => setDupName(e.target.value)}
            placeholder={`Duplicate as (e.g. ${template.name} Copy)`}
            className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 w-64"
          />
          <button
            type="button"
            disabled={saving}
            onClick={handleDuplicateTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 font-semibold bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Copy className="w-3.5 h-3.5" /> Duplicate Template
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-slate-500 font-semibold">Page Presets:</span>
          {BG_PRESETS.map((p) => (
            <button
              key={p.hex}
              type="button"
              title={p.label}
              onClick={() => updateSideLayout({ backgroundHex: p.hex })}
              className={`w-6 h-6 rounded border ${
                currentSideLayout.backgroundHex.toUpperCase() === p.hex
                  ? 'ring-2 ring-offset-1 ring-slate-900 dark:ring-white border-slate-900'
                  : 'border-slate-300 dark:border-slate-700'
              }`}
              style={{ backgroundColor: p.hex }}
            />
          ))}
        </div>
      </div>

      {versionsOpen && (
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-slate-900 dark:text-white">Template Version History</h4>
            <button
              type="button"
              onClick={() => setVersionsOpen(false)}
              className="text-slate-500 hover:text-slate-900 font-semibold"
            >
              Close
            </button>
          </div>
          {versions.length === 0 ? (
            <p className="text-slate-500">No saved cover snapshots recorded yet.</p>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {versions.map((v) => (
                <div
                  key={v.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                >
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      v{v.version_number} — {v.label}
                    </p>
                    <p className="text-[10px] text-slate-500 tabular-nums">{v.created_at}</p>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleRestoreVersion(v.id)}
                    className="px-2.5 py-1 rounded bg-slate-900 text-white font-semibold hover:bg-slate-700"
                  >
                    Restore
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Split Workspace: A4 Interactive Canvas + Properties Inspector */}
      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* Left: A4 Portrait Aspect Canvas */}
        <div className="lg:col-span-7 flex flex-col items-center bg-slate-100 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
          <div
            ref={canvasRef}
            className="relative w-full max-w-[460px] aspect-[210/297] shadow-md overflow-hidden select-none touch-none"
            style={{
              backgroundColor: currentSideLayout.backgroundHex || '#FFFFFF',
              borderColor: currentSideLayout.borderHex || '#0F2942',
              borderStyle: borderPx > 0 ? 'solid' : 'none',
              borderWidth: `${borderPx}px`,
            }}
          >
            {/* Safe Margin Guide */}
            <div
              className="pointer-events-none absolute inset-0 border border-dashed border-slate-400/40"
              style={{
                inset: `${((currentSideLayout.marginMm || 12) / 297) * 100}% ${((currentSideLayout.marginMm || 12) / 210) * 100}%`,
              }}
            />

            {currentSideLayout.blocks.map((block) => {
              const isSelected = selectedBlock?.id === block.id;
              return (
                <div
                  key={block.id}
                  onPointerDown={(e) => beginDrag(e, block, 'move')}
                  className={`absolute cursor-move transition-shadow overflow-hidden flex flex-col justify-center ${
                    isSelected
                      ? 'ring-2 ring-amber-500 z-20'
                      : 'hover:ring-1 hover:ring-sky-500/70 z-10'
                  } ${block.visible ? 'opacity-100' : 'opacity-35 border-dashed border border-slate-400'}`}
                  style={{
                    left: `${block.xPct}%`,
                    top: `${block.yPct}%`,
                    width: `${block.wPct}%`,
                    height: `${block.hPct}%`,
                    backgroundColor: block.bgHex || 'transparent',
                    color: block.colorHex || '#0F172A',
                    textAlign: block.align || 'left',
                    padding: `${Math.max(2, Math.round((currentSideLayout.paddingMm || 4) * 0.6))}px`,
                  }}
                >
                  {/* Visual Block Preview Content */}
                  {block.kind === 'banner' && bannerAsset && (
                    <img
                      src={bannerAsset.url || `/api/public/branding-assets/${bannerAsset.id}`}
                      alt="Banner"
                      className={`absolute inset-0 w-full h-full opacity-30 pointer-events-none ${
                        block.fit === 'contain' ? 'object-contain' : 'object-cover'
                      }`}
                    />
                  )}

                  {block.kind === 'logo' && coatAsset ? (
                    <img
                      src={coatAsset.url || `/api/public/branding-assets/${coatAsset.id}`}
                      alt="Crest"
                      className={`w-full h-full pointer-events-none ${
                        block.fit === 'cover' ? 'object-cover' : 'object-contain'
                      }`}
                    />
                  ) : block.kind === 'photos' ? (
                    uploadedPhotos.length > 0 ? (
                      <div className="w-full h-full grid grid-cols-2 gap-1 pointer-events-none">
                        {uploadedPhotos.slice(0, 4).map((p) => (
                          <div key={p.slotType} className="relative h-full bg-white/80 border border-slate-300 overflow-hidden">
                            <img
                              src={p.asset!.url || `/api/public/branding-assets/${p.asset!.id}`}
                              alt={p.caption}
                              className={`w-full h-full ${block.fit === 'contain' ? 'object-contain' : 'object-cover'}`}
                            />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[9px] text-slate-500 text-center border border-dashed border-slate-300 py-2 px-1">
                        Upload CAMPUS_PHOTO / LAB_PHOTO / TRADE_PHOTO in Assets tab
                      </div>
                    )
                  ) : (
                    <div className="relative z-10 pointer-events-none px-1">
                      <p
                        className="uppercase tracking-wide truncate"
                        style={{
                          fontSize: `${Math.max(8, Math.min(16, (block.fontSizePt || 10) * 0.72))}px`,
                          fontWeight: block.fontWeight === 'bold' ? 700 : 500,
                        }}
                      >
                        {block.customTextEn || block.label}
                      </p>
                      <p className="text-[8px] opacity-75 tabular-nums">
                        {block.xPct.toFixed(0)}%, {block.yPct.toFixed(0)}% · {block.wPct.toFixed(0)}×{block.hPct.toFixed(0)}%
                      </p>
                    </div>
                  )}

                  {/* Corner Resize Handles */}
                  {isSelected && (
                    <>
                      {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                        <div
                          key={corner}
                          onPointerDown={(e) => beginDrag(e, block, corner)}
                          className={`absolute w-2.5 h-2.5 bg-amber-500 border border-white rounded-xs z-30 ${
                            corner === 'nw'
                              ? 'top-0 left-0 cursor-nwse-resize'
                              : corner === 'ne'
                              ? 'top-0 right-0 cursor-nesw-resize'
                              : corner === 'sw'
                              ? 'bottom-0 left-0 cursor-nesw-resize'
                              : 'bottom-0 right-0 cursor-nwse-resize'
                          }`}
                        />
                      ))}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Block List + Selected Block Properties + Page Margin/Border/Photo Captions */}
        <div className="lg:col-span-5 space-y-4">
          {/* Block Selector List */}
          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
            <p className="font-bold text-slate-900 dark:text-white mb-2">
              {side === 'front' ? 'Front Cover Blocks' : 'Back Cover Blocks'}
            </p>
            {currentSideLayout.blocks.map((b) => (
              <div
                key={b.id}
                className={`flex items-center justify-between px-2.5 py-1.5 rounded cursor-pointer border ${
                  selectedBlock?.id === b.id
                    ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/20'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
                onClick={() => setSelectedBlockId(b.id)}
              >
                <span className="font-medium truncate">{b.label}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                    {Math.round(b.wPct)}×{Math.round(b.hPct)}%
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateBlock(b.id, { visible: !b.visible });
                    }}
                    className="p-1 text-slate-600 dark:text-slate-300 hover:text-slate-900"
                    title={b.visible ? 'Hide block' : 'Show block'}
                  >
                    {b.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Selected Block Inspector */}
          {selectedBlock && (
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-slate-900 dark:text-white">
                  Inspector: {selectedBlock.label}
                </h4>
                <button
                  type="button"
                  onClick={() => updateBlock(selectedBlock.id, { lockAspect: !selectedBlock.lockAspect })}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-semibold ${
                    selectedBlock.lockAspect
                      ? 'border-amber-500 text-amber-700 bg-amber-50 dark:bg-amber-950/30 dark:text-amber-300'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600'
                  }`}
                >
                  {selectedBlock.lockAspect ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  {selectedBlock.lockAspect ? 'Aspect Locked' : 'Free Aspect'}
                </button>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {(['xPct', 'yPct', 'wPct', 'hPct'] as const).map((coord) => (
                  <label key={coord} className="space-y-1">
                    <span className="block text-[10px] font-semibold uppercase text-slate-500">
                      {coord.replace('Pct', ' %')}
                    </span>
                    <input
                      type="number"
                      step="0.5"
                      min={coord.startsWith('w') ? 10 : coord.startsWith('h') ? 4 : 0}
                      max={100}
                      value={selectedBlock[coord]}
                      onChange={(e) => updateBlock(selectedBlock.id, { [coord]: Number(e.target.value) })}
                      className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                    />
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="block text-[10px] font-semibold uppercase text-slate-500">Align</span>
                  <select
                    value={selectedBlock.align || 'left'}
                    onChange={(e) => updateBlock(selectedBlock.id, { align: e.target.value as CoverBlock['align'] })}
                    className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="block text-[10px] font-semibold uppercase text-slate-500">Image Fit</span>
                  <select
                    value={selectedBlock.fit || 'contain'}
                    onChange={(e) => updateBlock(selectedBlock.id, { fit: e.target.value as CoverBlock['fit'] })}
                    className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="contain">Contain</option>
                    <option value="cover">Cover</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="block text-[10px] font-semibold uppercase text-slate-500">Font Pt</span>
                  <input
                    type="number"
                    min={6}
                    max={32}
                    value={selectedBlock.fontSizePt ?? 10}
                    onChange={(e) => updateBlock(selectedBlock.id, { fontSizePt: Number(e.target.value) })}
                    className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2 items-end">
                <label className="space-y-1">
                  <span className="block text-[10px] font-semibold uppercase text-slate-500">Weight</span>
                  <select
                    value={selectedBlock.fontWeight || 'normal'}
                    onChange={(e) => updateBlock(selectedBlock.id, { fontWeight: e.target.value as CoverBlock['fontWeight'] })}
                    className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="normal">Normal</option>
                    <option value="bold">Bold</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="block text-[10px] font-semibold uppercase text-slate-500">Text Hex</span>
                  <div className="flex items-center gap-1">
                    <input
                      type="color"
                      value={selectedBlock.colorHex || '#0F172A'}
                      onChange={(e) => updateBlock(selectedBlock.id, { colorHex: e.target.value })}
                      className="w-7 h-7 rounded border border-slate-300 shrink-0"
                    />
                    <input
                      value={selectedBlock.colorHex || ''}
                      onChange={(e) => updateBlock(selectedBlock.id, { colorHex: e.target.value })}
                      placeholder="#0F172A"
                      className="w-full px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[10px]"
                    />
                  </div>
                </label>

                <label className="space-y-1">
                  <span className="block text-[10px] font-semibold uppercase text-slate-500">Block Fill</span>
                  <div className="flex items-center gap-1">
                    <input
                      type="color"
                      value={selectedBlock.bgHex || '#FFFFFF'}
                      onChange={(e) => updateBlock(selectedBlock.id, { bgHex: e.target.value })}
                      className="w-7 h-7 rounded border border-slate-300 shrink-0"
                    />
                    <input
                      value={selectedBlock.bgHex || ''}
                      onChange={(e) => updateBlock(selectedBlock.id, { bgHex: e.target.value })}
                      placeholder="Transparent"
                      className="w-full px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[10px]"
                    />
                  </div>
                </label>
              </div>

              {['text', 'title', 'badge', 'banner'].includes(selectedBlock.kind) && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <input
                    value={selectedBlock.customTextEn || ''}
                    onChange={(e) => updateBlock(selectedBlock.id, { customTextEn: e.target.value })}
                    placeholder="Custom Override Text (EN)"
                    className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    value={selectedBlock.customTextFr || ''}
                    onChange={(e) => updateBlock(selectedBlock.id, { customTextFr: e.target.value })}
                    placeholder="Texte Personnalisé (FR)"
                    className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              )}
            </div>
          )}

          {/* Page Margins, Padding, Border & Photo Captions */}
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
            <h4 className="font-bold text-slate-900 dark:text-white">
              {side === 'front' ? 'Front' : 'Back'} Page Frame & Margins
            </h4>
            <div className="grid grid-cols-4 gap-2">
              <label className="space-y-1">
                <span className="block text-[10px] font-semibold uppercase text-slate-500">Margin mm</span>
                <input
                  type="number"
                  min={6}
                  max={28}
                  value={currentSideLayout.marginMm}
                  onChange={(e) => updateSideLayout({ marginMm: Number(e.target.value) })}
                  className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[10px] font-semibold uppercase text-slate-500">Pad mm</span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={currentSideLayout.paddingMm}
                  onChange={(e) => updateSideLayout({ paddingMm: Number(e.target.value) })}
                  className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[10px] font-semibold uppercase text-slate-500">Border pt</span>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={6}
                  value={currentSideLayout.borderWidthPt}
                  onChange={(e) => updateSideLayout({ borderWidthPt: Number(e.target.value) })}
                  className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[10px] font-semibold uppercase text-slate-500">Border Hex</span>
                <input
                  type="color"
                  value={currentSideLayout.borderHex || '#0F2942'}
                  onChange={(e) => updateSideLayout({ borderHex: e.target.value })}
                  className="w-full h-7 rounded border border-slate-300"
                />
              </label>
            </div>

            {side === 'back' && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  Uploaded Photo Captions ({uploadedPhotos.length} uploaded)
                </p>
                {PHOTO_SLOT_TYPES.map((slot) => {
                  const asset = activeAssetsMap.get(slot);
                  return (
                    <div key={slot} className="flex items-center gap-2">
                      {asset ? (
                        <img
                          src={asset.url || `/api/public/branding-assets/${asset.id}`}
                          alt={slot}
                          className="w-9 h-7 object-cover rounded border border-slate-300 shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-7 rounded border border-dashed border-slate-300 flex items-center justify-center text-[8px] text-slate-400 shrink-0">
                          —
                        </div>
                      )}
                      <span className="font-mono text-[10px] text-slate-500 w-28 shrink-0">{slot}</span>
                      <input
                        value={currentSideLayout.photoCaptions?.[slot] || ''}
                        onChange={(e) =>
                          updateSideLayout({
                            photoCaptions: {
                              ...(currentSideLayout.photoCaptions || {}),
                              [slot]: e.target.value,
                            },
                          })
                        }
                        placeholder="Caption on Back Cover & Exports"
                        className="flex-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

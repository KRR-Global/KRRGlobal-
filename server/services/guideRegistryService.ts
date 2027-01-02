import crypto from 'crypto';
import { db, logAudit } from '../db.ts';
import { generatePlatformGuidePdf } from './platformGuidePdf.ts';
import { generateSuperAdminPresentationPdf } from './superAdminGuidePdf.ts';
import { DEFAULT_PORTAL_ROUTE_SLUGS, SYSTEM_ROLE_TEMPLATES } from './rbacService.ts';
import { getCloudObjectByUuid, readCloudObjectBuffer, uploadCloudObject, deleteCloudObject } from './storageService.ts';

export type GuideKey = 'public_navigation_guide' | 'super_admin_presentation_guide';

export interface GuideMetadata {
  guideKey: GuideKey;
  lang: 'en' | 'fr';
  version: number;
  sourceRevision: string;
  pageCount: number;
  expectedPages: number;
  isFresh: boolean;
  sizeBytes: number;
  fileSha256: string;
  generatedAt: string;
}

const GUIDE_TEMPLATE_VERSION = '2027-01-v2';

/**
 * Counts real /Type /Page objects inside a PDFKit-generated PDF buffer.
 */
export function countPdfPages(buffer: Buffer): number {
  const text = buffer.toString('latin1');
  const matches = text.match(/\/Type\s*\/Page\b(?!s)/g);
  return matches ? matches.length : 0;
}

/**
 * Computes a deterministic SHA-256 fingerprint of the live platform state relevant to each guide.
 * Whenever plans, settings, education levels, roles, portals, or template versions change,
 * the revision automatically updates and triggers a verified regeneration on next download.
 */
export async function computeGuideSourceRevision(guideKey: GuideKey, lang: 'en' | 'fr'): Promise<string> {
  const [plans, settings, levelCount, migCount, schoolCount] = await Promise.all([
    db
      .prepare(
        `SELECT id, name_en, name_fr, currency, billing_period, price, max_students, max_staff, features_json, is_active
         FROM saas_subscription_plans ORDER BY id ASC`
      )
      .all()
      .catch(() => []),
    db
      .prepare(
        `SELECT platform_name, support_email, support_phone, website_url, whatsapp_number
         FROM saas_platform_settings LIMIT 1`
      )
      .get()
      .catch(() => null),
    db.prepare(`SELECT COUNT(*) AS cnt FROM education_levels`).get<{ cnt: number }>().catch(() => ({ cnt: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM schema_migrations`).get<{ cnt: number }>().catch(() => ({ cnt: 0 })),
    guideKey === 'super_admin_presentation_guide'
      ? db.prepare(`SELECT COUNT(*) AS cnt FROM schools`).get<{ cnt: number }>().catch(() => ({ cnt: 0 }))
      : Promise.resolve({ cnt: 0 }),
  ]);

  const payload = {
    guideKey,
    lang,
    templateVersion: GUIDE_TEMPLATE_VERSION,
    portalCount: Object.keys(DEFAULT_PORTAL_ROUTE_SLUGS).length,
    roleTemplateCount: SYSTEM_ROLE_TEMPLATES.length,
    educationLevelCount: Number(levelCount?.cnt ?? 0),
    migrationCount: Number(migCount?.cnt ?? 0),
    schoolCount: Number(schoolCount?.cnt ?? 0),
    settings,
    plans,
  };

  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 24);
}

export async function getGuideStatus(guideKey: GuideKey, lang: 'en' | 'fr'): Promise<GuideMetadata> {
  const expectedPages = guideKey === 'public_navigation_guide' ? 8 : 10;
  const latestRevision = await computeGuideSourceRevision(guideKey, lang);
  const existing = (await db
    .prepare(
      `SELECT guide_key, lang, version, source_revision, page_count, storage_file_uuid, file_sha256, size_bytes, generated_at
       FROM generated_platform_guides
       WHERE guide_key = ? AND lang = ?
       LIMIT 1`
    )
    .get(guideKey, lang)) as Record<string, unknown> | undefined;

  if (!existing) {
    return {
      guideKey,
      lang,
      version: 0,
      sourceRevision: latestRevision,
      pageCount: 0,
      expectedPages,
      isFresh: false,
      sizeBytes: 0,
      fileSha256: '',
      generatedAt: '',
    };
  }

  const obj = existing.storage_file_uuid
    ? await getCloudObjectByUuid(String(existing.storage_file_uuid)).catch(() => null)
    : null;
  const isFresh =
    Boolean(obj) &&
    String(existing.source_revision) === latestRevision &&
    Number(existing.page_count) === expectedPages;

  return {
    guideKey,
    lang,
    version: Number(existing.version || 1),
    sourceRevision: String(existing.source_revision || ''),
    pageCount: Number(existing.page_count || 0),
    expectedPages,
    isFresh,
    sizeBytes: Number(existing.size_bytes || 0),
    fileSha256: String(existing.file_sha256 || ''),
    generatedAt: String(existing.generated_at || ''),
  };
}

export async function getOrGenerateVerifiedGuide(params: {
  guideKey: GuideKey;
  lang: 'en' | 'fr';
  baseUrl: string;
  actorUserId?: number | null;
  forceRegenerate?: boolean;
}): Promise<{ buffer: Buffer; meta: GuideMetadata; regenerated: boolean }> {
  const { guideKey, lang, baseUrl, actorUserId = null, forceRegenerate = false } = params;
  const expectedPages = guideKey === 'public_navigation_guide' ? 8 : 10;
  const latestRevision = await computeGuideSourceRevision(guideKey, lang);

  const existing = (await db
    .prepare(
      `SELECT * FROM generated_platform_guides WHERE guide_key = ? AND lang = ? LIMIT 1`
    )
    .get(guideKey, lang)) as Record<string, unknown> | undefined;

  if (
    !forceRegenerate &&
    existing &&
    String(existing.source_revision) === latestRevision &&
    Number(existing.page_count) === expectedPages &&
    existing.storage_file_uuid
  ) {
    try {
      const obj = await getCloudObjectByUuid(String(existing.storage_file_uuid));
      if (obj) {
        const cachedBuf = await readCloudObjectBuffer(obj);
        if (cachedBuf.length > 100 && countPdfPages(cachedBuf) === expectedPages) {
          return {
            buffer: cachedBuf,
            regenerated: false,
            meta: {
              guideKey,
              lang,
              version: Number(existing.version || 1),
              sourceRevision: latestRevision,
              pageCount: expectedPages,
              expectedPages,
              isFresh: true,
              sizeBytes: cachedBuf.length,
              fileSha256: String(existing.file_sha256 || ''),
              generatedAt: String(existing.generated_at || ''),
            },
          };
        }
      }
    } catch {
      // Fall through to fresh regeneration
    }
  }

  // Generate fresh PDF buffer
  const pdfBuffer =
    guideKey === 'public_navigation_guide'
      ? await generatePlatformGuidePdf({ lang, baseUrl })
      : await generateSuperAdminPresentationPdf({ lang, baseUrl });

  const actualPages = countPdfPages(pdfBuffer);
  if (actualPages !== expectedPages) {
    throw new Error(
      `Guide validation failed: expected exactly ${expectedPages} pages for ${guideKey} (${lang}), but generated ${actualPages}.`
    );
  }

  const fileSha256 = crypto.createHash('sha256').update(pdfBuffer).digest('hex');
  const nextVersion = existing ? Number(existing.version || 0) + 1 : 1;
  const filename =
    guideKey === 'public_navigation_guide'
      ? `KRR-GLOBAL-Navigation-Guide-${lang.toUpperCase()}-v${nextVersion}.pdf`
      : `KRR-GLOBAL-Super-Admin-Presentation-Guide-${lang.toUpperCase()}-v${nextVersion}.pdf`;

  const stored = await uploadCloudObject({
    schoolId: null,
    ownerUserId: actorUserId,
    bucket: 'generated-pdfs',
    entityType: guideKey,
    entityId: `${lang}-v${nextVersion}`,
    originalFilename: filename,
    buffer: pdfBuffer,
    mimeType: 'application/pdf',
    ext: '.pdf',
    accessLevel: 'PRIVATE',
  });

  const nowIso = new Date().toISOString().slice(0, 19).replace('T', ' ');
  await db
    .prepare(
      `INSERT INTO generated_platform_guides (
         guide_key, lang, version, source_revision, page_count,
         storage_file_uuid, file_sha256, size_bytes, generated_by, generated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(guide_key, lang) DO UPDATE SET
         version = excluded.version,
         source_revision = excluded.source_revision,
         page_count = excluded.page_count,
         storage_file_uuid = excluded.storage_file_uuid,
         file_sha256 = excluded.file_sha256,
         size_bytes = excluded.size_bytes,
         generated_by = excluded.generated_by,
         generated_at = excluded.generated_at`
    )
    .run(
      guideKey,
      lang,
      nextVersion,
      latestRevision,
      actualPages,
      stored.file_uuid,
      fileSha256,
      pdfBuffer.length,
      actorUserId,
      nowIso
    );

  // Clean up previous stored object asynchronously if replaced
  if (existing?.storage_file_uuid && String(existing.storage_file_uuid) !== stored.file_uuid) {
    getCloudObjectByUuid(String(existing.storage_file_uuid))
      .then((old) => (old ? deleteCloudObject(old) : undefined))
      .catch(() => {});
  }

  await logAudit({
    schoolId: null,
    actorUserId: actorUserId ?? null,
    entityType: 'generated_platform_guide',
    entityId: `${guideKey}:${lang}`,
    action: 'GUIDE_REGENERATED',
    details: { version: nextVersion, sourceRevision: latestRevision, pageCount: actualPages, sizeBytes: pdfBuffer.length },
  }).catch(() => {});

  return {
    buffer: pdfBuffer,
    regenerated: true,
    meta: {
      guideKey,
      lang,
      version: nextVersion,
      sourceRevision: latestRevision,
      pageCount: actualPages,
      expectedPages,
      isFresh: true,
      sizeBytes: pdfBuffer.length,
      fileSha256,
      generatedAt: nowIso,
    },
  };
}

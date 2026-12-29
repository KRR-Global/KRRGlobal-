import { Router } from 'express';
import multer from 'multer';
import { db, DOCUMENTS_DIR, logAudit, SCANNER_DIR } from '../db.ts';
import {
  authenticate,
  requireAnyPermission,
  requirePermission,
  requireSchoolContext,
  wrapRouterAsync,
} from '../security.ts';
import {
  analyzeAndVerifyReportCard,
  ExtractedSubjectScore,
  getOrInitScannerConfig,
} from '../services/reportCardScannerService.ts';
import { readLegacyOrCloudBuffer } from '../services/storageService.ts';

export const reportCardScannerRouter = wrapRouterAsync(Router());

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const SCANNER_VIEW_ROLES = [
  'platform_super_admin',
  'school_owner',
  'principal',
  'admissions_officer',
  'teacher',
] as const;

const SCANNER_ADMIN_ROLES = [
  'platform_super_admin',
  'school_owner',
  'principal',
  'admissions_officer',
] as const;

const SCANNER_CONFIG_ROLES = ['platform_super_admin', 'school_owner', 'principal'] as const;

reportCardScannerRouter.get(
  '/school/report-card-scanner/overview',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['marks:review', 'marks:enter', 'admissions:view']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const config = await getOrInitScannerConfig(sid);

    const issuedRecords = await db
      .prepare(
        `SELECT rcr.*, st.full_name AS student_name, st.student_reg_no,
                c.name AS class_name, ay.name AS academic_year_name,
                u.full_name AS issued_by_name
         FROM report_card_records rcr
         JOIN students st ON st.id = rcr.student_id
         LEFT JOIN classes c ON c.id = rcr.class_id
         LEFT JOIN academic_years ay ON ay.id = rcr.academic_year_id
         LEFT JOIN users u ON u.id = rcr.issued_by
         WHERE rcr.school_id = ?
         ORDER BY rcr.issued_at DESC
         LIMIT 100`
      )
      .all(sid);

    const scans = await db
      .prepare(
        `SELECT rcs.*, u.full_name AS scanned_by_name, rv.full_name AS reviewed_by_name,
                rcr.verification_code AS matched_verification_code,
                adm.application_number AS admission_number,
                st.full_name AS linked_student_name
         FROM report_card_scans rcs
         LEFT JOIN users u ON u.id = rcs.scanned_by_user_id
         LEFT JOIN users rv ON rv.id = rcs.reviewed_by
         LEFT JOIN report_card_records rcr ON rcr.id = rcs.matched_record_id
         LEFT JOIN admissions adm ON adm.id = rcs.admission_id
         LEFT JOIN students st ON st.id = rcs.student_id
         WHERE rcs.school_id = ?
         ORDER BY rcs.created_at DESC, rcs.id DESC
         LIMIT 100`
      )
      .all(sid);

    const normalizedRecords = issuedRecords.map((r) => {
      const rec = r as Record<string, unknown>;
      return {
        ...rec,
        weighted_average: Number(rec.weighted_average ?? 0),
        total_coefficient: Number(rec.total_coefficient ?? 0),
        subject_count: Number(rec.subject_count ?? 0),
      };
    });

    const normalizedScans = scans.map((s) => {
      const sc = s as Record<string, unknown>;
      return {
        ...sc,
        trust_score: Number(sc.trust_score ?? 0),
        claimed_average: sc.claimed_average !== null && sc.claimed_average !== undefined ? Number(sc.claimed_average) : null,
        recomputed_average: sc.recomputed_average !== null && sc.recomputed_average !== undefined ? Number(sc.recomputed_average) : null,
      };
    });

    res.json({ config, issuedRecords: normalizedRecords, scans: normalizedScans });
  }
);

reportCardScannerRouter.put(
  '/school/report-card-scanner/config',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['marks:review', 'settings:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    await getOrInitScannerConfig(sid);
    const body = req.body ?? {};

    const toFlag = (v: unknown, fallback: number): number =>
      v === undefined ? fallback : v ? 1 : 0;

    const current = await getOrInitScannerConfig(sid);
    const maxSubjectScore = Number(body.max_subject_score ?? current.max_subject_score);
    const minPassingAverage = Number(body.min_passing_average ?? current.min_passing_average);
    const averageTolerance = Number(body.average_tolerance ?? current.average_tolerance);
    const autoAuthenticThreshold = Math.round(Number(body.auto_authentic_threshold ?? current.auto_authentic_threshold));
    const fraudFlagThreshold = Math.round(Number(body.fraud_flag_threshold ?? current.fraud_flag_threshold));

    if (
      !Number.isFinite(maxSubjectScore) ||
      maxSubjectScore <= 0 ||
      !Number.isFinite(minPassingAverage) ||
      minPassingAverage < 0 ||
      !Number.isFinite(averageTolerance) ||
      averageTolerance < 0 ||
      !Number.isFinite(autoAuthenticThreshold) ||
      !Number.isFinite(fraudFlagThreshold) ||
      autoAuthenticThreshold < fraudFlagThreshold ||
      autoAuthenticThreshold > 100 ||
      fraudFlagThreshold < 0
    ) {
      res.status(400).json({
        error:
          'Invalid threshold values. Ensure max score > 0, tolerance >= 0, and 0 <= fraud threshold <= authentic threshold <= 100.',
      });
      return;
    }

    await db
      .prepare(
        `UPDATE report_card_scanner_configs SET
           scanner_enabled = ?,
           allow_public_qr_verification = ?,
           require_verification_code_for_internal = ?,
           check_arithmetic_consistency = ?,
           detect_visual_tampering = ?,
           require_stamp_and_signature = ?,
           detect_duplicate_file_hash = ?,
           strict_student_name_match = ?,
           max_subject_score = ?,
           min_passing_average = ?,
           average_tolerance = ?,
           auto_authentic_threshold = ?,
           fraud_flag_threshold = ?,
           issuer_declaration = ?,
           updated_by = ?,
           updated_at = datetime('now')
         WHERE school_id = ?`
      )
      .run(
        toFlag(body.scanner_enabled, current.scanner_enabled),
        toFlag(body.allow_public_qr_verification, current.allow_public_qr_verification),
        toFlag(body.require_verification_code_for_internal, current.require_verification_code_for_internal),
        toFlag(body.check_arithmetic_consistency, current.check_arithmetic_consistency),
        toFlag(body.detect_visual_tampering, current.detect_visual_tampering),
        toFlag(body.require_stamp_and_signature, current.require_stamp_and_signature),
        toFlag(body.detect_duplicate_file_hash, current.detect_duplicate_file_hash),
        toFlag(body.strict_student_name_match, current.strict_student_name_match),
        maxSubjectScore,
        minPassingAverage,
        averageTolerance,
        autoAuthenticThreshold,
        fraudFlagThreshold,
        body.issuer_declaration !== undefined ? String(body.issuer_declaration).trim() : current.issuer_declaration,
        req.user!.id,
        sid
      );

    const updated = await getOrInitScannerConfig(sid);
    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'report_card_scanner_config',
      entityId: sid,
      action: 'SCANNER_CONFIG_UPDATED',
      details: updated as unknown as Record<string, unknown>,
      ipAddress: req.ip,
    });

    res.json({ ok: true, config: updated });
  }
);

reportCardScannerRouter.post(
  '/school/report-card-scanner/scan',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['marks:review', 'marks:enter', 'admissions:view']),
  (req, res, next) => {
    upload.single('file')(req, res, (err: unknown) => {
      if (err) {
        const msg = err instanceof Error ? err.message : 'Invalid file upload.';
        res.status(400).json({ error: msg.includes('File too large') ? 'File exceeds the 10 MB scanner limit.' : msg });
        return;
      }
      next();
    });
  },
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const body = req.body ?? {};
    const scanSource = ['UPLOAD', 'CAMERA', 'QR_CODE', 'ADMISSION_DOC'].includes(String(body.scanSource || '').toUpperCase())
      ? (String(body.scanSource).toUpperCase() as 'UPLOAD' | 'CAMERA' | 'QR_CODE' | 'ADMISSION_DOC')
      : req.file
        ? 'UPLOAD'
        : 'QR_CODE';

    let fileBuffer = req.file?.buffer;
    let originalFilename = req.file?.originalname;
    let mimeType = req.file?.mimetype;

    // Optional: scan an existing uploaded admission document directly by documentId
    const admissionDocumentId = body.documentId ? Number(body.documentId) : null;
    let admissionId = body.admissionId ? Number(body.admissionId) : null;
    if (!fileBuffer && admissionDocumentId) {
      const doc = await db
        .prepare(`SELECT * FROM documents WHERE id = ? AND school_id = ?`)
        .get<{ id: number; admission_id: number | null; stored_filename: string; original_filename: string; mime_type: string }>(
          admissionDocumentId,
          sid
        );
      if (!doc) {
        res.status(404).json({ error: 'Admission document not found.' });
        return;
      }
      try {
        const loaded = await readLegacyOrCloudBuffer({
          storedFilename: doc.stored_filename,
          schoolId: sid,
          legacyDir: DOCUMENTS_DIR,
        });
        fileBuffer = loaded.buffer;
        originalFilename = doc.original_filename;
        mimeType = doc.mime_type;
        if (!admissionId && doc.admission_id) admissionId = doc.admission_id;
      } catch {
        res.status(404).json({ error: 'Document file missing on storage.' });
        return;
      }
    }

    const enteredVerificationCode = body.verificationCode ? String(body.verificationCode).trim() : '';
    if (!fileBuffer && !enteredVerificationCode) {
      res.status(400).json({ error: 'Upload a report card image/PDF, capture from camera, or enter a verification/QR code.' });
      return;
    }

    let claimedSubjects: ExtractedSubjectScore[] | undefined;
    if (body.claimedSubjects) {
      try {
        const raw = typeof body.claimedSubjects === 'string' ? JSON.parse(body.claimedSubjects) : body.claimedSubjects;
        if (Array.isArray(raw)) claimedSubjects = raw as ExtractedSubjectScore[];
      } catch {
        // ignore invalid json
      }
    }

    try {
      const result = await analyzeAndVerifyReportCard({
        schoolId: sid,
        actorUserId: req.user!.id,
        scanSource,
        fileBuffer,
        originalFilename,
        mimeType,
        enteredVerificationCode,
        claimedStudentName: body.claimedStudentName ? String(body.claimedStudentName) : undefined,
        claimedAverage:
          body.claimedAverage !== undefined && body.claimedAverage !== '' && !Number.isNaN(Number(body.claimedAverage))
            ? Number(body.claimedAverage)
            : null,
        claimedSubjects,
        admissionId,
        studentId: body.studentId ? Number(body.studentId) : null,
        ipAddress: req.ip,
      });

      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  }
);

reportCardScannerRouter.patch(
  '/school/report-card-scanner/scans/:id/review',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['marks:review', 'admissions:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const scanId = Number(req.params.id);
    const { reviewStatus, reviewNotes } = req.body ?? {};
    if (!['PENDING', 'CONFIRMED_LEGITIMATE', 'CONFIRMED_FRAUD'].includes(String(reviewStatus))) {
      res.status(400).json({ error: 'reviewStatus must be PENDING, CONFIRMED_LEGITIMATE, or CONFIRMED_FRAUD.' });
      return;
    }

    const existing = await db
      .prepare(`SELECT id FROM report_card_scans WHERE id = ? AND school_id = ?`)
      .get(scanId, sid);
    if (!existing) {
      res.status(404).json({ error: 'Scan record not found.' });
      return;
    }

    await db
      .prepare(
        `UPDATE report_card_scans SET
           review_status = ?,
           review_notes = COALESCE(NULLIF(?, ''), review_notes),
           reviewed_by = ?,
           reviewed_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      )
      .run(String(reviewStatus), String(reviewNotes || '').trim(), req.user!.id, scanId, sid);

    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'report_card_scan',
      entityId: scanId,
      action: `SCAN_REVIEW_${reviewStatus}`,
      details: { reviewNotes: String(reviewNotes || '').trim() },
      ipAddress: req.ip,
    });

    res.json({ ok: true, reviewStatus });
  }
);

reportCardScannerRouter.patch(
  '/school/report-card-scanner/records/:id/status',
  authenticate,
  requireSchoolContext,
  requirePermission('marks:review'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const recordId = Number(req.params.id);
    const { status, reason } = req.body ?? {};
    if (!['VALID', 'REVOKED'].includes(String(status))) {
      res.status(400).json({ error: 'status must be VALID or REVOKED.' });
      return;
    }

    const existing = await db
      .prepare(`SELECT id, verification_code FROM report_card_records WHERE id = ? AND school_id = ?`)
      .get<{ id: number; verification_code: string }>(recordId, sid);
    if (!existing) {
      res.status(404).json({ error: 'Official report card record not found.' });
      return;
    }

    await db
      .prepare(`UPDATE report_card_records SET status = ?, revoked_reason = ? WHERE id = ? AND school_id = ?`)
      .run(String(status), status === 'REVOKED' ? String(reason || 'Revoked by administrator').trim() : '', recordId, sid);

    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'report_card_record',
      entityId: recordId,
      action: status === 'REVOKED' ? 'REPORT_CARD_REVOKED' : 'REPORT_CARD_REINSTATED',
      details: { verificationCode: existing.verification_code, reason: reason || '' },
      ipAddress: req.ip,
    });

    res.json({ ok: true, status });
  }
);

reportCardScannerRouter.get(
  '/school/report-card-scanner/scans/:id/file',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['marks:review', 'marks:enter', 'admissions:view']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const scanId = Number(req.params.id);
    const scan = await db
      .prepare(`SELECT stored_filename, original_filename, mime_type FROM report_card_scans WHERE id = ? AND school_id = ?`)
      .get<{ stored_filename: string; original_filename: string; mime_type?: string }>(scanId, sid);

    if (!scan || !scan.stored_filename) {
      res.status(404).json({ error: 'Scanned file not found for this scan entry.' });
      return;
    }

    try {
      const loaded = await readLegacyOrCloudBuffer({
        storedFilename: scan.stored_filename,
        schoolId: sid,
        legacyDir: SCANNER_DIR,
      });
      res.setHeader('Content-Type', loaded.mimeType || scan.mime_type || 'application/octet-stream');
      res.setHeader('Content-Disposition', `inline; filename="${(scan.original_filename || 'scan').replace(/"/g, '')}"`);
      res.send(loaded.buffer);
    } catch {
      res.status(404).json({ error: 'Stored scan file missing from storage.' });
    }
  }
);

// Public QR / Verification Code Check for Official Report Cards (respects school's allow_public_qr_verification)
reportCardScannerRouter.get('/public/verify-report-card/:code', async (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const row = await db
    .prepare(
      `SELECT rcr.verification_code, rcr.term, rcr.weighted_average, rcr.total_coefficient,
              rcr.subject_count, rcr.snapshot_hash, rcr.document_sha256, rcr.status,
              rcr.revoked_reason, rcr.issued_at, rcr.school_id,
              sc.name AS school_name, sc.slug AS school_slug,
              st.full_name AS student_name, st.student_reg_no,
              c.name AS class_name, ay.name AS academic_year_name
       FROM report_card_records rcr
       JOIN schools sc ON sc.id = rcr.school_id
       JOIN students st ON st.id = rcr.student_id
       LEFT JOIN classes c ON c.id = rcr.class_id
       LEFT JOIN academic_years ay ON ay.id = rcr.academic_year_id
       WHERE rcr.verification_code = ?`
    )
    .get<Record<string, unknown>>(code);

  if (!row) {
    res.status(404).json({ verified: false, error: 'Report card verification code not found in official ledger.' });
    return;
  }

  const cfg = await getOrInitScannerConfig(Number(row.school_id));
  if (!cfg.allow_public_qr_verification) {
    res.status(403).json({
      verified: false,
      error: 'Public report card verification is restricted by this school. Contact the school registrar.',
    });
    return;
  }

  res.json({
    verified: row.status === 'VALID',
    reportCard: {
      verification_code: row.verification_code,
      status: row.status,
      revoked_reason: row.revoked_reason,
      school_name: row.school_name,
      school_slug: row.school_slug,
      student_name: row.student_name,
      student_reg_no: row.student_reg_no,
      class_name: row.class_name,
      academic_year_name: row.academic_year_name,
      term: row.term,
      weighted_average: Number(row.weighted_average ?? 0),
      total_coefficient: Number(row.total_coefficient ?? 0),
      subject_count: Number(row.subject_count ?? 0),
      snapshot_hash: row.snapshot_hash,
      document_sha256: row.document_sha256,
      issued_at: row.issued_at,
    },
  });
});

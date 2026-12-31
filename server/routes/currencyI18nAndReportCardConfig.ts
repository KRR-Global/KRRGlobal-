import crypto from 'crypto';
import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import { BRANDING_DIR, db, DOCUMENTS_DIR, logAudit } from '../db.ts';
import {
  authenticate,
  hasPermission,
  requireAnyPermission,
  requirePermission,
  requireRoles,
  requireSchoolContext,
  validateBrandingAssetFile,
  wrapRouterAsync,
} from '../security.ts';
import {
  convertWithVerifiedRate,
  getCurrencyCatalogEntry,
  getMergedTranslations,
  getPlatformCurrencies,
  getSchoolCurrencyConfig,
  getSchoolLanguageConfig,
  upsertTranslationOverride,
  VerifiedFxRateMissingError,
} from '../services/currencyAndI18nService.ts';
import { seedSchoolReportCardDefaults } from '../services/reportCardDefaults.ts';
import { generateMultiPageReportCardDocx } from '../services/reportCardDocxService.ts';
import {
  buildStudentReportCardPacket,
  DEFAULT_COVER_LAYOUT,
  evaluateScoreWithScale,
  generateMultiPageReportCardPdf,
  GradingBandInput,
  loadSchoolGradingAndTemplateConfig,
  normalizeCoverLayout,
  ReportCardNotPublishedError,
  ReportCardValidationError,
  saveReportCardDraftEdits,
  transitionReportCardWorkflow,
  validateGradingBands,
} from '../services/reportCardService.ts';
import { readLegacyOrCloudBuffer, uploadCloudObject } from '../services/storageService.ts';

export const currencyI18nAndReportCardConfigRouter = wrapRouterAsync(Router());

const uploadAsset = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const REPORT_CARD_ASSET_TYPES = new Set([
  'MAIN_LOGO',
  'ALT_LOGO',
  'LIGHT_LOGO',
  'DARK_LOGO',
  'FAVICON',
  'APP_ICON',
  'STAMP',
  'LETTERHEAD',
  'BANNER',
  'CAMPUS_PHOTO',
  'LAB_PHOTO',
  'CAMPUS_PHOTO_2',
  'TRADE_PHOTO',
  'WORKSHOP_PHOTO',
  'COAT_OF_ARMS',
  'FRONT_BANNER',
]);

async function assertCanAccessStudent(
  req: Express.Request,
  schoolId: number,
  studentId: number,
  requireStaffWrite = false
): Promise<{ allowed: boolean; student?: Record<string, unknown>; reason?: string }> {
  const student = (await db
    .prepare(`SELECT * FROM students WHERE id = ? AND school_id = ?`)
    .get(studentId, schoolId)) as Record<string, unknown> | undefined;

  if (!student) {
    return { allowed: false, reason: 'Student not found.' };
  }

  const role = req.user!.role;
  if (role === 'parent') {
    if (requireStaffWrite) return { allowed: false, reason: 'Parents cannot modify academic records.' };
    const parent = await db
      .prepare(`SELECT id FROM parents WHERE school_id = ? AND user_id = ?`)
      .get<{ id: number }>(schoolId, req.user!.id);
    if (!parent || parent.id !== student.parent_id) {
      return { allowed: false, reason: 'Access denied to another guardian’s student.' };
    }
    return { allowed: true, student };
  }

  if (role === 'student') {
    if (requireStaffWrite) return { allowed: false, reason: 'Students cannot modify academic records.' };
    if (student.user_id !== req.user!.id) {
      return { allowed: false, reason: 'Access denied.' };
    }
    return { allowed: true, student };
  }

  if (role === 'teacher') {
    const assigned = student.class_id
      ? await db
          .prepare(
            `SELECT id FROM teacher_assignments
             WHERE school_id = ? AND teacher_user_id = ? AND class_id = ? AND COALESCE(is_active, 1) = 1`
          )
          .get(schoolId, req.user!.id, student.class_id)
      : null;
    const classTeacher = student.class_id
      ? await db
          .prepare(`SELECT id FROM classes WHERE id = ? AND school_id = ? AND class_teacher_user_id = ?`)
          .get(student.class_id, schoolId, req.user!.id)
      : null;
    if (!assigned && !classTeacher) {
      return { allowed: false, reason: 'Access denied to student outside your assigned classes.' };
    }
    return { allowed: true, student };
  }

  if (
    role === 'platform_super_admin' ||
    hasPermission(req.user!, 'academics:view') ||
    hasPermission(req.user!, 'academics:manage') ||
    hasPermission(req.user!, 'marks:review') ||
    hasPermission(req.user!, 'report_cards:configure') ||
    hasPermission(req.user!, 'report_cards:approve') ||
    hasPermission(req.user!, 'report_cards:publish') ||
    hasPermission(req.user!, 'report_cards:export') ||
    hasPermission(req.user!, 'students:view')
  ) {
    return { allowed: true, student };
  }

  return { allowed: false, reason: 'Insufficient permissions.' };
}

// ============================================================================
// 1. PLATFORM CURRENCY CATALOG & TENANT CURRENCY GOVERNANCE
// ============================================================================

currencyI18nAndReportCardConfigRouter.get('/platform/currencies', async (req, res) => {
  const includeInactive = String(req.query.includeInactive || '') === '1';
  const currencies = await getPlatformCurrencies(includeInactive);
  res.json({ currencies });
});

currencyI18nAndReportCardConfigRouter.post(
  '/platform/currencies',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const { code, nameEn, nameFr, symbol, decimalPrecision, locale, isDefault, isActive, sortOrder } = req.body ?? {};
    const cleanCode = String(code || '').trim().toUpperCase();
    if (!/^[A-Z]{3,6}$/.test(cleanCode) || !nameEn || !symbol) {
      res.status(400).json({ error: 'Valid ISO currency code (3–6 uppercase letters), nameEn, and symbol are required.' });
      return;
    }

    const precision = Math.max(0, Math.min(4, Number(decimalPrecision ?? (cleanCode === 'XAF' || cleanCode === 'XOF' ? 0 : 2))));
    await db.transaction(async () => {
      if (isDefault) {
        await db.prepare(`UPDATE platform_currencies SET is_default = 0`).run();
      }
      await db
        .prepare(
          `INSERT INTO platform_currencies (
            code, name_en, name_fr, symbol, decimal_precision, locale, is_default, is_active, sort_order
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(code) DO UPDATE SET
            name_en = excluded.name_en,
            name_fr = excluded.name_fr,
            symbol = excluded.symbol,
            decimal_precision = excluded.decimal_precision,
            locale = excluded.locale,
            is_default = excluded.is_default,
            is_active = excluded.is_active,
            sort_order = excluded.sort_order`
        )
        .run(
          cleanCode,
          String(nameEn).trim(),
          String(nameFr || nameEn).trim(),
          String(symbol).trim(),
          precision,
          String(locale || 'en-US').trim(),
          isDefault ? 1 : 0,
          isActive === false ? 0 : 1,
          Number(sortOrder ?? 20)
        );
    });

    await logAudit({
      schoolId: null,
      actorUserId: req.user!.id,
      entityType: 'platform_currency',
      entityId: cleanCode,
      action: 'PLATFORM_CURRENCY_SAVED',
      details: { code: cleanCode, symbol, precision },
      ipAddress: req.ip,
    });

    const currencies = await getPlatformCurrencies(true);
    res.status(201).json({ code: cleanCode, currencies });
  }
);

currencyI18nAndReportCardConfigRouter.patch(
  '/platform/currencies/:code',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const cleanCode = String(req.params.code || '').trim().toUpperCase();
    const existing = await db
      .prepare(`SELECT * FROM platform_currencies WHERE code = ?`)
      .get<Record<string, unknown>>(cleanCode);
    if (!existing) {
      res.status(404).json({ error: `Currency "${cleanCode}" not found.` });
      return;
    }

    const { nameEn, nameFr, symbol, decimalPrecision, locale, isDefault, isActive, sortOrder } = req.body ?? {};
    await db.transaction(async () => {
      if (isDefault) {
        await db.prepare(`UPDATE platform_currencies SET is_default = 0`).run();
      }
      await db
        .prepare(
          `UPDATE platform_currencies SET
            name_en = COALESCE(?, name_en),
            name_fr = COALESCE(?, name_fr),
            symbol = COALESCE(?, symbol),
            decimal_precision = COALESCE(?, decimal_precision),
            locale = COALESCE(?, locale),
            is_default = COALESCE(?, is_default),
            is_active = COALESCE(?, is_active),
            sort_order = COALESCE(?, sort_order)
           WHERE code = ?`
        )
        .run(
          nameEn ?? null,
          nameFr ?? null,
          symbol ?? null,
          decimalPrecision !== undefined ? Math.max(0, Math.min(4, Number(decimalPrecision))) : null,
          locale ?? null,
          isDefault !== undefined ? (isDefault ? 1 : 0) : null,
          isActive !== undefined ? (isActive ? 1 : 0) : null,
          sortOrder !== undefined ? Number(sortOrder) : null,
          cleanCode
        );
    });

    const currencies = await getPlatformCurrencies(true);
    res.json({ ok: true, currencies });
  }
);

currencyI18nAndReportCardConfigRouter.patch(
  '/saas/schools/:id/currency-permissions',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const targetSchoolId = Number(req.params.id);
    const school = await db
      .prepare(`SELECT id, currency, allowed_currencies_json, multi_currency_enabled FROM schools WHERE id = ?`)
      .get<{ id: number; currency: string; allowed_currencies_json?: string; multi_currency_enabled?: number }>(
        targetSchoolId
      );
    if (!school) {
      res.status(404).json({ error: 'School not found.' });
      return;
    }

    const { allowedCurrencies, multiCurrencyEnabled, defaultCurrency } = req.body ?? {};
    let cleanAllowed: string[] = [];
    if (Array.isArray(allowedCurrencies)) {
      cleanAllowed = Array.from(
        new Set(allowedCurrencies.map((c) => String(c || '').trim().toUpperCase()).filter((c) => /^[A-Z]{3,6}$/.test(c)))
      );
    }
    const targetDefault = defaultCurrency
      ? String(defaultCurrency).trim().toUpperCase()
      : String(school.currency || 'XAF').trim().toUpperCase();
    if (cleanAllowed.length > 0 && !cleanAllowed.includes(targetDefault)) {
      cleanAllowed.unshift(targetDefault);
    }

    const meta = await getCurrencyCatalogEntry(targetDefault);
    await db
      .prepare(
        `UPDATE schools SET
          currency = ?,
          currency_symbol = ?,
          currency_precision = ?,
          currency_locale = ?,
          allowed_currencies_json = COALESCE(?, allowed_currencies_json),
          multi_currency_enabled = COALESCE(?, multi_currency_enabled)
         WHERE id = ?`
      )
      .run(
        meta.code,
        meta.symbol,
        meta.decimal_precision,
        meta.locale,
        cleanAllowed.length > 0 ? JSON.stringify(cleanAllowed) : null,
        multiCurrencyEnabled !== undefined ? (multiCurrencyEnabled ? 1 : 0) : null,
        targetSchoolId
      );

    await logAudit({
      schoolId: targetSchoolId,
      actorUserId: req.user!.id,
      entityType: 'school_currency_permissions',
      entityId: targetSchoolId,
      action: 'SAAS_TENANT_CURRENCY_PERMISSIONS_UPDATED',
      details: { defaultCurrency: meta.code, allowedCurrencies: cleanAllowed, multiCurrencyEnabled },
      ipAddress: req.ip,
    });

    const config = await getSchoolCurrencyConfig(targetSchoolId);
    res.json({ ok: true, config });
  }
);

currencyI18nAndReportCardConfigRouter.get('/school/currency-config', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  const config = await getSchoolCurrencyConfig(sid);
  const catalog = await getPlatformCurrencies(false);
  const rates = await db
    .prepare(
      `SELECT * FROM exchange_rates
       WHERE is_active = 1 AND (school_id = ? OR school_id IS NULL)
       ORDER BY effective_date DESC, id DESC`
    )
    .all(sid);
  res.json({ config, catalog, exchangeRates: rates });
});

currencyI18nAndReportCardConfigRouter.put(
  '/school/currency-config',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['settings:manage', 'finance:configure']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const current = await getSchoolCurrencyConfig(sid);
    const { currency, symbol, precision, locale } = req.body ?? {};
    const targetCode = String(currency || current.currency).trim().toUpperCase();

    const isSuperAdmin = req.user!.role === 'platform_super_admin';
    if (!isSuperAdmin && !current.allowedCurrencies.includes(targetCode)) {
      res.status(403).json({
        error: `Currency "${targetCode}" is not enabled for this school by the Platform Administrator. Allowed: ${current.allowedCurrencies.join(', ')}.`,
      });
      return;
    }

    const catalogEntry = await getCurrencyCatalogEntry(targetCode);
    const nextSymbol = String(symbol || catalogEntry.symbol).trim();
    const nextPrecision =
      precision !== undefined ? Math.max(0, Math.min(4, Number(precision))) : catalogEntry.decimal_precision;
    const nextLocale = String(locale || catalogEntry.locale).trim();

    // Note: intentionally updates only future school currency defaults.
    // Historical student_invoices, payment_submissions, official_receipts, school_expenses, and staff_payroll_records
    // preserve their immutable currency_snapshot / currency_label_snapshot!
    await db
      .prepare(
        `UPDATE schools SET
          currency = ?,
          currency_symbol = ?,
          currency_precision = ?,
          currency_locale = ?
         WHERE id = ?`
      )
      .run(catalogEntry.code, nextSymbol, nextPrecision, nextLocale, sid);

    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'school_currency',
      entityId: sid,
      action: 'SCHOOL_CURRENCY_UPDATED',
      details: { previousCurrency: current.currency, newCurrency: catalogEntry.code, symbol: nextSymbol },
      ipAddress: req.ip,
    });

    const updated = await getSchoolCurrencyConfig(sid);
    res.json({ ok: true, config: updated });
  }
);

// ============================================================================
// 2. VERIFIED EXCHANGE RATES (NEVER FABRICATED)
// ============================================================================

currencyI18nAndReportCardConfigRouter.get('/exchange-rates', authenticate, async (req, res) => {
  const sid = req.effectiveSchoolId ?? null;
  const rows = sid
    ? await db
        .prepare(
          `SELECT * FROM exchange_rates
           WHERE is_active = 1 AND (school_id = ? OR school_id IS NULL)
           ORDER BY CASE WHEN school_id IS NOT NULL THEN 0 ELSE 1 END ASC, effective_date DESC, id DESC`
        )
        .all(sid)
    : await db
        .prepare(`SELECT * FROM exchange_rates WHERE is_active = 1 ORDER BY effective_date DESC, id DESC`)
        .all();
  res.json({ exchangeRates: rows });
});

currencyI18nAndReportCardConfigRouter.post(
  '/exchange-rates',
  authenticate,
  requireAnyPermission(['settings:manage', 'finance:configure']),
  async (req, res) => {
    const { baseCurrency, quoteCurrency, rate, effectiveDate, source, scope } = req.body ?? {};
    const base = String(baseCurrency || '').trim().toUpperCase();
    const quote = String(quoteCurrency || '').trim().toUpperCase();
    const numericRate = Number(rate);

    if (!/^[A-Z]{3,6}$/.test(base) || !/^[A-Z]{3,6}$/.test(quote) || base === quote) {
      res.status(400).json({ error: 'Valid distinct baseCurrency and quoteCurrency ISO codes are required.' });
      return;
    }
    if (!Number.isFinite(numericRate) || numericRate <= 0) {
      res.status(400).json({ error: 'Exchange rate must be a positive number.' });
      return;
    }

    const isGlobal = scope === 'platform' && req.user!.role === 'platform_super_admin';
    const targetSchoolId = isGlobal ? null : req.effectiveSchoolId ?? null;
    if (!isGlobal && !targetSchoolId) {
      res.status(400).json({ error: 'School context is required for tenant exchange rates.' });
      return;
    }

    const cleanDate = String(effectiveDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const ins = await db
      .prepare(
        `INSERT INTO exchange_rates (
          school_id, base_currency, quote_currency, rate, effective_date, source, is_active, recorded_by
        ) VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
      )
      .run(targetSchoolId, base, quote, numericRate, cleanDate, String(source || 'VERIFIED_ADMIN_RATE').trim(), req.user!.id);

    await logAudit({
      schoolId: targetSchoolId,
      actorUserId: req.user!.id,
      entityType: 'exchange_rate',
      entityId: Number(ins.lastInsertRowid),
      action: 'EXCHANGE_RATE_RECORDED',
      details: { base, quote, rate: numericRate, effectiveDate: cleanDate },
      ipAddress: req.ip,
    });

    res.status(201).json({ id: Number(ins.lastInsertRowid), baseCurrency: base, quoteCurrency: quote, rate: numericRate });
  }
);

currencyI18nAndReportCardConfigRouter.get('/school/fx-convert', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  const amount = Number(req.query.amount ?? 0);
  const fromCurrency = String(req.query.from || '').trim().toUpperCase();
  const toCurrency = String(req.query.to || '').trim().toUpperCase();

  if (!Number.isFinite(amount) || !fromCurrency || !toCurrency) {
    res.status(400).json({ error: 'amount, from, and to currencies are required.' });
    return;
  }

  try {
    const result = await convertWithVerifiedRate({
      schoolId: sid,
      amount,
      fromCurrency,
      toCurrency,
    });
    res.json(result);
  } catch (err) {
    if (err instanceof VerifiedFxRateMissingError) {
      res.status(400).json({ error: err.message });
      return;
    }
    throw err;
  }
});

// ============================================================================
// 3. LANGUAGE GOVERNANCE & TRANSLATION OVERRIDES
// ============================================================================

currencyI18nAndReportCardConfigRouter.get('/translations', async (req, res) => {
  const schoolIdParam = req.query.schoolId ? Number(req.query.schoolId) : null;
  const effectiveSchoolId = schoolIdParam || req.effectiveSchoolId || null;
  const data = await getMergedTranslations(effectiveSchoolId);
  res.json(data);
});

currencyI18nAndReportCardConfigRouter.put(
  '/translations',
  authenticate,
  requireAnyPermission(['settings:manage', 'report_cards:configure']),
  async (req, res) => {
    const { scope, entries, locale, translationKey, valueText } = req.body ?? {};
    const isPlatformScope = scope === 'platform' && req.user!.role === 'platform_super_admin';
    const targetSchoolId = isPlatformScope ? null : req.effectiveSchoolId ?? null;

    if (!isPlatformScope && !targetSchoolId) {
      res.status(400).json({ error: 'School context is required.' });
      return;
    }

    const list: Array<{ locale: 'en' | 'fr'; translationKey: string; valueText: string }> = [];
    if (Array.isArray(entries)) {
      for (const item of entries) {
        if (!item?.translationKey) continue;
        list.push({
          locale: item.locale === 'fr' ? 'fr' : 'en',
          translationKey: String(item.translationKey).trim(),
          valueText: String(item.valueText ?? ''),
        });
      }
    } else if (translationKey) {
      list.push({
        locale: locale === 'fr' ? 'fr' : 'en',
        translationKey: String(translationKey).trim(),
        valueText: String(valueText ?? ''),
      });
    }

    if (list.length === 0) {
      res.status(400).json({ error: 'Provide at least one translation entry.' });
      return;
    }

    await db.transaction(async () => {
      for (const entry of list) {
        await upsertTranslationOverride({
          schoolId: targetSchoolId,
          locale: entry.locale,
          translationKey: entry.translationKey,
          valueText: entry.valueText,
          updatedBy: req.user!.id,
        });
      }
    });

    const merged = await getMergedTranslations(targetSchoolId);
    res.json({ ok: true, count: list.length, ...merged });
  }
);

currencyI18nAndReportCardConfigRouter.get('/school/language-config', authenticate, requireSchoolContext, async (req, res) => {
  const config = await getSchoolLanguageConfig(req.effectiveSchoolId!);
  res.json({ config });
});

currencyI18nAndReportCardConfigRouter.put(
  '/school/language-config',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['settings:manage', 'report_cards:configure']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { defaultLanguage, allowedLanguages, bilingualEnabled, reportLanguageMode, terminologyMode } = req.body ?? {};
    const defLang: 'en' | 'fr' = defaultLanguage === 'fr' ? 'fr' : 'en';
    const cleanedAllowed: Array<'en' | 'fr'> =
      Array.isArray(allowedLanguages) && allowedLanguages.length > 0
        ? (Array.from(new Set(allowedLanguages.map((l) => (String(l).toLowerCase() === 'fr' ? 'fr' : 'en')))) as Array<
            'en' | 'fr'
          >)
        : ['en', 'fr'];
    if (!cleanedAllowed.includes(defLang)) {
      cleanedAllowed.unshift(defLang);
    }

    const canBilingual = cleanedAllowed.includes('en') && cleanedAllowed.includes('fr');
    const nextBilingual = bilingualEnabled === undefined ? (canBilingual ? 1 : 0) : bilingualEnabled && canBilingual ? 1 : 0;

    let nextReportMode = String(reportLanguageMode || (nextBilingual ? 'bilingual' : defLang)).toLowerCase();
    if (!['en', 'fr', 'bilingual'].includes(nextReportMode)) {
      nextReportMode = nextBilingual ? 'bilingual' : defLang;
    }
    if (nextReportMode === 'bilingual' && !nextBilingual) {
      nextReportMode = defLang;
    }

    const nextTermMode = ['auto', 'anglophone', 'francophone', 'bilingual'].includes(String(terminologyMode || 'auto').toLowerCase())
      ? String(terminologyMode || 'auto').toLowerCase()
      : 'auto';

    await db
      .prepare(
        `UPDATE schools SET
          default_language = ?,
          allowed_languages_json = ?,
          available_languages_json = ?,
          bilingual_enabled = ?,
          report_language_mode = ?,
          terminology_mode = ?
         WHERE id = ?`
      )
      .run(
        defLang,
        JSON.stringify(cleanedAllowed),
        JSON.stringify(cleanedAllowed),
        nextBilingual,
        nextReportMode,
        nextTermMode,
        sid
      );

    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'school_language_config',
      entityId: sid,
      action: 'SCHOOL_LANGUAGE_CONFIG_UPDATED',
      details: { defLang, allowedLanguages: cleanedAllowed, bilingualEnabled: Boolean(nextBilingual), reportLanguageMode: nextReportMode, terminologyMode: nextTermMode },
      ipAddress: req.ip,
    });

    const config = await getSchoolLanguageConfig(sid);
    res.json({ ok: true, config });
  }
);

currencyI18nAndReportCardConfigRouter.patch(
  '/classes/:id/language',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['academics:manage', 'report_cards:configure']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const classId = Number(req.params.id);
    const existing = await db.prepare(`SELECT id FROM classes WHERE id = ? AND school_id = ?`).get(classId, sid);
    if (!existing) {
      res.status(404).json({ error: 'Class not found in this school.' });
      return;
    }

    const { languageMode, academicSection, terminologyMode } = req.body ?? {};
    const validLangMode = ['follow_school', 'en', 'fr', 'bilingual'].includes(String(languageMode || 'follow_school').toLowerCase())
      ? String(languageMode || 'follow_school').toLowerCase()
      : 'follow_school';
    const validTermMode = ['auto', 'anglophone', 'francophone', 'bilingual'].includes(String(terminologyMode || 'auto').toLowerCase())
      ? String(terminologyMode || 'auto').toLowerCase()
      : 'auto';
    const validSection = academicSection ? String(academicSection).toUpperCase() : null;

    await db
      .prepare(
        `UPDATE classes SET
          language_mode = ?,
          academic_section = COALESCE(?, academic_section),
          terminology_mode = ?
         WHERE id = ? AND school_id = ?`
      )
      .run(validLangMode, validSection, validTermMode, classId, sid);

    res.json({ ok: true, classId, languageMode: validLangMode, terminologyMode: validTermMode, academicSection: validSection });
  }
);

// ============================================================================
// 4. REPORT CARD CONFIGURATION: SCALES, COMPETENCIES, COMMENT BANK & TEMPLATE
// ============================================================================

currencyI18nAndReportCardConfigRouter.get(
  '/school/report-card-config',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    await seedSchoolReportCardDefaults(sid);
    const eduSystem = req.query.educationSystem ? String(req.query.educationSystem).toUpperCase() : 'ALL';
    const config = await loadSchoolGradingAndTemplateConfig(sid, eduSystem);
    const allScales = (await db
      .prepare(`SELECT * FROM grading_scales WHERE school_id = ? AND is_active = 1 ORDER BY is_default DESC, id ASC`)
      .all(sid)) as Array<Record<string, unknown>>;
    const allBands = (await db
      .prepare(`SELECT * FROM grading_scale_bands WHERE school_id = ? ORDER BY sort_order ASC, min_score DESC`)
      .all(sid)) as Array<Record<string, unknown>>;
    const assets = (await db
      .prepare(`SELECT id, asset_type, stored_filename, original_filename, mime_type, is_active, created_at FROM school_branding_assets WHERE school_id = ? ORDER BY created_at DESC`)
      .all(sid)) as Array<Record<string, unknown>>;

    const languageConfig = await getSchoolLanguageConfig(sid);
    const currencyConfig = await getSchoolCurrencyConfig(sid);

    res.json({
      ...config,
      allScales: allScales.map((s) => ({
        ...s,
        bands: allBands.filter((b) => Number(b.scale_id) === Number(s.id)),
      })),
      assets: assets.map((a) => ({
        ...a,
        url: `/api/public/branding-assets/${a.id}`,
      })),
      languageConfig,
      currencyConfig,
    });
  }
);

currencyI18nAndReportCardConfigRouter.post(
  '/school/report-card-config/grading-scales',
  authenticate,
  requireSchoolContext,
  requirePermission('report_cards:configure'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { nameEn, nameFr, educationSystem, maxScore, passingScore, isDefault, bands, requireBilingual } = req.body ?? {};
    if (!nameEn || !Array.isArray(bands) || bands.length === 0) {
      res.status(400).json({ error: 'Scale nameEn and non-empty bands array are required.' });
      return;
    }

    const langCfg = await getSchoolLanguageConfig(sid);
    const enforceBilingual = requireBilingual !== undefined ? Boolean(requireBilingual) : langCfg.bilingualEnabled;
    const scaleMax = Number(maxScore ?? 20);
    const normalizedBands: GradingBandInput[] = bands.map((b: Record<string, unknown>, idx: number) => ({
      minScore: Number(b.minScore ?? b.min_score ?? 0),
      maxScore: Number(b.maxScore ?? b.max_score ?? 0),
      minInclusive: b.minInclusive !== undefined ? Boolean(b.minInclusive) : b.min_inclusive !== undefined ? Boolean(b.min_inclusive) : true,
      maxInclusive: b.maxInclusive !== undefined ? Boolean(b.maxInclusive) : b.max_inclusive !== undefined ? Boolean(b.max_inclusive) : true,
      gradeLetter: String(b.gradeLetter ?? b.grade_letter ?? '').trim(),
      gpaPoints: Number(b.gpaPoints ?? b.gpa_points ?? 0),
      remarkEn: String(b.remarkEn ?? b.remark_en ?? '').trim(),
      remarkFr: String(b.remarkFr ?? b.remark_fr ?? '').trim(),
      descriptionEn: String(b.descriptionEn ?? b.description_en ?? '').trim(),
      descriptionFr: String(b.descriptionFr ?? b.description_fr ?? '').trim(),
      isPassing: b.isPassing !== undefined ? Boolean(b.isPassing) : b.is_passing !== undefined ? Boolean(b.is_passing) : Number(b.minScore ?? 0) >= Number(passingScore ?? 10),
      colorHex: String(b.colorHex ?? b.color_hex ?? '#0F766E').trim(),
      sortOrder: Number(b.sortOrder ?? b.sort_order ?? idx + 1),
    }));

    try {
      validateGradingBands(normalizedBands, scaleMax, enforceBilingual);
    } catch (err) {
      if (err instanceof ReportCardValidationError) {
        res.status(400).json({ error: err.message });
        return;
      }
      throw err;
    }

    const scaleId = await db.transaction(async () => {
      if (isDefault) {
        await db.prepare(`UPDATE grading_scales SET is_default = 0 WHERE school_id = ?`).run(sid);
      }
      const ins = await db
        .prepare(
          `INSERT INTO grading_scales (
            school_id, name_en, name_fr, education_system, max_score, passing_score, is_default, is_active, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
        )
        .run(
          sid,
          String(nameEn).trim(),
          String(nameFr || nameEn).trim(),
          String(educationSystem || 'ALL').toUpperCase(),
          scaleMax,
          Number(passingScore ?? 10),
          isDefault ? 1 : 0,
          req.user!.id
        );
      const newScaleId = Number(ins.lastInsertRowid);

      for (const b of normalizedBands) {
        await db
          .prepare(
            `INSERT INTO grading_scale_bands (
              school_id, scale_id, min_score, max_score, min_inclusive, max_inclusive,
              grade_letter, gpa_points, remark_en, remark_fr, description_en, description_fr,
              is_passing, color_hex, sort_order
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            sid,
            newScaleId,
            b.minScore,
            b.maxScore,
            b.minInclusive ? 1 : 0,
            b.maxInclusive ? 1 : 0,
            b.gradeLetter,
            b.gpaPoints,
            b.remarkEn,
            b.remarkFr || b.remarkEn,
            b.descriptionEn || '',
            b.descriptionFr || '',
            b.isPassing ? 1 : 0,
            b.colorHex || '#0F766E',
            b.sortOrder ?? 1
          );
      }
      return newScaleId;
    });

    res.status(201).json({ id: scaleId });
  }
);

currencyI18nAndReportCardConfigRouter.put(
  '/school/report-card-config/grading-scales/:id',
  authenticate,
  requireSchoolContext,
  requirePermission('report_cards:configure'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const scaleId = Number(req.params.id);
    const existing = await db
      .prepare(`SELECT * FROM grading_scales WHERE id = ? AND school_id = ?`)
      .get<Record<string, unknown>>(scaleId, sid);
    if (!existing) {
      res.status(404).json({ error: 'Grading scale not found.' });
      return;
    }

    const { nameEn, nameFr, educationSystem, maxScore, passingScore, isDefault, bands, requireBilingual } = req.body ?? {};
    const scaleMax = Number(maxScore ?? existing.max_score ?? 20);
    const langCfg = await getSchoolLanguageConfig(sid);
    const enforceBilingual = requireBilingual !== undefined ? Boolean(requireBilingual) : langCfg.bilingualEnabled;

    let normalizedBands: GradingBandInput[] | null = null;
    if (Array.isArray(bands)) {
      normalizedBands = bands.map((b: Record<string, unknown>, idx: number) => ({
        minScore: Number(b.minScore ?? b.min_score ?? 0),
        maxScore: Number(b.maxScore ?? b.max_score ?? 0),
        minInclusive: b.minInclusive !== undefined ? Boolean(b.minInclusive) : b.min_inclusive !== undefined ? Boolean(b.min_inclusive) : true,
        maxInclusive: b.maxInclusive !== undefined ? Boolean(b.maxInclusive) : b.max_inclusive !== undefined ? Boolean(b.max_inclusive) : true,
        gradeLetter: String(b.gradeLetter ?? b.grade_letter ?? '').trim(),
        gpaPoints: Number(b.gpaPoints ?? b.gpa_points ?? 0),
        remarkEn: String(b.remarkEn ?? b.remark_en ?? '').trim(),
        remarkFr: String(b.remarkFr ?? b.remark_fr ?? '').trim(),
        descriptionEn: String(b.descriptionEn ?? b.description_en ?? '').trim(),
        descriptionFr: String(b.descriptionFr ?? b.description_fr ?? '').trim(),
        isPassing: b.isPassing !== undefined ? Boolean(b.isPassing) : b.is_passing !== undefined ? Boolean(b.is_passing) : Number(b.minScore ?? 0) >= Number(passingScore ?? 10),
        colorHex: String(b.colorHex ?? b.color_hex ?? '#0F766E').trim(),
        sortOrder: Number(b.sortOrder ?? b.sort_order ?? idx + 1),
      }));

      try {
        validateGradingBands(normalizedBands, scaleMax, enforceBilingual);
      } catch (err) {
        if (err instanceof ReportCardValidationError) {
          res.status(400).json({ error: err.message });
          return;
        }
        throw err;
      }
    }

    await db.transaction(async () => {
      if (isDefault) {
        await db.prepare(`UPDATE grading_scales SET is_default = 0 WHERE school_id = ? AND id != ?`).run(sid, scaleId);
      }
      await db
        .prepare(
          `UPDATE grading_scales SET
            name_en = COALESCE(?, name_en),
            name_fr = COALESCE(?, name_fr),
            education_system = COALESCE(?, education_system),
            max_score = COALESCE(?, max_score),
            passing_score = COALESCE(?, passing_score),
            is_default = COALESCE(?, is_default),
            updated_at = datetime('now')
           WHERE id = ? AND school_id = ?`
        )
        .run(
          nameEn ?? null,
          nameFr ?? null,
          educationSystem ? String(educationSystem).toUpperCase() : null,
          maxScore !== undefined ? scaleMax : null,
          passingScore !== undefined ? Number(passingScore) : null,
          isDefault !== undefined ? (isDefault ? 1 : 0) : null,
          scaleId,
          sid
        );

      if (normalizedBands) {
        await db.prepare(`DELETE FROM grading_scale_bands WHERE scale_id = ? AND school_id = ?`).run(scaleId, sid);
        for (const b of normalizedBands) {
          await db
            .prepare(
              `INSERT INTO grading_scale_bands (
                school_id, scale_id, min_score, max_score, min_inclusive, max_inclusive,
                grade_letter, gpa_points, remark_en, remark_fr, description_en, description_fr,
                is_passing, color_hex, sort_order
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              sid,
              scaleId,
              b.minScore,
              b.maxScore,
              b.minInclusive ? 1 : 0,
              b.maxInclusive ? 1 : 0,
              b.gradeLetter,
              b.gpaPoints,
              b.remarkEn,
              b.remarkFr || b.remarkEn,
              b.descriptionEn || '',
              b.descriptionFr || '',
              b.isPassing ? 1 : 0,
              b.colorHex || '#0F766E',
              b.sortOrder ?? 1
            );
        }
      }
    });

    res.json({ ok: true, id: scaleId });
  }
);

currencyI18nAndReportCardConfigRouter.post(
  '/school/report-card-config/test-score',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const score = Number(req.body?.score ?? 0);
    const eduSystem = req.body?.educationSystem ? String(req.body.educationSystem).toUpperCase() : 'ALL';
    const cfg = await loadSchoolGradingAndTemplateConfig(sid, eduSystem);
    const result = evaluateScoreWithScale(score, cfg.gradingScale.bands, cfg.competencyRemarks);
    res.json({
      score,
      maxScore: cfg.gradingScale.maxScore,
      gradeLetter: result.band?.gradeLetter || '',
      remarkEn: result.band?.remarkEn || '',
      remarkFr: result.band?.remarkFr || '',
      competencyCode: result.competency?.code || '',
      competencyLabelEn: result.competency?.labelEn || '',
      competencyLabelFr: result.competency?.labelFr || '',
      isPassing: result.band ? Boolean(result.band.isPassing) : score >= cfg.gradingScale.passingScore,
      ...result,
    });
  }
);

currencyI18nAndReportCardConfigRouter.put(
  '/school/report-card-config/competencies',
  authenticate,
  requireSchoolContext,
  requirePermission('report_cards:configure'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const items = Array.isArray(req.body?.competencies) ? req.body.competencies : [];
    if (items.length === 0) {
      res.status(400).json({ error: 'competencies array is required.' });
      return;
    }

    await db.transaction(async () => {
      await db.prepare(`DELETE FROM competency_remarks WHERE school_id = ?`).run(sid);
      for (let i = 0; i < items.length; i++) {
        const c = items[i] as Record<string, unknown>;
        await db
          .prepare(
            `INSERT INTO competency_remarks (
              school_id, code, label_en, label_fr, description_en, description_fr, min_score, max_score, sort_order, is_active
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
          )
          .run(
            sid,
            String(c.code || `C${i + 1}`).trim().toUpperCase(),
            String(c.labelEn ?? c.label_en ?? '').trim(),
            String(c.labelFr ?? c.label_fr ?? c.labelEn ?? '').trim(),
            String(c.descriptionEn ?? c.description_en ?? '').trim(),
            String(c.descriptionFr ?? c.description_fr ?? '').trim(),
            Number(c.minScore ?? c.min_score ?? 0),
            Number(c.maxScore ?? c.max_score ?? 20),
            Number(c.sortOrder ?? c.sort_order ?? i + 1)
          );
      }
    });

    res.json({ ok: true });
  }
);

currencyI18nAndReportCardConfigRouter.put(
  '/school/report-card-config/performance-levels',
  authenticate,
  requireSchoolContext,
  requirePermission('report_cards:configure'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const items = Array.isArray(req.body?.performanceLevels) ? req.body.performanceLevels : [];
    if (items.length === 0) {
      res.status(400).json({ error: 'performanceLevels array is required.' });
      return;
    }

    await db.transaction(async () => {
      await db.prepare(`DELETE FROM performance_level_descriptions WHERE school_id = ?`).run(sid);
      for (let i = 0; i < items.length; i++) {
        const p = items[i] as Record<string, unknown>;
        await db
          .prepare(
            `INSERT INTO performance_level_descriptions (
              school_id, level_key, title_en, title_fr, summary_en, summary_fr, min_score, max_score, sort_order, is_active
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
          )
          .run(
            sid,
            String(p.levelKey ?? p.level_key ?? `L${i + 1}`).trim().toUpperCase(),
            String(p.titleEn ?? p.title_en ?? '').trim(),
            String(p.titleFr ?? p.title_fr ?? p.titleEn ?? '').trim(),
            String(p.summaryEn ?? p.summary_en ?? '').trim(),
            String(p.summaryFr ?? p.summary_fr ?? p.summaryEn ?? '').trim(),
            Number(p.minScore ?? p.min_score ?? 0),
            Number(p.maxScore ?? p.max_score ?? 20),
            Number(p.sortOrder ?? p.sort_order ?? i + 1)
          );
      }
    });

    res.json({ ok: true });
  }
);

currencyI18nAndReportCardConfigRouter.put(
  '/school/report-card-config/comment-categories/:id',
  authenticate,
  requireSchoolContext,
  requirePermission('report_cards:configure'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const catId = Number(req.params.id);
    const { titleEn, titleFr, descriptionEn, descriptionFr, headerColor, sortOrder } = req.body ?? {};

    const upd = await db
      .prepare(
        `UPDATE teacher_comment_categories SET
          title_en = COALESCE(?, title_en),
          title_fr = COALESCE(?, title_fr),
          description_en = COALESCE(?, description_en),
          description_fr = COALESCE(?, description_fr),
          header_color = COALESCE(?, header_color),
          sort_order = COALESCE(?, sort_order)
         WHERE id = ? AND school_id = ?`
      )
      .run(
        titleEn ?? null,
        titleFr ?? null,
        descriptionEn ?? null,
        descriptionFr ?? null,
        headerColor ?? null,
        sortOrder !== undefined ? Number(sortOrder) : null,
        catId,
        sid
      );

    if (upd.changes === 0) {
      res.status(404).json({ error: 'Comment category not found.' });
      return;
    }
    res.json({ ok: true });
  }
);

currencyI18nAndReportCardConfigRouter.post(
  '/school/report-card-config/comments',
  authenticate,
  requireSchoolContext,
  requirePermission('report_cards:configure'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { categoryId, code, commentEn, commentFr, tag, minScore, maxScore, isPositive, requireBilingual } = req.body ?? {};
    const langCfg = await getSchoolLanguageConfig(sid);
    const enforceBilingual = requireBilingual !== undefined ? Boolean(requireBilingual) : langCfg.bilingualEnabled;

    if (!categoryId || !String(commentEn || '').trim()) {
      res.status(400).json({ error: 'categoryId and commentEn are required.' });
      return;
    }
    if (enforceBilingual && !String(commentFr || '').trim()) {
      res.status(400).json({ error: 'Both English and French comment text are required when bilingual mode is active.' });
      return;
    }

    const cat = await db
      .prepare(`SELECT id FROM teacher_comment_categories WHERE id = ? AND school_id = ?`)
      .get(Number(categoryId), sid);
    if (!cat) {
      res.status(404).json({ error: 'Comment category not found in this school.' });
      return;
    }

    const cleanCode = String(code || `CMT_${Date.now().toString(36).toUpperCase()}`).trim().toUpperCase();
    const ins = await db
      .prepare(
        `INSERT INTO teacher_comment_bank (
          school_id, category_id, code, comment_en, comment_fr, tag, min_score, max_score, is_positive, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        sid,
        Number(categoryId),
        cleanCode,
        String(commentEn).trim(),
        String(commentFr || commentEn).trim(),
        String(tag || '').trim(),
        minScore !== undefined && minScore !== null && minScore !== '' ? Number(minScore) : null,
        maxScore !== undefined && maxScore !== null && maxScore !== '' ? Number(maxScore) : null,
        isPositive === false ? 0 : 1
      );

    res.status(201).json({ id: Number(ins.lastInsertRowid), code: cleanCode });
  }
);

currencyI18nAndReportCardConfigRouter.put(
  '/school/report-card-config/comments/:id',
  authenticate,
  requireSchoolContext,
  requirePermission('report_cards:configure'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const commentId = Number(req.params.id);
    const { commentEn, commentFr, tag, minScore, maxScore, isPositive, isActive, requireBilingual } = req.body ?? {};
    const langCfg = await getSchoolLanguageConfig(sid);
    const enforceBilingual = requireBilingual !== undefined ? Boolean(requireBilingual) : langCfg.bilingualEnabled;

    if (enforceBilingual && ((commentEn !== undefined && !String(commentEn).trim()) || (commentFr !== undefined && !String(commentFr).trim()))) {
      res.status(400).json({ error: 'Both English and French comment text are required in bilingual mode.' });
      return;
    }

    const upd = await db
      .prepare(
        `UPDATE teacher_comment_bank SET
          comment_en = COALESCE(?, comment_en),
          comment_fr = COALESCE(?, comment_fr),
          tag = COALESCE(?, tag),
          min_score = ?,
          max_score = ?,
          is_positive = COALESCE(?, is_positive),
          is_active = COALESCE(?, is_active)
         WHERE id = ? AND school_id = ?`
      )
      .run(
        commentEn ?? null,
        commentFr ?? null,
        tag ?? null,
        minScore !== undefined && minScore !== null && minScore !== '' ? Number(minScore) : null,
        maxScore !== undefined && maxScore !== null && maxScore !== '' ? Number(maxScore) : null,
        isPositive !== undefined ? (isPositive ? 1 : 0) : null,
        isActive !== undefined ? (isActive ? 1 : 0) : null,
        commentId,
        sid
      );

    if (upd.changes === 0) {
      res.status(404).json({ error: 'Comment entry not found.' });
      return;
    }
    res.json({ ok: true });
  }
);

currencyI18nAndReportCardConfigRouter.delete(
  '/school/report-card-config/comments/:id',
  authenticate,
  requireSchoolContext,
  requirePermission('report_cards:configure'),
  async (req, res) => {
    const del = await db
      .prepare(`DELETE FROM teacher_comment_bank WHERE id = ? AND school_id = ?`)
      .run(Number(req.params.id), req.effectiveSchoolId!);
    if (del.changes === 0) {
      res.status(404).json({ error: 'Comment entry not found.' });
      return;
    }
    res.json({ ok: true });
  }
);

currencyI18nAndReportCardConfigRouter.put(
  '/school/report-card-config/template',
  authenticate,
  requireSchoolContext,
  requirePermission('report_cards:configure'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    await seedSchoolReportCardDefaults(sid);
    const tpl = await db
      .prepare(`SELECT * FROM report_card_templates WHERE school_id = ? AND is_active = 1 ORDER BY is_default DESC, id DESC LIMIT 1`)
      .get<Record<string, unknown>>(sid);

    if (!tpl) {
      res.status(404).json({ error: 'Report card template not found.' });
      return;
    }

    const b = req.body ?? {};
    const nextBanner = String(b.bannerColor || tpl.banner_color || '#0F2942');
    const nextAccent = String(b.accentColor || tpl.accent_color || '#15803D');
    const normalizedCoverJson =
      b.coverLayout !== undefined
        ? JSON.stringify(normalizeCoverLayout(b.coverLayout, nextBanner, nextAccent))
        : null;
    const nextVer = Number(tpl.version_number ?? 1) + 1;

    await db
      .prepare(
        `UPDATE report_card_templates SET
          name = COALESCE(?, name),
          header_style = COALESCE(?, header_style),
          banner_color = COALESCE(?, banner_color),
          accent_color = COALESCE(?, accent_color),
          ministry_name_en = COALESCE(?, ministry_name_en),
          ministry_name_fr = COALESCE(?, ministry_name_fr),
          regional_delegation_en = COALESCE(?, regional_delegation_en),
          regional_delegation_fr = COALESCE(?, regional_delegation_fr),
          divisional_delegation_en = COALESCE(?, divisional_delegation_en),
          divisional_delegation_fr = COALESCE(?, divisional_delegation_fr),
          school_motto_en = COALESCE(?, school_motto_en),
          school_motto_fr = COALESCE(?, school_motto_fr),
          page_order_json = COALESCE(?, page_order_json),
          include_front_cover = COALESCE(?, include_front_cover),
          include_grading_reference = COALESCE(?, include_grading_reference),
          include_comment_bank = COALESCE(?, include_comment_bank),
          include_conduct_section = COALESCE(?, include_conduct_section),
          include_back_cover = COALESCE(?, include_back_cover),
          back_cover_headline_en = COALESCE(?, back_cover_headline_en),
          back_cover_headline_fr = COALESCE(?, back_cover_headline_fr),
          back_cover_body_en = COALESCE(?, back_cover_body_en),
          back_cover_body_fr = COALESCE(?, back_cover_body_fr),
          back_cover_programmes_json = COALESCE(?, back_cover_programmes_json),
          footer_note_en = COALESCE(?, footer_note_en),
          footer_note_fr = COALESCE(?, footer_note_fr),
          cover_layout_json = COALESCE(?, cover_layout_json),
          version_number = ?,
          updated_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      )
      .run(
        b.name ?? null,
        b.headerStyle ?? null,
        b.bannerColor ?? null,
        b.accentColor ?? null,
        b.ministryNameEn ?? null,
        b.ministryNameFr ?? null,
        b.regionalDelegationEn ?? null,
        b.regionalDelegationFr ?? null,
        b.divisionalDelegationEn ?? null,
        b.divisionalDelegationFr ?? null,
        b.schoolMottoEn ?? null,
        b.schoolMottoFr ?? null,
        Array.isArray(b.pageOrder) ? JSON.stringify(b.pageOrder) : null,
        b.includeFrontCover !== undefined ? (b.includeFrontCover ? 1 : 0) : null,
        b.includeGradingReference !== undefined ? (b.includeGradingReference ? 1 : 0) : null,
        b.includeCommentBank !== undefined ? (b.includeCommentBank ? 1 : 0) : null,
        b.includeConductSection !== undefined ? (b.includeConductSection ? 1 : 0) : null,
        b.includeBackCover !== undefined ? (b.includeBackCover ? 1 : 0) : null,
        b.backCoverHeadlineEn ?? null,
        b.backCoverHeadlineFr ?? null,
        b.backCoverBodyEn ?? null,
        b.backCoverBodyFr ?? null,
        Array.isArray(b.backCoverProgrammes) ? JSON.stringify(b.backCoverProgrammes) : null,
        b.footerNoteEn ?? null,
        b.footerNoteFr ?? null,
        normalizedCoverJson,
        nextVer,
        Number(tpl.id),
        sid
      );

    const updated = await loadSchoolGradingAndTemplateConfig(sid);
    await db
      .prepare(
        `INSERT INTO report_card_template_versions (
          school_id, template_id, version_number, label, template_snapshot_json, cover_layout_json, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        sid,
        updated.template.id,
        nextVer,
        String(b.versionLabel || `v${nextVer} — ${updated.template.name}`).slice(0, 120),
        JSON.stringify(updated.template),
        JSON.stringify(updated.template.coverLayout),
        req.user!.id
      );

    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'report_card_template',
      entityId: updated.template.id,
      action: 'TEMPLATE_UPDATED',
      details: { versionNumber: nextVer },
    });

    res.json({ ok: true, template: updated.template });
  }
);

currencyI18nAndReportCardConfigRouter.get(
  '/school/report-card-config/template/versions',
  authenticate,
  requireSchoolContext,
  requirePermission('report_cards:configure'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const versions = await db
      .prepare(
        `SELECT id, template_id, version_number, label, created_at
         FROM report_card_template_versions
         WHERE school_id = ?
         ORDER BY version_number DESC, id DESC
         LIMIT 40`
      )
      .all(sid);
    res.json({ versions });
  }
);

currencyI18nAndReportCardConfigRouter.post(
  '/school/report-card-config/template/duplicate',
  authenticate,
  requireSchoolContext,
  requirePermission('report_cards:configure'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    await seedSchoolReportCardDefaults(sid);
    const tpl = await db
      .prepare(`SELECT * FROM report_card_templates WHERE school_id = ? AND is_active = 1 ORDER BY is_default DESC, id DESC LIMIT 1`)
      .get<Record<string, unknown>>(sid);
    if (!tpl) {
      res.status(404).json({ error: 'Report card template not found.' });
      return;
    }

    const newName = String(req.body?.name || `${String(tpl.name || 'Template')} (Copy)`).trim();
    const code = `CUSTOM_${Date.now().toString(36).toUpperCase()}`;
    await db.prepare(`UPDATE report_card_templates SET is_default = 0 WHERE school_id = ?`).run(sid);
    const ins = await db
      .prepare(
        `INSERT INTO report_card_templates (
          school_id, name, template_code, header_style, banner_color, accent_color,
          ministry_name_en, ministry_name_fr, regional_delegation_en, regional_delegation_fr,
          divisional_delegation_en, divisional_delegation_fr, school_motto_en, school_motto_fr,
          page_order_json, include_front_cover, include_grading_reference, include_comment_bank,
          include_conduct_section, include_back_cover, back_cover_headline_en, back_cover_headline_fr,
          back_cover_body_en, back_cover_body_fr, back_cover_programmes_json, footer_note_en, footer_note_fr,
          cover_layout_json, version_number, source_template_id, is_default, is_active, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 1, 1, datetime('now'))`
      )
      .run(
        sid,
        newName,
        code,
        tpl.header_style,
        tpl.banner_color,
        tpl.accent_color,
        tpl.ministry_name_en,
        tpl.ministry_name_fr,
        tpl.regional_delegation_en,
        tpl.regional_delegation_fr,
        tpl.divisional_delegation_en,
        tpl.divisional_delegation_fr,
        tpl.school_motto_en,
        tpl.school_motto_fr,
        tpl.page_order_json,
        tpl.include_front_cover,
        tpl.include_grading_reference,
        tpl.include_comment_bank,
        tpl.include_conduct_section,
        tpl.include_back_cover,
        tpl.back_cover_headline_en,
        tpl.back_cover_headline_fr,
        tpl.back_cover_body_en,
        tpl.back_cover_body_fr,
        tpl.back_cover_programmes_json,
        tpl.footer_note_en,
        tpl.footer_note_fr,
        tpl.cover_layout_json,
        Number(tpl.id)
      );

    const updated = await loadSchoolGradingAndTemplateConfig(sid);
    await db
      .prepare(
        `INSERT INTO report_card_template_versions (
          school_id, template_id, version_number, label, template_snapshot_json, cover_layout_json, created_by
        ) VALUES (?, ?, 1, ?, ?, ?, ?)`
      )
      .run(
        sid,
        Number(ins.lastInsertRowid),
        `Duplicated: ${newName}`,
        JSON.stringify(updated.template),
        JSON.stringify(updated.template.coverLayout),
        req.user!.id
      );

    res.status(201).json({ ok: true, template: updated.template });
  }
);

currencyI18nAndReportCardConfigRouter.post(
  '/school/report-card-config/template/reset',
  authenticate,
  requireSchoolContext,
  requirePermission('report_cards:configure'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const tpl = await db
      .prepare(`SELECT * FROM report_card_templates WHERE school_id = ? AND is_active = 1 ORDER BY is_default DESC, id DESC LIMIT 1`)
      .get<Record<string, unknown>>(sid);
    if (!tpl) {
      res.status(404).json({ error: 'Report card template not found.' });
      return;
    }

    const defaultCover = normalizeCoverLayout(
      DEFAULT_COVER_LAYOUT,
      String(tpl.banner_color || '#0F2942'),
      String(tpl.accent_color || '#15803D')
    );
    const nextVer = Number(tpl.version_number ?? 1) + 1;
    await db
      .prepare(
        `UPDATE report_card_templates SET
          cover_layout_json = ?,
          version_number = ?,
          updated_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      )
      .run(JSON.stringify(defaultCover), nextVer, Number(tpl.id), sid);

    const updated = await loadSchoolGradingAndTemplateConfig(sid);
    await db
      .prepare(
        `INSERT INTO report_card_template_versions (
          school_id, template_id, version_number, label, template_snapshot_json, cover_layout_json, created_by
        ) VALUES (?, ?, ?, 'Reset to default cover layout', ?, ?, ?)`
      )
      .run(sid, updated.template.id, nextVer, JSON.stringify(updated.template), JSON.stringify(defaultCover), req.user!.id);

    res.json({ ok: true, template: updated.template });
  }
);

currencyI18nAndReportCardConfigRouter.post(
  '/school/report-card-config/template/versions/:vid/restore',
  authenticate,
  requireSchoolContext,
  requirePermission('report_cards:configure'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const vid = Number(req.params.vid);
    const verRow = await db
      .prepare(`SELECT * FROM report_card_template_versions WHERE id = ? AND school_id = ?`)
      .get<Record<string, unknown>>(vid, sid);
    if (!verRow) {
      res.status(404).json({ error: 'Template version snapshot not found.' });
      return;
    }

    const snap = JSON.parse(String(verRow.template_snapshot_json || '{}')) as Record<string, unknown>;
    const coverSnap = verRow.cover_layout_json ? JSON.parse(String(verRow.cover_layout_json)) : snap.coverLayout;
    const tpl = await db
      .prepare(`SELECT id, version_number FROM report_card_templates WHERE school_id = ? AND is_active = 1 ORDER BY is_default DESC, id DESC LIMIT 1`)
      .get<{ id: number; version_number: number }>(sid);
    if (!tpl) {
      res.status(404).json({ error: 'Active template not found.' });
      return;
    }

    const maxVerRow = await db
      .prepare(`SELECT COALESCE(MAX(version_number), 0) AS max_ver FROM report_card_template_versions WHERE template_id = ?`)
      .get<{ max_ver: number }>(tpl.id);
    const nextVer = Math.max(Number(tpl.version_number ?? 1), Number(maxVerRow?.max_ver ?? 0)) + 1;
    const normalizedCover = normalizeCoverLayout(
      coverSnap,
      String(snap.bannerColor || '#0F2942'),
      String(snap.accentColor || '#15803D')
    );

    await db
      .prepare(
        `UPDATE report_card_templates SET
          name = COALESCE(?, name),
          banner_color = COALESCE(?, banner_color),
          accent_color = COALESCE(?, accent_color),
          back_cover_headline_en = COALESCE(?, back_cover_headline_en),
          back_cover_headline_fr = COALESCE(?, back_cover_headline_fr),
          back_cover_body_en = COALESCE(?, back_cover_body_en),
          back_cover_body_fr = COALESCE(?, back_cover_body_fr),
          footer_note_en = COALESCE(?, footer_note_en),
          footer_note_fr = COALESCE(?, footer_note_fr),
          cover_layout_json = ?,
          version_number = ?,
          updated_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      )
      .run(
        snap.name ?? null,
        snap.bannerColor ?? null,
        snap.accentColor ?? null,
        snap.backCoverHeadlineEn ?? null,
        snap.backCoverHeadlineFr ?? null,
        snap.backCoverBodyEn ?? null,
        snap.backCoverBodyFr ?? null,
        snap.footerNoteEn ?? null,
        snap.footerNoteFr ?? null,
        JSON.stringify(normalizedCover),
        nextVer,
        tpl.id,
        sid
      );

    const updated = await loadSchoolGradingAndTemplateConfig(sid);
    await db
      .prepare(
        `INSERT INTO report_card_template_versions (
          school_id, template_id, version_number, label, template_snapshot_json, cover_layout_json, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        sid,
        tpl.id,
        nextVer,
        `Restored from v${verRow.version_number}`,
        JSON.stringify(updated.template),
        JSON.stringify(updated.template.coverLayout),
        req.user!.id
      );

    res.json({ ok: true, template: updated.template });
  }
);

currencyI18nAndReportCardConfigRouter.post(
  '/school/report-card-config/assets',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['settings:manage', 'report_cards:configure']),
  uploadAsset.single('asset'),
  async (req, res) => {
    const assetType = String(req.body?.assetType || '').trim().toUpperCase();
    if (!REPORT_CARD_ASSET_TYPES.has(assetType)) {
      res.status(400).json({ error: `assetType must be one of: ${Array.from(REPORT_CARD_ASSET_TYPES).join(', ')}` });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Image file ("asset") is required.' });
      return;
    }
    const check = validateBrandingAssetFile(req.file.buffer, req.file.originalname, req.file.mimetype);
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }

    const sid = req.effectiveSchoolId!;
    const storedName = `rc_asset_${sid}_${assetType.toLowerCase()}_${crypto.randomUUID()}${check.ext}`;
    const dataToWrite = check.sanitizedBuffer ?? req.file.buffer;
    const sha256 = crypto.createHash('sha256').update(dataToWrite).digest('hex');

    await uploadCloudObject({
      schoolId: sid,
      ownerUserId: req.user!.id,
      bucket: 'school-media',
      entityType: 'branding_asset',
      entityId: assetType,
      originalFilename: path.basename(req.file.originalname).slice(0, 180),
      buffer: dataToWrite,
      mimeType: check.detectedMime,
      ext: check.ext,
      isImageMedia: check.ext !== '.svg',
      accessLevel: 'PUBLIC',
      legacyMirrorDir: BRANDING_DIR,
      legacyStoredFilename: storedName,
    });

    const assetId = await db.transaction(async () => {
      await db
        .prepare(`UPDATE school_branding_assets SET is_active = 0 WHERE school_id = ? AND asset_type = ?`)
        .run(sid, assetType);
      const r = await db
        .prepare(
          `INSERT INTO school_branding_assets (
            school_id, asset_type, stored_filename, original_filename, mime_type, size_bytes, sha256, is_active, uploaded_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
        )
        .run(
          sid,
          assetType,
          storedName,
          path.basename(req.file!.originalname).slice(0, 180),
          check.detectedMime,
          dataToWrite.length,
          sha256,
          req.user!.id
        );
      return Number(r.lastInsertRowid);
    });

    res.status(201).json({
      id: assetId,
      assetType,
      url: `/api/public/branding-assets/${assetId}`,
    });
  }
);

// ============================================================================
// 5. CONDUCT EVALUATIONS, WORKFLOW TRANSITIONS & VERSIONED REPORT CARD PDFs
// ============================================================================

currencyI18nAndReportCardConfigRouter.get('/students/:id/conduct', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  const studentId = Number(req.params.id);
  const access = await assertCanAccessStudent(req, sid, studentId, false);
  if (!access.allowed || !access.student) {
    res.status(access.reason === 'Student not found.' ? 404 : 403).json({ error: access.reason || 'Access denied.' });
    return;
  }

  const term = String(req.query.term || 'Term 1').trim();
  const academicYearId = req.query.academicYearId
    ? Number(req.query.academicYearId)
    : Number(access.student.academic_year_id || 0);

  if (!academicYearId) {
    res.json({ conduct: null });
    return;
  }

  const row = await db
    .prepare(
      `SELECT * FROM student_conduct_evaluations
       WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND term = ?`
    )
    .get(sid, studentId, academicYearId, term);

  res.json({ conduct: row ?? null });
});

currencyI18nAndReportCardConfigRouter.put(
  '/students/:id/conduct',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['marks:enter', 'marks:review', 'report_cards:approve', 'report_cards:publish', 'discipline:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const studentId = Number(req.params.id);
    const access = await assertCanAccessStudent(req, sid, studentId, true);
    if (!access.allowed || !access.student) {
      res.status(access.reason === 'Student not found.' ? 404 : 403).json({ error: access.reason || 'Access denied.' });
      return;
    }

    const b = req.body ?? {};
    const term = String(b.term || 'Term 1').trim();
    const academicYearId = b.academicYearId ? Number(b.academicYearId) : Number(access.student.academic_year_id || 0);
    if (!academicYearId) {
      res.status(400).json({ error: 'Student is not linked to an academic year.' });
      return;
    }

    const unjustifiedAbsences = Math.max(0, Math.round(Number(b.unjustifiedAbsences ?? b.unjustifiedAbsencesHours ?? 0)));
    const justifiedAbsences = Math.max(0, Math.round(Number(b.justifiedAbsences ?? b.justifiedAbsencesHours ?? 0)));
    const lateArrivals = Math.max(0, Math.round(Number(b.lateArrivals ?? b.latenessCount ?? 0)));
    const suspensions = Math.max(0, Math.round(Number(b.suspensions ?? b.suspensionsDays ?? 0)));
    const detentionHours = Math.max(0, Number(b.detentionHours ?? 0));
    const conductRating = String(b.conductRating || 'GOOD').trim().toUpperCase();
    const conductCommentEn = String(b.conductCommentEn ?? b.workAppreciationEn ?? '').trim();
    const conductCommentFr = String(b.conductCommentFr ?? b.workAppreciationFr ?? '').trim();

    await db
      .prepare(
        `INSERT INTO student_conduct_evaluations (
          school_id, student_id, academic_year_id, class_id, term,
          unjustified_absences, justified_absences, late_arrivals,
          suspensions, detention_hours, conduct_rating,
          conduct_comment_en, conduct_comment_fr,
          class_teacher_comment, principal_comment, council_decision, recorded_by, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(school_id, student_id, academic_year_id, term) DO UPDATE SET
          class_id = excluded.class_id,
          unjustified_absences = excluded.unjustified_absences,
          justified_absences = excluded.justified_absences,
          late_arrivals = excluded.late_arrivals,
          suspensions = excluded.suspensions,
          detention_hours = excluded.detention_hours,
          conduct_rating = excluded.conduct_rating,
          conduct_comment_en = excluded.conduct_comment_en,
          conduct_comment_fr = excluded.conduct_comment_fr,
          class_teacher_comment = excluded.class_teacher_comment,
          principal_comment = excluded.principal_comment,
          council_decision = excluded.council_decision,
          recorded_by = excluded.recorded_by,
          updated_at = datetime('now')`
      )
      .run(
        sid,
        studentId,
        academicYearId,
        access.student.class_id ? Number(access.student.class_id) : null,
        term,
        unjustifiedAbsences,
        justifiedAbsences,
        lateArrivals,
        suspensions,
        detentionHours,
        conductRating,
        conductCommentEn,
        conductCommentFr,
        String(b.classTeacherComment || '').trim(),
        String(b.principalComment || '').trim(),
        String(b.councilDecision || '').trim(),
        req.user!.id
      );

    const saved = await db
      .prepare(
        `SELECT * FROM student_conduct_evaluations
         WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND term = ?`
      )
      .get(sid, studentId, academicYearId, term);

    res.json({ ok: true, conduct: saved });
  }
);

currencyI18nAndReportCardConfigRouter.post('/students/:id/report-card/workflow', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  const studentId = Number(req.params.id);
  const { action, term, academicYearId, returnReason, amendmentReason, classTeacherComment, principalComment, councilDecision } =
    req.body ?? {};
  const cleanAction = String(action || '').trim().toUpperCase();

  if (!['SUBMIT', 'VERIFY', 'APPROVE', 'PUBLISH', 'RETURN', 'AMEND'].includes(cleanAction)) {
    res.status(400).json({ error: 'action must be SUBMIT, VERIFY, APPROVE, PUBLISH, RETURN, or AMEND.' });
    return;
  }

  // Permission enforcement by workflow action
  const role = req.user!.role;
  const isExecutive = role === 'platform_super_admin' || role === 'school_owner' || role === 'principal';
  if (cleanAction === 'SUBMIT') {
    if (!isExecutive && !hasPermission(req.user!, 'marks:enter') && !hasPermission(req.user!, 'marks:review') && !hasPermission(req.user!, 'report_cards:approve')) {
      res.status(403).json({ error: 'Insufficient permission to submit report card.' });
      return;
    }
  } else if (['VERIFY', 'APPROVE', 'RETURN'].includes(cleanAction)) {
    if (!isExecutive && !hasPermission(req.user!, 'marks:review') && !hasPermission(req.user!, 'report_cards:approve')) {
      res.status(403).json({ error: 'Insufficient permission to verify, approve, or return report cards.' });
      return;
    }
  } else if (['PUBLISH', 'AMEND'].includes(cleanAction)) {
    if (!isExecutive && !hasPermission(req.user!, 'marks:review') && !hasPermission(req.user!, 'report_cards:publish')) {
      res.status(403).json({ error: 'Insufficient permission to publish or amend report cards.' });
      return;
    }
  }

  const access = await assertCanAccessStudent(req, sid, studentId, true);
  if (!access.allowed) {
    res.status(access.reason === 'Student not found.' ? 404 : 403).json({ error: access.reason || 'Access denied.' });
    return;
  }

  const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
  try {
    const result = await transitionReportCardWorkflow({
      schoolId: sid,
      studentId,
      academicYearId: academicYearId ? Number(academicYearId) : undefined,
      term: String(term || 'Term 1').trim(),
      action: cleanAction as 'SUBMIT' | 'VERIFY' | 'APPROVE' | 'PUBLISH' | 'RETURN' | 'AMEND',
      actorUser: { id: req.user!.id, role: req.user!.role },
      returnReason,
      amendmentReason,
      classTeacherComment,
      principalComment,
      councilDecision,
      baseUrl,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof ReportCardValidationError) {
      res.status(400).json({ error: err.message });
      return;
    }
    throw err;
  }
});

currencyI18nAndReportCardConfigRouter.patch(
  '/students/:id/report-card/draft',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const studentId = Number(req.params.id);
    const access = await assertCanAccessStudent(req, sid, studentId, true);
    if (!access.allowed || !access.student) {
      res.status(access.reason === 'Student not found.' ? 404 : 403).json({ error: access.reason || 'Access denied.' });
      return;
    }

    const role = req.user!.role;
    const isExecutive = ['platform_super_admin', 'school_owner', 'principal', 'vice_principal', 'exam_officer', 'academic_coordinator'].includes(role);
    const canEditDraft =
      isExecutive ||
      role === 'teacher' ||
      hasPermission(req.user!, 'marks:enter') ||
      hasPermission(req.user!, 'marks:review') ||
      hasPermission(req.user!, 'report_cards:approve') ||
      hasPermission(req.user!, 'report_cards:publish');

    if (!canEditDraft) {
      res.status(403).json({ error: 'Insufficient permission to edit report card draft.' });
      return;
    }

    const allowGradeOverrides =
      isExecutive ||
      hasPermission(req.user!, 'marks:review') ||
      hasPermission(req.user!, 'report_cards:approve') ||
      hasPermission(req.user!, 'report_cards:publish') ||
      hasPermission(req.user!, 'academics:manage');

    const b = req.body ?? {};
    const term = String(b.term || 'Term 1').trim();
    const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;

    try {
      const result = await saveReportCardDraftEdits({
        schoolId: sid,
        studentId,
        term,
        academicYearId: b.academicYearId ? Number(b.academicYearId) : undefined,
        actorUser: { id: req.user!.id, role: req.user!.role },
        conduct: b.conduct,
        gradeOverrides: Array.isArray(b.gradeOverrides) ? b.gradeOverrides : undefined,
        allowGradeOverrides,
        baseUrl,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      if (err instanceof ReportCardValidationError) {
        res.status(400).json({ error: err.message });
        return;
      }
      throw err;
    }
  }
);

currencyI18nAndReportCardConfigRouter.get('/students/:id/report-card/versions', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  const studentId = Number(req.params.id);
  const access = await assertCanAccessStudent(req, sid, studentId, false);
  if (!access.allowed) {
    res.status(access.reason === 'Student not found.' ? 404 : 403).json({ error: access.reason || 'Access denied.' });
    return;
  }

  const term = String(req.query.term || 'Term 1').trim();
  const isParentOrStudent = req.user!.role === 'parent' || req.user!.role === 'student';

  const record = await db
    .prepare(
      `SELECT id, workflow_status, version_number, amendment_reason, return_reason, verification_code, published_at
       FROM report_card_records
       WHERE school_id = ? AND student_id = ? AND term = ?
       ORDER BY id DESC LIMIT 1`
    )
    .get<Record<string, unknown>>(sid, studentId, term);

  if (!record) {
    res.json({ record: null, versions: [] });
    return;
  }

  const versions = await db
    .prepare(
      `SELECT id, version_number, workflow_status, amendment_reason, verification_code, snapshot_hash,
              weighted_average, total_coefficient, language_mode, currency_code, pdf_file_uuid, docx_file_uuid, created_at
       FROM report_card_versions
       WHERE record_id = ? ${isParentOrStudent ? "AND workflow_status = 'PUBLISHED'" : ''}
       ORDER BY version_number DESC`
    )
    .all(Number(record.id));

  res.json({ record, versions });
});

currencyI18nAndReportCardConfigRouter.get(
  '/students/:id/report-card/versions/:versionNumber/pdf',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const studentId = Number(req.params.id);
    const versionNumber = Number(req.params.versionNumber);
    const term = String(req.query.term || 'Term 1').trim();
    const isDownload = String(req.query.download || '') === '1';

    const access = await assertCanAccessStudent(req, sid, studentId, false);
    if (!access.allowed || !access.student) {
      res.status(access.reason === 'Student not found.' ? 404 : 403).json({ error: access.reason || 'Access denied.' });
      return;
    }

    const isParentOrStudent = req.user!.role === 'parent' || req.user!.role === 'student';
    const verRow = await db
      .prepare(
        `SELECT * FROM report_card_versions
         WHERE school_id = ? AND student_id = ? AND term = ? AND version_number = ?`
      )
      .get<Record<string, unknown>>(sid, studentId, term, versionNumber);

    if (!verRow) {
      res.status(404).json({ error: 'Report card version not found.' });
      return;
    }
    if (isParentOrStudent && verRow.workflow_status !== 'PUBLISHED') {
      res.status(403).json({ error: 'This report card version has not been published.' });
      return;
    }
    const hasExportPerm =
      ['platform_super_admin', 'school_owner', 'principal'].includes(req.user!.role) ||
      hasPermission(req.user!, 'report_cards:export');
    if (isDownload && !isParentOrStudent && !hasExportPerm) {
      res.status(403).json({
        error:
          'You do not have permission to export official report cards. Ask your Super Admin or School Administrator to grant report_cards:export.',
      });
      return;
    }
    if (isDownload && !['APPROVED', 'PUBLISHED'].includes(String(verRow.workflow_status || ''))) {
      res.status(403).json({ error: 'Official PDF download requires APPROVED or PUBLISHED workflow status.' });
      return;
    }

    const fname = `report-card-${String(access.student.student_reg_no || studentId)}-v${versionNumber}.pdf`;
    const disposition = isDownload ? 'attachment' : 'inline';

    if (verRow.pdf_file_uuid || verRow.pdf_stored_filename) {
      try {
        const storedKey = String(verRow.pdf_stored_filename || verRow.pdf_file_uuid);
        const { buffer } = await readLegacyOrCloudBuffer({
          storedFilename: storedKey,
          schoolId: sid,
          legacyDir: DOCUMENTS_DIR,
        });
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `${disposition}; filename="${fname}"`);
        res.setHeader('Content-Length', String(buffer.length));
        res.send(buffer);
        return;
      } catch {
        // Fallback: regenerate from frozen packet JSON if cloud buffer unavailable
      }
    }

    try {
      const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
      const packet = await buildStudentReportCardPacket({
        schoolId: sid,
        studentId,
        term,
        versionNumber,
        actorUser: { id: req.user!.id, role: req.user!.role },
        baseUrl,
      });
      const pdfBuf = await generateMultiPageReportCardPdf(packet);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `${disposition}; filename="${fname}"`);
      res.setHeader('Content-Length', String(pdfBuf.length));
      res.send(pdfBuf);
    } catch (err) {
      if (err instanceof ReportCardNotPublishedError) {
        res.status(403).json({ error: err.message });
        return;
      }
      throw err;
    }
  }
);

currencyI18nAndReportCardConfigRouter.get(
  '/students/:id/report-card/versions/:versionNumber/docx',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const studentId = Number(req.params.id);
    const versionNumber = Number(req.params.versionNumber);
    const term = String(req.query.term || 'Term 1').trim();

    const access = await assertCanAccessStudent(req, sid, studentId, false);
    if (!access.allowed || !access.student) {
      res.status(access.reason === 'Student not found.' ? 404 : 403).json({ error: access.reason || 'Access denied.' });
      return;
    }

    const isParentOrStudent = req.user!.role === 'parent' || req.user!.role === 'student';
    const verRow = await db
      .prepare(
        `SELECT * FROM report_card_versions
         WHERE school_id = ? AND student_id = ? AND term = ? AND version_number = ?`
      )
      .get<Record<string, unknown>>(sid, studentId, term, versionNumber);

    if (!verRow) {
      res.status(404).json({ error: 'Report card version not found.' });
      return;
    }
    if (isParentOrStudent && verRow.workflow_status !== 'PUBLISHED') {
      res.status(403).json({ error: 'This report card version has not been published.' });
      return;
    }
    const hasExportPerm =
      ['platform_super_admin', 'school_owner', 'principal'].includes(req.user!.role) ||
      hasPermission(req.user!, 'report_cards:export');
    if (!isParentOrStudent && !hasExportPerm) {
      res.status(403).json({
        error:
          'You do not have permission to export official report cards. Ask your Super Admin or School Administrator to grant report_cards:export.',
      });
      return;
    }
    if (!['APPROVED', 'PUBLISHED'].includes(String(verRow.workflow_status || ''))) {
      res.status(403).json({ error: 'Official Word (.docx) export requires APPROVED or PUBLISHED workflow status.' });
      return;
    }

    const fname = `report-card-${String(access.student.student_reg_no || studentId)}-v${versionNumber}.docx`;
    const docxMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

    if (verRow.docx_file_uuid || verRow.docx_stored_filename) {
      try {
        const storedKey = String(verRow.docx_stored_filename || verRow.docx_file_uuid);
        const { buffer } = await readLegacyOrCloudBuffer({
          storedFilename: storedKey,
          schoolId: sid,
          legacyDir: DOCUMENTS_DIR,
        });
        res.setHeader('Content-Type', docxMime);
        res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
        res.setHeader('Content-Length', String(buffer.length));
        res.send(buffer);
        return;
      } catch {
        // Fallback: regenerate from frozen packet
      }
    }

    try {
      const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
      const packet = await buildStudentReportCardPacket({
        schoolId: sid,
        studentId,
        term,
        versionNumber,
        actorUser: { id: req.user!.id, role: req.user!.role },
        baseUrl,
      });
      const docxBuf = await generateMultiPageReportCardDocx(packet);
      res.setHeader('Content-Type', docxMime);
      res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
      res.setHeader('Content-Length', String(docxBuf.length));
      res.send(docxBuf);
    } catch (err) {
      if (err instanceof ReportCardNotPublishedError) {
        res.status(403).json({ error: err.message });
        return;
      }
      throw err;
    }
  }
);

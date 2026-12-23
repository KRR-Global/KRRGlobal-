import { db } from '../db.ts';

export interface PlatformCurrencyRow {
  id: number;
  code: string;
  name_en: string;
  name_fr: string;
  symbol: string;
  decimal_precision: number;
  locale: string;
  is_default: number;
  is_active: number;
  sort_order: number;
}

export interface SchoolCurrencyConfig {
  schoolId: number;
  currency: string;
  symbol: string;
  precision: number;
  locale: string;
  allowedCurrencies: string[];
  multiCurrencyEnabled: boolean;
}

export class VerifiedFxRateMissingError extends Error {
  statusCode = 400;
  constructor(fromCurrency: string, toCurrency: string) {
    super(`No verified exchange rate configured for ${fromCurrency} -> ${toCurrency}.`);
    this.name = 'VerifiedFxRateMissingError';
  }
}

const DEFAULT_CURRENCIES: Array<Omit<PlatformCurrencyRow, 'id'>> = [
  { code: 'XAF', name_en: 'Central African CFA Franc', name_fr: 'Franc CFA (BEAC)', symbol: 'FCFA', decimal_precision: 0, locale: 'fr-CM', is_default: 1, is_active: 1, sort_order: 1 },
  { code: 'USD', name_en: 'US Dollar', name_fr: 'Dollar américain', symbol: '$', decimal_precision: 2, locale: 'en-US', is_default: 0, is_active: 1, sort_order: 2 },
  { code: 'EUR', name_en: 'Euro', name_fr: 'Euro', symbol: '€', decimal_precision: 2, locale: 'fr-FR', is_default: 0, is_active: 1, sort_order: 3 },
  { code: 'GBP', name_en: 'British Pound', name_fr: 'Livre sterling', symbol: '£', decimal_precision: 2, locale: 'en-GB', is_default: 0, is_active: 1, sort_order: 4 },
  { code: 'CAD', name_en: 'Canadian Dollar', name_fr: 'Dollar canadien', symbol: 'CA$', decimal_precision: 2, locale: 'en-CA', is_default: 0, is_active: 1, sort_order: 5 },
  { code: 'NGN', name_en: 'Nigerian Naira', name_fr: 'Naira nigérian', symbol: '₦', decimal_precision: 2, locale: 'en-NG', is_default: 0, is_active: 1, sort_order: 6 },
  { code: 'GHS', name_en: 'Ghanaian Cedi', name_fr: 'Cedi ghanéen', symbol: 'GH₵', decimal_precision: 2, locale: 'en-GH', is_default: 0, is_active: 1, sort_order: 7 },
  { code: 'XOF', name_en: 'West African CFA Franc', name_fr: 'Franc CFA (BCEAO)', symbol: 'CFA', decimal_precision: 0, locale: 'fr-FR', is_default: 0, is_active: 1, sort_order: 8 },
];

export function getFallbackCurrencyMeta(codeRaw: string): Omit<PlatformCurrencyRow, 'id'> {
  const code = String(codeRaw || 'XAF').trim().toUpperCase();
  return (
    DEFAULT_CURRENCIES.find((c) => c.code === code) ?? {
      code,
      name_en: code,
      name_fr: code,
      symbol: code,
      decimal_precision: code === 'XAF' || code === 'XOF' ? 0 : 2,
      locale: code === 'XAF' || code === 'XOF' ? 'fr-CM' : 'en-US',
      is_default: 0,
      is_active: 1,
      sort_order: 99,
    }
  );
}

export async function seedPlatformCurrencies(): Promise<void> {
  if (DEFAULT_CURRENCIES.length === 0) return;
  const placeholders = DEFAULT_CURRENCIES.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
  const params: unknown[] = [];
  for (const c of DEFAULT_CURRENCIES) {
    params.push(
      c.code,
      c.name_en,
      c.name_fr,
      c.symbol,
      c.decimal_precision,
      c.locale,
      c.is_default,
      c.is_active,
      c.sort_order
    );
  }
  await db
    .prepare(
      `INSERT INTO platform_currencies
        (code, name_en, name_fr, symbol, decimal_precision, locale, is_default, is_active, sort_order)
       VALUES ${placeholders}
       ON CONFLICT(code) DO NOTHING`
    )
    .run(...params);
}

export async function getPlatformCurrencies(includeInactive = false): Promise<PlatformCurrencyRow[]> {
  const where = includeInactive ? '' : 'WHERE is_active = 1';
  return (await db
    .prepare(
      `SELECT id, code, name_en, name_fr, symbol, decimal_precision, locale, is_default, is_active, sort_order
       FROM platform_currencies ${where}
       ORDER BY sort_order ASC, code ASC`
    )
    .all()) as PlatformCurrencyRow[];
}

export async function getCurrencyCatalogEntry(codeRaw: string): Promise<Omit<PlatformCurrencyRow, 'id'>> {
  const code = String(codeRaw || 'XAF').trim().toUpperCase();
  const row = (await db
    .prepare(
      `SELECT code, name_en, name_fr, symbol, decimal_precision, locale, is_default, is_active, sort_order
       FROM platform_currencies WHERE code = ?`
    )
    .get(code)) as Omit<PlatformCurrencyRow, 'id'> | undefined;
  return row ?? getFallbackCurrencyMeta(code);
}

export function roundMoneyToPrecision(amount: number, precision: number): number {
  const factor = Math.pow(10, Math.max(0, Math.min(4, Number(precision) || 0)));
  return Math.round((Number(amount) || 0) * factor) / factor;
}

export function formatMoneyServer(
  amount: number,
  cfg: { currency?: string; symbol?: string; precision?: number; locale?: string }
): string {
  const code = String(cfg.currency || 'XAF').toUpperCase();
  const fallback = getFallbackCurrencyMeta(code);
  const precision = Number.isFinite(cfg.precision) ? Number(cfg.precision) : fallback.decimal_precision;
  const symbol = cfg.symbol || fallback.symbol;
  const locale = cfg.locale || fallback.locale;
  const value = roundMoneyToPrecision(Number(amount) || 0, precision);
  let formattedNumber = '';
  try {
    formattedNumber = new Intl.NumberFormat(locale, {
      minimumFractionDigits: precision,
      maximumFractionDigits: precision,
    })
      .format(value)
      .replace(/[\u202f\u00a0]/g, ' ');
  } catch {
    formattedNumber = value.toFixed(precision);
  }
  if (code === 'XAF' || code === 'XOF' || symbol === 'FCFA' || symbol === 'CFA') {
    return `${formattedNumber} ${symbol}`;
  }
  return `${symbol}${formattedNumber}`;
}

export async function getSchoolCurrencyConfig(schoolId: number): Promise<SchoolCurrencyConfig> {
  const row = (await db
    .prepare(
      `SELECT id, country, currency, currency_symbol, currency_precision, currency_locale, allowed_currencies_json, multi_currency_enabled
       FROM schools WHERE id = ?`
    )
    .get(schoolId)) as
    | {
        id: number;
        country: string;
        currency: string;
        currency_symbol?: string;
        currency_precision?: number;
        currency_locale?: string;
        allowed_currencies_json?: string;
        multi_currency_enabled?: number;
      }
    | undefined;

  const code = String(row?.currency || (row?.country === 'CM' ? 'XAF' : 'XAF')).trim().toUpperCase();
  const meta = await getCurrencyCatalogEntry(code);

  let allowedCurrencies: string[] = [code];
  try {
    const parsed = JSON.parse(row?.allowed_currencies_json || '[]');
    if (Array.isArray(parsed) && parsed.length > 0) {
      allowedCurrencies = Array.from(new Set(parsed.map((x) => String(x || '').trim().toUpperCase()).filter(Boolean)));
    }
  } catch {
    allowedCurrencies = [code];
  }
  if (!allowedCurrencies.includes(code)) {
    allowedCurrencies.unshift(code);
  }

  return {
    schoolId,
    currency: code,
    symbol: row?.currency_symbol?.trim() || meta.symbol,
    precision: Number.isFinite(row?.currency_precision) ? Number(row?.currency_precision) : meta.decimal_precision,
    locale: row?.currency_locale?.trim() || meta.locale,
    allowedCurrencies,
    multiCurrencyEnabled: Number(row?.multi_currency_enabled ?? 0) === 1,
  };
}

export async function convertWithVerifiedRate(params: {
  schoolId?: number | null;
  amount: number;
  fromCurrency: string;
  toCurrency: string;
}): Promise<{
  fromCurrency: string;
  toCurrency: string;
  rate: number;
  convertedAmount: number;
  effectiveDate: string;
  source: string;
}> {
  const from = String(params.fromCurrency || '').trim().toUpperCase();
  const to = String(params.toCurrency || '').trim().toUpperCase();
  const targetMeta = await getCurrencyCatalogEntry(to);

  if (from === to) {
    return {
      fromCurrency: from,
      toCurrency: to,
      rate: 1,
      convertedAmount: roundMoneyToPrecision(params.amount, targetMeta.decimal_precision),
      effectiveDate: new Date().toISOString().slice(0, 10),
      source: 'IDENTITY',
    };
  }

  const schoolId = params.schoolId ?? null;
  const direct = (await db
    .prepare(
      `SELECT rate, effective_date, source, school_id
       FROM exchange_rates
       WHERE is_active = 1
         AND base_currency = ?
         AND quote_currency = ?
         AND (school_id = ? OR school_id IS NULL)
       ORDER BY CASE WHEN school_id IS NOT NULL THEN 0 ELSE 1 END ASC, effective_date DESC, id DESC
       LIMIT 1`
    )
    .get(from, to, schoolId)) as { rate: number; effective_date: string; source: string } | undefined;

  if (direct && Number(direct.rate) > 0) {
    const rate = Number(direct.rate);
    return {
      fromCurrency: from,
      toCurrency: to,
      rate,
      convertedAmount: roundMoneyToPrecision(params.amount * rate, targetMeta.decimal_precision),
      effectiveDate: direct.effective_date,
      source: direct.source || 'PLATFORM_VERIFIED',
    };
  }

  const inverse = (await db
    .prepare(
      `SELECT rate, effective_date, source, school_id
       FROM exchange_rates
       WHERE is_active = 1
         AND base_currency = ?
         AND quote_currency = ?
         AND (school_id = ? OR school_id IS NULL)
       ORDER BY CASE WHEN school_id IS NOT NULL THEN 0 ELSE 1 END ASC, effective_date DESC, id DESC
       LIMIT 1`
    )
    .get(to, from, schoolId)) as { rate: number; effective_date: string; source: string } | undefined;

  if (inverse && Number(inverse.rate) > 0) {
    const rate = Number((1 / Number(inverse.rate)).toFixed(8));
    return {
      fromCurrency: from,
      toCurrency: to,
      rate,
      convertedAmount: roundMoneyToPrecision(params.amount * rate, targetMeta.decimal_precision),
      effectiveDate: inverse.effective_date,
      source: `${inverse.source || 'PLATFORM_VERIFIED'} (INVERSE)`,
    };
  }

  throw new VerifiedFxRateMissingError(from, to);
}

export async function buildCurrencySnapshotFields(
  schoolId: number,
  amount?: number,
  targetCurrency?: string | null
): Promise<{
  currency: string;
  currencySnapshot: string;
  currencyLabelSnapshot: string;
  precision: number;
  locale: string;
  exchangeRateApplied: number | null;
  convertedAmount: number | null;
  targetCurrency: string;
  conversionSource: string;
}> {
  const cfg = await getSchoolCurrencyConfig(schoolId);
  let exchangeRateApplied: number | null = null;
  let convertedAmount: number | null = null;
  let targetCurr = '';
  let conversionSource = '';

  const normalizedTarget = String(targetCurrency || '').trim().toUpperCase();
  if (normalizedTarget && normalizedTarget !== cfg.currency && Number.isFinite(amount)) {
    const fx = await convertWithVerifiedRate({
      schoolId,
      amount: Number(amount),
      fromCurrency: cfg.currency,
      toCurrency: normalizedTarget,
    });
    exchangeRateApplied = fx.rate;
    convertedAmount = fx.convertedAmount;
    targetCurr = normalizedTarget;
    conversionSource = fx.source;
  }

  return {
    currency: cfg.currency,
    currencySnapshot: cfg.currency,
    currencyLabelSnapshot: cfg.symbol,
    precision: cfg.precision,
    locale: cfg.locale,
    exchangeRateApplied,
    convertedAmount,
    targetCurrency: targetCurr,
    conversionSource,
  };
}

export async function getSchoolLanguageConfig(schoolId: number): Promise<{
  defaultLanguage: 'en' | 'fr';
  allowedLanguages: Array<'en' | 'fr'>;
  bilingualEnabled: boolean;
  reportLanguageMode: 'en' | 'fr' | 'bilingual';
  terminologyMode: 'auto' | 'anglophone' | 'francophone' | 'bilingual';
}> {
  const row = (await db
    .prepare(
      `SELECT default_language, allowed_languages_json, available_languages_json, bilingual_enabled, report_language_mode, terminology_mode
       FROM schools WHERE id = ?`
    )
    .get(schoolId)) as
    | {
        default_language?: string;
        allowed_languages_json?: string;
        available_languages_json?: string;
        bilingual_enabled?: number;
        report_language_mode?: string;
        terminology_mode?: string;
      }
    | undefined;

  let allowed: Array<'en' | 'fr'> = ['en', 'fr'];
  try {
    const raw = JSON.parse(row?.allowed_languages_json || row?.available_languages_json || '["en","fr"]');
    if (Array.isArray(raw) && raw.length > 0) {
      const cleaned = raw
        .map((v) => (String(v).toLowerCase() === 'fr' ? 'fr' : 'en'))
        .filter((v, i, arr) => arr.indexOf(v) === i) as Array<'en' | 'fr'>;
      if (cleaned.length > 0) allowed = cleaned;
    }
  } catch {
    allowed = ['en', 'fr'];
  }

  const defLang = String(row?.default_language || 'en').toLowerCase() === 'fr' ? 'fr' : 'en';
  const bilingualEnabled = Number(row?.bilingual_enabled ?? 1) === 1 && allowed.includes('en') && allowed.includes('fr');
  const rawMode = String(row?.report_language_mode || (bilingualEnabled ? 'bilingual' : defLang)).toLowerCase();
  const reportLanguageMode: 'en' | 'fr' | 'bilingual' =
    rawMode === 'en' || rawMode === 'fr' ? rawMode : bilingualEnabled ? 'bilingual' : defLang;

  const rawTerm = String(row?.terminology_mode || 'auto').toLowerCase();
  const terminologyMode: 'auto' | 'anglophone' | 'francophone' | 'bilingual' =
    rawTerm === 'anglophone' || rawTerm === 'francophone' || rawTerm === 'bilingual' ? rawTerm : 'auto';

  return {
    defaultLanguage: defLang,
    allowedLanguages: allowed,
    bilingualEnabled,
    reportLanguageMode,
    terminologyMode,
  };
}

export async function resolveStudentReportLanguage(params: {
  schoolId: number;
  classId?: number | null;
  studentId?: number | null;
  requestedMode?: string | null;
}): Promise<{
  languageMode: 'en' | 'fr' | 'bilingual';
  terminologyMode: 'anglophone' | 'francophone' | 'bilingual';
  allowedLanguages: Array<'en' | 'fr'>;
}> {
  const schoolCfg = await getSchoolLanguageConfig(params.schoolId);

  let classRow:
    | {
        language_mode?: string;
        academic_section?: string;
        terminology_mode?: string;
        education_system?: string;
      }
    | undefined;
  if (params.classId) {
    classRow = (await db
      .prepare(`SELECT language_mode, academic_section, terminology_mode, education_system FROM classes WHERE id = ? AND school_id = ?`)
      .get(params.classId, params.schoolId)) as typeof classRow;
  }

  let studentRow: { preferred_report_language?: string; education_system?: string } | undefined;
  if (params.studentId) {
    studentRow = (await db
      .prepare(`SELECT preferred_report_language, education_system FROM students WHERE id = ? AND school_id = ?`)
      .get(params.studentId, params.schoolId)) as typeof studentRow;
  }

  let languageMode: 'en' | 'fr' | 'bilingual' = schoolCfg.reportLanguageMode;
  const classLang = String(classRow?.language_mode || 'follow_school').toLowerCase();
  if (classLang === 'en' || classLang === 'fr' || classLang === 'bilingual') {
    languageMode = classLang;
  }

  const studentPref = String(studentRow?.preferred_report_language || 'follow_class').toLowerCase();
  if (studentPref === 'en' || studentPref === 'fr' || studentPref === 'bilingual') {
    languageMode = studentPref;
  }

  const reqMode = String(params.requestedMode || '').trim().toLowerCase();
  if (reqMode === 'en' || reqMode === 'fr' || reqMode === 'bilingual') {
    languageMode = reqMode;
  }

  if (languageMode === 'bilingual' && !schoolCfg.bilingualEnabled) {
    languageMode = schoolCfg.defaultLanguage;
  } else if (languageMode !== 'bilingual' && !schoolCfg.allowedLanguages.includes(languageMode)) {
    languageMode = schoolCfg.defaultLanguage;
  }

  let terminologyMode: 'anglophone' | 'francophone' | 'bilingual' = 'bilingual';
  const classTerm = String(classRow?.terminology_mode || 'auto').toLowerCase();
  const sys = String(studentRow?.education_system || classRow?.academic_section || classRow?.education_system || '').toUpperCase();
  if (classTerm === 'anglophone' || classTerm === 'francophone' || classTerm === 'bilingual') {
    terminologyMode = classTerm;
  } else if (schoolCfg.terminologyMode !== 'auto') {
    terminologyMode = schoolCfg.terminologyMode;
  } else if (languageMode === 'bilingual') {
    terminologyMode = 'bilingual';
  } else if (sys === 'FRANCOPHONE' || languageMode === 'fr') {
    terminologyMode = 'francophone';
  } else if (sys === 'ANGLOPHONE' || languageMode === 'en') {
    terminologyMode = 'anglophone';
  }

  return {
    languageMode,
    terminologyMode,
    allowedLanguages: schoolCfg.allowedLanguages,
  };
}

export async function getMergedTranslations(schoolId?: number | null): Promise<{
  en: Record<string, string>;
  fr: Record<string, string>;
  items: Array<{ id: number; scope_key: string; school_id: number | null; locale: string; translation_key: string; value_text: string; updated_at: string }>;
}> {
  const scopeKeys = schoolId ? ['platform', `school:${schoolId}`] : ['platform'];
  const rows = (await db
    .prepare(
      `SELECT id, scope_key, school_id, locale, translation_key, value_text, updated_at
       FROM translation_overrides
       WHERE scope_key IN (${scopeKeys.map(() => '?').join(', ')})
       ORDER BY CASE WHEN scope_key = 'platform' THEN 0 ELSE 1 END ASC, translation_key ASC`
    )
    .all(...scopeKeys)) as Array<{
    id: number;
    scope_key: string;
    school_id: number | null;
    locale: string;
    translation_key: string;
    value_text: string;
    updated_at: string;
  }>;

  const en: Record<string, string> = {};
  const fr: Record<string, string> = {};
  for (const r of rows) {
    if (r.locale === 'fr') fr[r.translation_key] = r.value_text;
    else en[r.translation_key] = r.value_text;
  }
  return { en, fr, items: rows };
}

export async function upsertTranslationOverride(params: {
  schoolId: number | null;
  locale: 'en' | 'fr';
  translationKey: string;
  valueText: string;
  updatedBy: number | null;
}): Promise<void> {
  const scopeKey = params.schoolId ? `school:${params.schoolId}` : 'platform';
  await db
    .prepare(
      `INSERT INTO translation_overrides (scope_key, school_id, locale, translation_key, value_text, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(scope_key, locale, translation_key) DO UPDATE SET
         value_text = excluded.value_text,
         updated_by = excluded.updated_by,
         updated_at = datetime('now')`
    )
    .run(scopeKey, params.schoolId, params.locale, params.translationKey.trim(), params.valueText, params.updatedBy);
}

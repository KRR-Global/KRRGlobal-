import { FormEvent, useEffect, useState } from 'react';
import { ArrowRightLeft, Coins, Globe2, Save } from 'lucide-react';
import { apiJson } from '../../api';
import { formatMoney, setActiveCurrencyMeta, setDynamicTranslationOverrides, type Lang } from '../../i18n';
import type { AcademicClass, ExchangeRate, PlatformCurrency, SchoolCurrencyConfig, SchoolLanguageConfig } from '../../types';

interface CurrencyAndLanguagePanelProps {
  lang: Lang;
  classes: AcademicClass[];
  userRole: string;
  onNotify: (type: 'success' | 'error', msg: string) => void;
  onCurrencyChanged?: (cfg: SchoolCurrencyConfig) => void;
}

export function CurrencyAndLanguagePanel({
  lang,
  classes,
  userRole,
  onNotify,
  onCurrencyChanged,
}: CurrencyAndLanguagePanelProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [currencyCfg, setCurrencyCfg] = useState<SchoolCurrencyConfig | null>(null);
  const [catalog, setCatalog] = useState<PlatformCurrency[]>([]);
  const [rates, setRates] = useState<ExchangeRate[]>([]);
  const [selectedCurrency, setSelectedCurrency] = useState('XAF');

  const [newRate, setNewRate] = useState({
    baseCurrency: 'USD',
    quoteCurrency: 'XAF',
    rate: '',
    effectiveDate: new Date().toISOString().slice(0, 10),
    source: 'CENTRAL_BANK_RATE',
  });
  const [fxTest, setFxTest] = useState({ amount: '100', from: 'USD', to: 'XAF' });
  const [fxResult, setFxResult] = useState<{ convertedAmount: number; rate: number; effectiveDate: string; source: string } | null>(null);

  const [langCfg, setLangCfg] = useState<SchoolLanguageConfig>({
    defaultLanguage: 'en',
    allowedLanguages: ['en', 'fr'],
    bilingualEnabled: true,
    reportLanguageMode: 'bilingual',
    terminologyMode: 'auto',
  });

  const [classModes, setClassModes] = useState<Record<number, { languageMode: string; terminologyMode: string; academicSection: string }>>({});

  const [overridesEn, setOverridesEn] = useState<Record<string, string>>({});
  const [overridesFr, setOverridesFr] = useState<Record<string, string>>({});
  const [overrideEntry, setOverrideEntry] = useState({
    locale: 'en' as 'en' | 'fr',
    translationKey: '',
    valueText: '',
  });

  async function loadAll() {
    setLoading(true);
    try {
      const [curRes, langRes, trRes] = await Promise.all([
        apiJson<{ config: SchoolCurrencyConfig; catalog: PlatformCurrency[]; exchangeRates: ExchangeRate[] }>(
          '/api/school/currency-config'
        ),
        apiJson<{ config: SchoolLanguageConfig }>('/api/school/language-config'),
        apiJson<{ en: Record<string, string>; fr: Record<string, string> }>('/api/translations'),
      ]);

      setCurrencyCfg(curRes.config);
      setCatalog(curRes.catalog || []);
      setRates(curRes.exchangeRates || []);
      setSelectedCurrency(curRes.config.currency);
      setLangCfg(langRes.config);
      setOverridesEn(trRes.en || {});
      setOverridesFr(trRes.fr || {});
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function handleSaveSchoolCurrency(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiJson<{ ok: boolean; config: SchoolCurrencyConfig }>('/api/school/currency-config', {
        method: 'PUT',
        body: JSON.stringify({ currency: selectedCurrency }),
      });
      setCurrencyCfg(res.config);
      setActiveCurrencyMeta({
        currency: res.config.currency,
        symbol: res.config.symbol,
        precision: res.config.precision,
        locale: res.config.locale,
      });
      onCurrencyChanged?.(res.config);
      onNotify(
        'success',
        `Active school currency updated to ${res.config.currency} (${res.config.symbol}). Historical invoices and receipts retain their original snapshot.`
      );
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleAddRate(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiJson('/api/exchange-rates', {
        method: 'POST',
        body: JSON.stringify({
          baseCurrency: newRate.baseCurrency,
          quoteCurrency: newRate.quoteCurrency,
          rate: Number(newRate.rate),
          effectiveDate: newRate.effectiveDate,
          source: newRate.source,
        }),
      });
      onNotify('success', `Recorded verified rate ${newRate.baseCurrency} → ${newRate.quoteCurrency}.`);
      setNewRate((prev) => ({ ...prev, rate: '' }));
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleTestFx() {
    try {
      const res = await apiJson<{ convertedAmount: number; rate: number; effectiveDate: string; source: string }>(
        `/api/school/fx-convert?amount=${encodeURIComponent(fxTest.amount)}&from=${encodeURIComponent(fxTest.from)}&to=${encodeURIComponent(fxTest.to)}`
      );
      setFxResult(res);
    } catch (err) {
      setFxResult(null);
      onNotify('error', (err as Error).message);
    }
  }

  async function handleSaveLanguageConfig(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiJson<{ config: SchoolLanguageConfig }>('/api/school/language-config', {
        method: 'PUT',
        body: JSON.stringify(langCfg),
      });
      setLangCfg(res.config);
      onNotify('success', 'School language & bilingual report card rules saved.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveClassLanguage(classId: number) {
    const row = classModes[classId] || { languageMode: 'follow_school', terminologyMode: 'auto', academicSection: '' };
    try {
      await apiJson(`/api/classes/${classId}/language`, {
        method: 'PATCH',
        body: JSON.stringify(row),
      });
      onNotify('success', 'Saved class language & terminology override.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleSaveOverride(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiJson<{ en: Record<string, string>; fr: Record<string, string> }>('/api/translations', {
        method: 'PUT',
        body: JSON.stringify(overrideEntry),
      });
      setOverridesEn(res.en || {});
      setOverridesFr(res.fr || {});
      setDynamicTranslationOverrides({ en: res.en, fr: res.fr });
      setOverrideEntry({ locale: overrideEntry.locale, translationKey: '', valueText: '' });
      onNotify('success', 'Saved persistent translation override.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-500">
        Loading currency & language governance...
      </div>
    );
  }

  const availableForSchool =
    userRole === 'platform_super_admin'
      ? catalog
      : catalog.filter((c) => currencyCfg?.allowedCurrencies.includes(c.code));

  return (
    <div className="space-y-6 text-xs">
      <div>
        <h2 className="font-display text-2xl font-bold">
          {lang === 'fr' ? 'Devises, Taux Vérifiés & Gouvernance Bilingue' : 'Currency, Verified FX & Bilingual Language Governance'}
        </h2>
        <p className="text-slate-500 mt-0.5">
          Manage your active school currency (XAF/FCFA default for Cameroon), verified FX pairs, bilingual policy, and translation overrides.
        </p>
      </div>

      {/* SECTION 1: SCHOOL CURRENCY & SNAPSHOT IMMUTABILITY */}
      <form
        onSubmit={handleSaveSchoolCurrency}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Coins className="w-4 h-4 text-[#0F2942] dark:text-amber-400" />
            <h3 className="font-display text-base font-bold">Active School Currency Configuration</h3>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F2942] text-white font-semibold disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" /> Apply Currency
          </button>
        </div>

        <div className="grid sm:grid-cols-4 gap-3 items-center">
          <div>
            <label className="block font-semibold mb-1">Active Currency</label>
            <select
              value={selectedCurrency}
              onChange={(e) => setSelectedCurrency(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            >
              {(availableForSchool.length > 0 ? availableForSchool : catalog).map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.symbol} ({c.name_en})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-500">Current Preview</label>
            <p className="font-mono font-bold text-base tabular-nums mt-1">
              {currencyCfg ? formatMoney(150000, currencyCfg.currency, lang, { symbol: currencyCfg.symbol, precision: currencyCfg.precision, locale: currencyCfg.locale }) : '150 000 FCFA'}
            </p>
          </div>
          <div className="sm:col-span-2 text-slate-500">
            <p>
              Permitted by Platform Admin: <strong className="font-mono">{currencyCfg?.allowedCurrencies.join(', ') || 'XAF'}</strong>
              {' · '}Multi-Currency: <strong>{currencyCfg?.multiCurrencyEnabled ? 'Enabled' : 'Single Currency'}</strong>
            </p>
            <p className="text-[11px] mt-0.5">
              Changing currency affects future invoices/expenses only; previously issued invoices, receipts, and payroll records keep their historical currency snapshot.
            </p>
          </div>
        </div>
      </form>

      {/* SECTION 2: VERIFIED EXCHANGE RATES & FX CONVERTER */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <h3 className="font-display text-base font-bold flex items-center gap-2">
          <ArrowRightLeft className="w-4 h-4" /> Verified Exchange Rates (Never Fabricated)
        </h3>
        <form onSubmit={handleAddRate} className="grid sm:grid-cols-6 gap-2 items-center">
          <input
            required
            placeholder="Base (e.g. USD)"
            value={newRate.baseCurrency}
            onChange={(e) => setNewRate({ ...newRate, baseCurrency: e.target.value.toUpperCase() })}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
          />
          <input
            required
            placeholder="Quote (e.g. XAF)"
            value={newRate.quoteCurrency}
            onChange={(e) => setNewRate({ ...newRate, quoteCurrency: e.target.value.toUpperCase() })}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
          />
          <input
            required
            type="number"
            step="0.0001"
            placeholder="Rate (e.g. 600)"
            value={newRate.rate}
            onChange={(e) => setNewRate({ ...newRate, rate: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
          />
          <input
            type="date"
            value={newRate.effectiveDate}
            onChange={(e) => setNewRate({ ...newRate, effectiveDate: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
          />
          <input
            placeholder="Source"
            value={newRate.source}
            onChange={(e) => setNewRate({ ...newRate, source: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={saving}
            className="px-3 py-2 rounded-lg bg-[#0F2942] text-white font-semibold disabled:opacity-50"
          >
            Record Rate
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <span className="font-semibold">Verified Conversion Check:</span>
          <input
            type="number"
            value={fxTest.amount}
            onChange={(e) => setFxTest({ ...fxTest, amount: e.target.value })}
            className="w-24 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
          />
          <input
            value={fxTest.from}
            onChange={(e) => setFxTest({ ...fxTest, from: e.target.value.toUpperCase() })}
            className="w-16 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
          />
          <span>→</span>
          <input
            value={fxTest.to}
            onChange={(e) => setFxTest({ ...fxTest, to: e.target.value.toUpperCase() })}
            className="w-16 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
          />
          <button
            type="button"
            onClick={handleTestFx}
            className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 font-semibold"
          >
            Convert
          </button>
          {fxResult && (
            <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              = {fxResult.convertedAmount} {fxTest.to} (rate {fxResult.rate} on {fxResult.effectiveDate} · {fxResult.source})
            </span>
          )}
        </div>

        {rates.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-1.5 pr-3">Pair</th>
                  <th className="py-1.5 pr-3">Rate</th>
                  <th className="py-1.5 pr-3">Effective Date</th>
                  <th className="py-1.5">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rates.map((r) => (
                  <tr key={r.id}>
                    <td className="py-1.5 pr-3 font-mono font-semibold">
                      {r.base_currency} → {r.quote_currency}
                    </td>
                    <td className="py-1.5 pr-3 font-mono tabular-nums">{r.rate}</td>
                    <td className="py-1.5 pr-3 font-mono">{r.effective_date}</td>
                    <td className="py-1.5 text-slate-500">{r.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* SECTION 3: SCHOOL LANGUAGE & BILINGUAL GOVERNANCE */}
      <form
        onSubmit={handleSaveLanguageConfig}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Globe2 className="w-4 h-4 text-[#0F2942] dark:text-amber-400" />
            <h3 className="font-display text-base font-bold">School Language & Bilingual Report Card Policy</h3>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F2942] text-white font-semibold disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" /> Save Language Policy
          </button>
        </div>

        <div className="grid sm:grid-cols-4 gap-3">
          <div>
            <label className="block font-semibold mb-1">Default Language</label>
            <select
              value={langCfg.defaultLanguage}
              onChange={(e) => setLangCfg({ ...langCfg, defaultLanguage: e.target.value as 'en' | 'fr' })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="en">English (en)</option>
              <option value="fr">Français (fr)</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Report Card Output Mode</label>
            <select
              value={langCfg.reportLanguageMode}
              onChange={(e) =>
                setLangCfg({ ...langCfg, reportLanguageMode: e.target.value as 'en' | 'fr' | 'bilingual' })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="bilingual">Bilingual (EN / FR)</option>
              <option value="en">English Only (EN)</option>
              <option value="fr">Français Uniquement (FR)</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">System Terminology</label>
            <select
              value={langCfg.terminologyMode}
              onChange={(e) =>
                setLangCfg({
                  ...langCfg,
                  terminologyMode: e.target.value as 'auto' | 'anglophone' | 'francophone' | 'bilingual',
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="auto">Auto (Match Class / System)</option>
              <option value="anglophone">Anglophone System</option>
              <option value="francophone">Système Francophone</option>
              <option value="bilingual">Bilingual</option>
            </select>
          </div>
          <div className="flex flex-col justify-center gap-2 pt-4">
            <label className="inline-flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={langCfg.bilingualEnabled}
                onChange={(e) =>
                  setLangCfg({
                    ...langCfg,
                    bilingualEnabled: e.target.checked,
                    allowedLanguages: e.target.checked ? ['en', 'fr'] : [langCfg.defaultLanguage],
                  })
                }
              />
              Bilingual Mode Enabled (EN + FR)
            </label>
          </div>
        </div>
      </form>

      {/* CLASS LANGUAGE OVERRIDES */}
      {classes.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <h3 className="font-display text-sm font-bold">Per-Class Report Language & Academic Section Overrides</h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {classes.map((cls) => {
              const cur = classModes[cls.id] || {
                languageMode: 'follow_school',
                terminologyMode: 'auto',
                academicSection: cls.education_system || '',
              };
              return (
                <div key={cls.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold min-w-[160px]">{cls.name}</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={cur.languageMode}
                      onChange={(e) =>
                        setClassModes((prev) => ({ ...prev, [cls.id]: { ...cur, languageMode: e.target.value } }))
                      }
                      className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="follow_school">Follow School</option>
                      <option value="bilingual">Bilingual</option>
                      <option value="en">English (en)</option>
                      <option value="fr">Français (fr)</option>
                    </select>
                    <select
                      value={cur.terminologyMode}
                      onChange={(e) =>
                        setClassModes((prev) => ({ ...prev, [cls.id]: { ...cur, terminologyMode: e.target.value } }))
                      }
                      className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="auto">Auto</option>
                      <option value="anglophone">Anglophone</option>
                      <option value="francophone">Francophone</option>
                      <option value="bilingual">Bilingual</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleSaveClassLanguage(cls.id)}
                      className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Apply
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TRANSLATION OVERRIDES */}
      <form
        onSubmit={handleSaveOverride}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
      >
        <h3 className="font-display text-sm font-bold">Persistent UI & Document Label Translation Overrides</h3>
        <div className="grid sm:grid-cols-4 gap-2">
          <select
            value={overrideEntry.locale}
            onChange={(e) => setOverrideEntry({ ...overrideEntry, locale: e.target.value as 'en' | 'fr' })}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="en">English (en)</option>
            <option value="fr">Français (fr)</option>
          </select>
          <input
            required
            placeholder="Translation Key (e.g. heroTitle or brand)"
            value={overrideEntry.translationKey}
            onChange={(e) => setOverrideEntry({ ...overrideEntry, translationKey: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
          />
          <input
            required
            placeholder="Custom Label Text"
            value={overrideEntry.valueText}
            onChange={(e) => setOverrideEntry({ ...overrideEntry, valueText: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-[#0F2942] text-white font-semibold disabled:opacity-50"
          >
            Save Override
          </button>
        </div>

        {(Object.keys(overridesEn).length > 0 || Object.keys(overridesFr).length > 0) && (
          <div className="grid sm:grid-cols-2 gap-3 pt-2 text-[11px]">
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3">
              <p className="font-bold mb-1">EN Overrides ({Object.keys(overridesEn).length})</p>
              {Object.entries(overridesEn).map(([k, v]) => (
                <div key={k} className="truncate">
                  <span className="font-mono text-slate-500">{k}:</span> {v}
                </div>
              ))}
            </div>
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3">
              <p className="font-bold mb-1">FR Overrides ({Object.keys(overridesFr).length})</p>
              {Object.entries(overridesFr).map(([k, v]) => (
                <div key={k} className="truncate">
                  <span className="font-mono text-slate-500">{k}:</span> {v}
                </div>
              ))}
            </div>
          </div>
        )}
      </form>
    </div>
  );
}

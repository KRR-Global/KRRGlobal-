import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export type DocumentLanguageMode = 'en' | 'fr' | 'bilingual';

export function biLabel(mode: DocumentLanguageMode, en: string, fr: string): string {
  const cleanEn = (en || '').trim();
  const cleanFr = (fr || '').trim();
  if (mode === 'en') return cleanEn || cleanFr;
  if (mode === 'fr') return cleanFr || cleanEn;
  if (!cleanFr || cleanFr === cleanEn) return cleanEn;
  return `${cleanEn} / ${cleanFr}`;
}

export function resolveEffectiveTerminology(
  terminologyMode: 'anglophone' | 'francophone' | 'bilingual' | string,
  educationSystem: string
): 'anglophone' | 'francophone' | 'bilingual' {
  if (terminologyMode === 'anglophone' || terminologyMode === 'francophone' || terminologyMode === 'bilingual') {
    return terminologyMode;
  }
  const sys = (educationSystem || '').toUpperCase();
  if (sys.includes('FRANCO')) return 'francophone';
  if (sys.includes('ANGLO')) return 'anglophone';
  return 'bilingual';
}

export function getTermHeaderLabel(
  mode: DocumentLanguageMode,
  terminologyMode: 'anglophone' | 'francophone' | 'bilingual' | string,
  educationSystem: string
): { reportTitle: string; termLabel: string; averageLabel: string; rankLabel: string; coefLabel: string } {
  const termType = resolveEffectiveTerminology(terminologyMode, educationSystem);

  if (mode === 'en') {
    return {
      reportTitle: termType === 'francophone' ? 'ACADEMIC TRANSCRIPT & REPORT CARD' : 'OFFICIAL TERM REPORT CARD',
      termLabel: termType === 'francophone' ? 'Term / Sequence' : 'Term',
      averageLabel: 'Weighted Average',
      rankLabel: 'Class Position',
      coefLabel: 'Coef',
    };
  }
  if (mode === 'fr') {
    return {
      reportTitle: 'BULLETIN SCOLAIRE OFFICIEL',
      termLabel: termType === 'anglophone' ? 'Trimestre' : 'Trimestre / Séquence',
      averageLabel: 'Moyenne Pondérée',
      rankLabel: 'Rang',
      coefLabel: 'Coef',
    };
  }
  return {
    reportTitle: 'OFFICIAL REPORT CARD / BULLETIN SCOLAIRE OFFICIEL',
    termLabel: 'Term / Trimestre',
    averageLabel: 'Weighted Avg / Moyenne',
    rankLabel: 'Rank / Rang',
    coefLabel: 'Coef',
  };
}

export function useQrDataUrl(payload: string): string | null {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!payload) {
      setDataUrl(null);
      return;
    }
    QRCode.toDataURL(payload, { width: 120, margin: 1 })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [payload]);

  return dataUrl;
}

export function isPlaceholderSupportPhone(value?: string | null): boolean {
  const v = String(value || '').trim();
  if (!v) return true;
  return /600\s*000\s*000/.test(v);
}

export function isPlaceholderMomoNumber(value?: string | null): boolean {
  const v = String(value || '').trim();
  if (!v) return true;
  return /670\s*000\s*100/.test(v) || /690\s*000\s*200/.test(v) || /670\s*000\s*000/.test(v) || /690\s*000\s*000/.test(v);
}

export function isValidAdSensePublisherId(value?: string | null): boolean {
  return /^(?:ca-)?pub-\d{10,20}$/i.test(String(value || '').trim());
}

export function isDefaultSupportEmail(value?: string | null): boolean {
  const v = String(value || '').trim().toLowerCase();
  return !v || v === 'support@krrglobal.com';
}

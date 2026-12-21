/**
 * Pure numeric SemVer comparator for client/server/DB version gating.
 * Strips optional leading 'v'/'V' and compares dot-separated numeric segments.
 * Returns -1 if a < b, 1 if a > b, and 0 if equal.
 */
export function compareSemVer(a: string, b: string): -1 | 0 | 1 {
  const parse = (raw: string): number[] =>
    (raw.trim().replace(/^v/i, '').split('-')[0] ?? '').split('.').map((part) => {
      const n = Number.parseInt(part, 10);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    });

  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length);

  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va < vb) return -1;
    if (va > vb) return 1;
  }

  return 0;
}

/** "1 min", "45 sec", "1 min 30 sec" for a buff duration. */
export function describeDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  if (total <= 0) return 'instant';
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m && s) return `${m} min ${s} sec`;
  return m ? `${m} min` : `${s} sec`;
}

/** "Lasts 30 days" / "Until 12 Jan 2027" for a definition; empty when permanent. */
export function describeLifetime(def: { grantDays: number; fixedExpiry?: string | null }): string {
  const fixed = def.fixedExpiry ? Date.parse(def.fixedExpiry) : NaN;
  if (Number.isFinite(fixed)) {
    return `Until ${new Date(fixed).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  }
  if (def.grantDays > 0) return `Lasts ${def.grantDays} day${def.grantDays === 1 ? '' : 's'}`;
  return '';
}

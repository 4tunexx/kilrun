/** "1 min", "45 sec", "1 min 30 sec" for a buff duration. */
export function describeDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  if (total <= 0) return 'instant';
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m && s) return `${m} min ${s} sec`;
  return m ? `${m} min` : `${s} sec`;
}

/** Laikotarpio filtras sąskaitoms (pagal įkėlimo datą): ši savaitė, šis / praėjęs mėnuo, šie / praėję metai. */
export const PERIODS = [
  { v: '', label: 'Visos' },
  { v: 'sav', label: 'Ši savaitė' },
  { v: 'men', label: 'Šis mėnuo' },
  { v: 'pmen', label: 'Praėjęs mėnuo' },
  { v: 'met', label: 'Šie metai' },
  { v: 'pmet', label: 'Praėję metai' },
] as const;

const iso = (d: Date) => d.toISOString().slice(0, 10);

export function periodRange(lp: string | null | undefined, now = new Date()): { from: string; to: string } | null {
  const y = now.getUTCFullYear(), m = now.getUTCMonth();
  const day = (yy: number, mm: number, dd = 1) => iso(new Date(Date.UTC(yy, mm, dd)));
  switch (lp) {
    case 'sav': {
      const mon = new Date(Date.UTC(y, m, now.getUTCDate() - ((now.getUTCDay() + 6) % 7)));
      return { from: iso(mon), to: iso(new Date(mon.getTime() + 7 * 86400000)) };
    }
    case 'men': return { from: day(y, m), to: day(y, m + 1) };
    case 'pmen': return { from: day(y, m - 1), to: day(y, m) };
    case 'met': return { from: day(y, 0), to: day(y + 1, 0) };
    case 'pmet': return { from: day(y - 1, 0), to: day(y, 0) };
    default: return null;
  }
}

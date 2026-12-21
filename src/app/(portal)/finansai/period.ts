/** Laikotarpio filtras sąskaitoms: savaitė (YYYY-Www), mėnuo (YYYY-MM) arba metai (YYYY). Pagal įkėlimo datą. */
export type PeriodParams = { lp?: string | null; sav?: string | null; men?: string | null; met?: string | null };

const iso = (d: Date) => d.toISOString().slice(0, 10);

export function periodRange(p: PeriodParams): { from: string; to: string; label: string } | null {
  if (p.lp === 'savaite' && p.sav && /^\d{4}-W\d{2}$/.test(p.sav)) {
    const [y, w] = [Number(p.sav.slice(0, 4)), Number(p.sav.slice(6))];
    const jan4 = new Date(Date.UTC(y, 0, 4));
    const mon = new Date(jan4); mon.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7) + (w - 1) * 7);
    const next = new Date(mon); next.setUTCDate(mon.getUTCDate() + 7);
    return { from: iso(mon), to: iso(next), label: `${y} m. ${w} sav.` };
  }
  if (p.lp === 'menuo' && p.men && /^\d{4}-\d{2}$/.test(p.men)) {
    const [y, m] = p.men.split('-').map(Number);
    return { from: `${p.men}-01`, to: m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`, label: p.men };
  }
  if (p.lp === 'metai' && p.met && /^\d{4}$/.test(p.met)) return { from: `${p.met}-01-01`, to: `${Number(p.met) + 1}-01-01`, label: `${p.met} m.` };
  return null;
}

/** Numatytos reikšmės laukams (dabartinė savaitė, mėnuo, metai). */
export function nowDefaults() {
  const d = new Date();
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  t.setUTCDate(t.getUTCDate() + 3 - ((t.getUTCDay() + 6) % 7)); // ketvirtadienis – ISO savaitės metai
  const w = 1 + Math.round(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 4)) / 86400000 - 3 + ((new Date(Date.UTC(t.getUTCFullYear(), 0, 4)).getUTCDay() + 6) % 7)) / 7);
  return { sav: `${t.getUTCFullYear()}-W${String(w).padStart(2, '0')}`, men: iso(d).slice(0, 7), met: String(d.getUTCFullYear()) };
}

export const FREQS = ['Kasdien', 'Kas savaitę', 'Kas mėnesį', 'Kas ketvirtį', 'Kas metus', 'Pagal poreikį'] as const;
export const AREAS = ['Biuras ir ūkis', 'Pirkimai', 'Pastatas', 'Dokumentai ir paštas', 'Sąskaitos', 'Inventorius', 'Darbuotojai', 'Kita'];
export const REQ_CATS = ['Biuro prekės (kava, vanduo, higiena, kanceliarija)', 'Baldai ir patalpos', 'Kompiuteris, telefonas, IT', 'Pastatas (šildymas, elektra, durys, valymas)', 'Kita'];
export const REQ_STATUSES = ['Nauja', 'Priimta', 'Perduota', 'Atlikta', 'Atmesta'];
export const INV_TYPES = ['Kompiuteris', 'Monitorius', 'Telefonas', 'Planšetė', 'SIM kortelė', 'Spausdintuvas', 'Raktas', 'Prieigos kortelė', 'Baldai', 'Kita'];
export const INV_STATUSES = ['Naudojamas', 'Sandėlyje', 'Remonte', 'Nurašytas'];
export const SUP_CATS = ['Pastatas', 'Valymas', 'Apsauga', 'Komunalinės', 'Kava ir maistas', 'Higiena ir kanceliarija', 'IT', 'Automobiliai', 'Kurjeriai', 'Kita'];

/** Šiandiena Vilniaus laiku: [metai, mėnuo 1–12, diena]. */
export function today(): { y: number; m: number; d: number; iso: string } {
  const iso = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Vilnius' }).format(new Date());
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d, iso };
}

function isoWeek(y: number, m: number, d: number) {
  const t = new Date(Date.UTC(y, m - 1, d));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const w = Math.ceil(((t.getTime() - y0.getTime()) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(w).padStart(2, '0')}`;
}

/** Laikotarpio raktas, pagal kurį žymima, kad darbas atliktas. Pagal poreikį – be laikotarpio. */
export function periodKey(freq: string): string | null {
  const { y, m, d, iso } = today();
  switch (freq) {
    case 'Kasdien': return iso;
    case 'Kas savaitę': return isoWeek(y, m, d);
    case 'Kas mėnesį': return `${y}-${String(m).padStart(2, '0')}`;
    case 'Kas ketvirtį': return `${y}-Q${Math.ceil(m / 3)}`;
    case 'Kas metus': return String(y);
    default: return null;
  }
}

export const PERIOD_LABEL: Record<string, string> = {
  'Kasdien': 'šiandien', 'Kas savaitę': 'šią savaitę', 'Kas mėnesį': 'šį mėnesį', 'Kas ketvirtį': 'šį ketvirtį', 'Kas metus': 'šiais metais',
};

/** Ar terminas šiame laikotarpyje jau praėjo (mėnesio diena arba savaitės diena 1–5). */
export function overdue(freq: string, dueDay: number | null): boolean {
  if (!dueDay) return false;
  const { y, m, d } = today();
  if (freq === 'Kas mėnesį') return d > dueDay;
  if (freq === 'Kas savaitę') return ((new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7)) > dueDay;
  return false;
}

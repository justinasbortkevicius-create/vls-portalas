import 'server-only';
import { boardItems, BOARDS, col, personIds, txt } from './monday';
import { people as mondayPeople } from './timesheet';
import { loadTasks } from './tasks';

// Sekamų darbuotojų sąrašas (Svajūno komanda, patvirtinta 2026-12-07).
export const SEKAMI = ['Svajūnas Sandaras', 'Titas Misevičius', 'Orestas Matevičius', 'Eglė Lūžienė', 'Liudas Jurevičius', 'Mantas Kėbla', 'Irmantas Pipiras', 'Eduardas Banuševičius', 'Jonas Putrimas', 'Tomas Gečys', 'Vidas Turauskis'];

export const norm = (s: string) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export type Laik = 'siandien' | 'vakar' | 'sav' | 'psav' | 'men' | 'pmen' | 'metai' | 'visi';
export const LAIK_LABEL: Record<Laik, string> = { siandien: 'Šiandien', vakar: 'Vakar', sav: 'Ši savaitė', psav: 'Praėjusi savaitė', men: 'Šis mėnuo', pmen: 'Praėjęs mėnuo', metai: 'Šie metai', visi: 'Visas laikotarpis' };

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function periodRange(laik: Laik, now = new Date()): [string, string] | null {
  const day = (now.getDay() + 6) % 7;
  const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day);
  const add = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const r: Record<Laik, [Date, Date] | null> = {
    siandien: [t0, t0],
    vakar: [add(t0, -1), add(t0, -1)],
    sav: [mon, add(mon, 6)],
    psav: [add(mon, -7), add(mon, -1)],
    men: [new Date(now.getFullYear(), now.getMonth(), 1), new Date(now.getFullYear(), now.getMonth() + 1, 0)],
    pmen: [new Date(now.getFullYear(), now.getMonth() - 1, 1), new Date(now.getFullYear(), now.getMonth(), 0)],
    metai: [new Date(now.getFullYear(), 0, 1), new Date(now.getFullYear(), 11, 31)],
    visi: null,
  };
  const x = r[laik];
  return x ? [iso(x[0]), iso(x[1])] : null;
}

export type Entry = { id: string; darbuotojas: string; data: string; uzduotis: string; projektas: string; naudos_gavejas: string; veiklos_tipas: string; rezultatas: string; val: number; ikainis: number | null; eur: number | null };
export type Person = { darbuotojas: string; pareigybe: string; lygis: number | null; ikainis: number | null; sekamas: boolean; aktyvios: number; val: number; eur: number };
export type PlanFact = { id: string; atsakingas: string; uzduotis: string; projektas: string; veiklos_tipas: string; statusas: string; terminas: string; planuota: number | null; faktas: number };

export async function loadReport(opts: { laik: Laik; nuo?: string; iki?: string; zmogus?: string; ng?: string; projektas?: string; includeRates: boolean }) {
  const [ts, tasks, nuolat, rates, ppl, all] = await Promise.all([
    boardItems(BOARDS.timesheets, ['multiple_person_mm33n2qk', 'date_mm33tedr', 'numeric_mm33cw36', 'board_relation_mm33djy7', 'long_text_mm33820b', 'dropdown_mm9t5250', 'dropdown_mm9tpj1d', 'dropdown_mm6n4wdd']),
    boardItems(BOARDS.prefabTasks, ['board_relation_mm2xmj6q', 'dropdown_mm9tnxg4', 'numeric_mm9c49x2', 'multiple_person_mm2xvc91', 'color_mm2x7qjh', 'date_mm32c00e']),
    boardItems(BOARDS.nuolatiniai, ['dropdown_mm9twv6y', 'dropdown_mm9t5xy5']),
    boardItems(BOARDS.rates, ['text_mm9tc7wj', 'numeric_mm9ttw50', 'numeric_mm9txyjc']),
    mondayPeople(),
    loadTasks({ includeRates: false }),
  ]);
  const A = new Map(all.tasks.map((t) => [t.id, t]));
  const P = new Map(ppl.map((p) => [p.id, p.name]));

  const T = new Map(tasks.map((t) => [t.id, { projektas: (col(t, 'board_relation_mm2xmj6q')?.linked_items ?? []).map((x) => x.name).join(', '), veiklos_tipas: txt(t, 'dropdown_mm9tnxg4') }]));
  const N = new Map(nuolat.map((n) => [n.id, { naudos_gavejas: txt(n, 'dropdown_mm9twv6y'), veiklos_tipas: txt(n, 'dropdown_mm9t5xy5') }]));
  const num = (s: string) => (s === '' ? null : Number(s));
  const R = new Map(rates.map((r) => [norm(r.name), { darbuotojas: r.name, pareigybe: txt(r, 'text_mm9tc7wj'), lygis: num(txt(r, 'numeric_mm9ttw50')), ikainis: opts.includeRates ? num(txt(r, 'numeric_mm9txyjc')) : null }]));

  const range: [string, string] | null = opts.nuo && opts.iki ? [opts.nuo, opts.iki] : periodRange(opts.laik);
  const allTs = ts.map((e) => {
    const rel = col(e, 'board_relation_mm33djy7')?.linked_items?.[0];
    return { e, rel, val: Number(txt(e, 'numeric_mm33cw36')) || 0, data: txt(e, 'date_mm33tedr'), darbuotojas: P.get(personIds(e, 'multiple_person_mm33n2qk')[0] ?? '') || txt(e, 'multiple_person_mm33n2qk').split(',')[0].trim() || 'Nenurodytas' };
  });

  const entries: Entry[] = allTs
    .filter((x) => x.val > 0 && (!range || (x.data && x.data >= range[0] && x.data <= range[1])))
    .map(({ e, rel, val, data, darbuotojas }) => {
      const tk = rel ? T.get(rel.id) : undefined, nu = rel ? N.get(rel.id) : undefined, rt = R.get(norm(darbuotojas)), at = rel ? A.get(rel.id) : undefined;
      const projektas = tk?.projektas || at?.projektas || txt(e, 'dropdown_mm6n4wdd');
      const note = txt(e, 'long_text_mm33820b');
      const ikainis = rt?.ikainis ?? null;
      return {
        id: e.id, darbuotojas, data, uzduotis: rel?.name ?? '—', projektas,
        naudos_gavejas: txt(e, 'dropdown_mm9t5250') || nu?.naudos_gavejas || (projektas ? 'Projektas' : 'Nepriskirta'),
        veiklos_tipas: txt(e, 'dropdown_mm9tpj1d') || tk?.veiklos_tipas || at?.veiklos_tipas || nu?.veiklos_tipas || '',
        // Rezultatas: įrašo aprašymas; jei jo nėra – užduoties „Rezultatas“ iš Monday.
        rezultatas: note || (e.name && e.name !== rel?.name ? e.name : '') || at?.rezultatas || '',
        val, ikainis, eur: ikainis == null ? null : Math.round(val * ikainis * 100) / 100,
      };
    })
    .filter((x) => (!opts.ng || x.naudos_gavejas === opts.ng) && (!opts.zmogus || norm(x.darbuotojas) === norm(opts.zmogus)) && (!opts.projektas || x.projektas === opts.projektas))
    .sort((a, b) => a.data.localeCompare(b.data));

  const sekami = new Set(SEKAMI.map(norm));
  const people = new Map(R);
  entries.forEach((e) => { if (!people.has(norm(e.darbuotojas))) people.set(norm(e.darbuotojas), { darbuotojas: e.darbuotojas, pareigybe: '', lygis: null, ikainis: null }); });
  const team: Person[] = [...people.entries()]
    .filter(([k]) => !opts.zmogus || k === norm(opts.zmogus))
    .map(([k, r]) => {
      const mine = entries.filter((e) => norm(e.darbuotojas) === k);
      return {
        ...r, sekamas: sekami.has(k),
        aktyvios: tasks.filter((t) => txt(t, 'color_mm2x7qjh') !== 'Done' && txt(t, 'multiple_person_mm2xvc91').split(',').some((n) => norm(n) === k)).length,
        val: round(mine.reduce((s, e) => s + e.val, 0)), eur: round(mine.reduce((s, e) => s + (e.eur ?? 0), 0)),
      };
    })
    .sort((a, b) => (b.lygis ?? -1) - (a.lygis ?? -1) || a.darbuotojas.localeCompare(b.darbuotojas, 'lt'));

  const fact = new Map<string, number>();
  allTs.forEach((x) => { if (x.rel) fact.set(x.rel.id, (fact.get(x.rel.id) ?? 0) + x.val); });
  const planfact: PlanFact[] = tasks
    .filter((t) => txt(t, 'color_mm2x7qjh') !== 'Done' && (!opts.zmogus || txt(t, 'multiple_person_mm2xvc91').split(',').some((n) => norm(n) === norm(opts.zmogus!))))
    .map((t) => ({ id: t.id, atsakingas: txt(t, 'multiple_person_mm2xvc91') || 'Reikia nurodyti', uzduotis: t.name, projektas: T.get(t.id)?.projektas ?? '', veiklos_tipas: txt(t, 'dropdown_mm9tnxg4'), statusas: txt(t, 'color_mm2x7qjh'), terminas: txt(t, 'date_mm32c00e'), planuota: num(txt(t, 'numeric_mm9c49x2')), faktas: round(fact.get(t.id) ?? 0) }))
    .sort((a, b) => a.atsakingas.localeCompare(b.atsakingas, 'lt') || (a.terminas || '9').localeCompare(b.terminas || '9'));

  const tot = entries.reduce((s, e) => s + e.val, 0);
  const benefMap = new Map<string, { val: number; eur: number }>();
  entries.forEach((e) => { const b = benefMap.get(e.naudos_gavejas) ?? { val: 0, eur: 0 }; b.val += e.val; b.eur += e.eur ?? 0; benefMap.set(e.naudos_gavejas, b); });
  const benef = [...benefMap.entries()].map(([k, v]) => ({ naudos_gavejas: k, val: round(v.val), eur: round(v.eur), dalis: tot ? Math.round((v.val / tot) * 1000) / 10 : 0 })).sort((a, b) => b.val - a.val);

  const kpi = {
    val: round(tot), eur: round(entries.reduce((s, e) => s + (e.eur ?? 0), 0)),
    pilde: team.filter((t) => t.sekamas && t.val > 0).length, sekami: team.filter((t) => t.sekamas).length,
    uzduotys: new Set(entries.map((e) => e.uzduotis)).size,
  };

  return { range, entries, team, planfact, benef, kpi, rates: [...R.values()].map((r) => r.darbuotojas).sort((a, b) => a.localeCompare(b, 'lt')) };
}

const round = (n: number) => Math.round(n * 100) / 100;

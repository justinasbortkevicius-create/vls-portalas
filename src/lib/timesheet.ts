import 'server-only';
import { boardItems, BOARDS, col, gql, mondayUsers, personIds, tokenUserId, txt } from './monday';
import { norm } from './report';

const C = { person: 'multiple_person_mm33n2qk', date: 'date_mm33tedr', hours: 'numeric_mm33cw36', task: 'board_relation_mm33djy7', note: 'long_text_mm33820b', proj: 'dropdown_mm6n4wdd' };

export type Person = { id: string; name: string; email: string };

/** Monday vartotojai su žmonių vardais (kai Monday varde įrašytas el. paštas – vardas sudaromas iš įkainių lentos). */
export async function people(): Promise<Person[]> {
  const [users, rates] = await Promise.all([mondayUsers(), boardItems(BOARDS.rates, [])]);
  const names = rates.map((r) => r.name);
  return users.map((u) => {
    if (!u.name.includes('@')) return { id: String(u.id), name: u.name, email: u.email };
    const guess = u.name.split('@')[0].replace(/[._]/g, ' ');
    const hit = names.find((n) => norm(n) === norm(guess));
    return { id: String(u.id), name: hit ?? guess.replace(/\b\w/g, (c) => c.toUpperCase()), email: u.email };
  }).sort((a, b) => a.name.localeCompare(b.name, 'lt'));
}

export type Cell = { ids: string[]; val: number; monday: number };
export type Row = { taskId: string; taskName: string; note: string; projektas: string; days: Cell[] };

export const weekDays = (monday: string) => Array.from({ length: 7 }, (_, i) => { const d = new Date(monday + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + i); return d.toISOString().slice(0, 10); });

/** Vieno žmogaus savaitės įrašai iš Timesheets, sugrupuoti pagal užduotį. */
export async function weekRows(personId: string, monday: string): Promise<Row[]> {
  const days = weekDays(monday);
  const [items, portalUser] = await Promise.all([boardItems(BOARDS.timesheets, Object.values(C), true), tokenUserId()]);
  const rows = new Map<string, Row>();
  items.forEach((i) => {
    const d = txt(i, C.date).slice(0, 10), k = days.indexOf(d);
    if (k < 0 || !personIds(i, C.person).includes(personId)) return;
    const rel = col(i, C.task)?.linked_items?.[0];
    const key = rel?.id ?? '';
    const r = rows.get(key) ?? { taskId: key, taskName: rel?.name ?? 'Be užduoties', note: '', projektas: '', days: days.map(() => ({ ids: [], val: 0, monday: 0 })) };
    const h = Number(txt(i, C.hours)) || 0;
    r.days[k].ids.push(i.id); r.days[k].val += h;
    // Įvesta tiesiai Monday (ne per portalą) – žymima, kad nedubliuotų.
    if (String(i.creator_id) !== portalUser) r.days[k].monday += h;
    if (!r.projektas) r.projektas = txt(i, C.proj);
    if (!r.note) r.note = txt(i, C.note) || (i.name !== rel?.name ? i.name : '');
    rows.set(key, r);
  });
  return [...rows.values()];
}

export type Op =
  | { kind: 'create'; personId: string; date: string; hours: number; taskId: string; name: string; note: string; projektas: string }
  | { kind: 'update'; id: string; hours: number; taskId: string; note: string; projektas: string }
  | { kind: 'archive'; id: string };

const vals = (o: { personId?: string; date?: string; hours: number; taskId: string; note: string; projektas: string }) => JSON.stringify({
  ...(o.personId ? { [C.person]: { personsAndTeams: [{ id: Number(o.personId), kind: 'person' }] } } : {}),
  ...(o.date ? { [C.date]: { date: o.date } } : {}),
  [C.hours]: String(o.hours),
  [C.task]: { item_ids: o.taskId ? [Number(o.taskId)] : [] },
  [C.note]: { text: o.note },
  // Projektas darbui be Monday užduoties (jei užduotis yra – projektas imamas iš jos).
  [C.proj]: o.projektas && !o.taskId ? { labels: [o.projektas.slice(0, 120)] } : { labels: [] },
});

/** Įrašo pakeitimus į Monday Timesheets (iki 25 veiksmų viena užklausa). */
export async function applyOps(ops: Op[], groupId: string | null) {
  for (let s = 0; s < ops.length; s += 25) {
    const chunk = ops.slice(s, s + 25);
    const defs: string[] = [], body: string[] = [], v: Record<string, unknown> = {};
    chunk.forEach((o, k) => {
      if (o.kind === 'archive') { body.push(`a${k}: archive_item(item_id: ${Number(o.id)}){ id }`); return; }
      defs.push(`$c${k}: JSON!`); v[`c${k}`] = vals(o);
      if (o.kind === 'update') body.push(`a${k}: change_multiple_column_values(board_id: ${BOARDS.timesheets}, item_id: ${Number(o.id)}, column_values: $c${k}, create_labels_if_missing: true){ id }`);
      else { defs.push(`$n${k}: String!`); v[`n${k}`] = o.name.slice(0, 250); body.push(`a${k}: create_item(board_id: ${BOARDS.timesheets}${groupId ? `, group_id: "${groupId}"` : ''}, item_name: $n${k}, column_values: $c${k}, create_labels_if_missing: true){ id }`); }
    });
    await gql(`mutation${defs.length ? `(${defs.join(',')})` : ''}{ ${body.join(' ')} }`, v, true);
  }
}

/** Timesheets grupė pagal žmogaus vardą (jei tokia yra). */
export async function groupFor(name: string): Promise<string | null> {
  const d = await gql<{ boards: { groups: { id: string; title: string }[] }[] }>(`query{ boards(ids:[${BOARDS.timesheets}]){ groups{ id title } } }`, {});
  return d.boards[0]?.groups.find((g) => norm(g.title) === norm(name))?.id ?? null;
}

export const parseHours = (s: string): number => {
  const t = s.trim().replace(',', '.');
  if (!t) return 0;
  if (t.includes(':')) { const [h, m] = t.split(':').map(Number); return (h || 0) + (m || 0) / 60; }
  const n = Number(t); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
};

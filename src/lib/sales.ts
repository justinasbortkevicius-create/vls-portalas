import 'server-only';
import { gql } from './monday';
import { createClient } from './supabase/server';
import type { Me } from './session';

// Monday CRM: Deals lenta ir jos užduotys (subitems).
export const DEALS_BOARD = 5106703065;
export const DEAL_TASKS_BOARD = 5106703070;
const C = {
  stage: 'deal_stage', owner: 'deal_owner', value: 'deal_value', country: 'dropdown_mm8gkdrh', delivery: 'text_mm8gr1rp',
  code: 'text_mm8gpt5j', direction: 'dropdown_mm8g29rw', area: 'numeric_mm8gae75', data: 'color_mm8gn6v',
  renoStage: 'lookup_mm8ggfpn', renoHealth: 'lookup_mm8gx440',
} as const;
const T = { owner: 'person', status: 'status', due: 'date0', done: 'text_mma1kvyr', risk: 'text_mma12qxd' } as const;

const RENO_GROUPS = new Set(['group_mm8ggv8x', 'group_mm92nfz7']);
const GENERAL_GROUP = 'group_mma1zhyd'; // „Nauja statyba – užduotys“: bendros užduotys, ne sandoriai
const CLOSED_GROUPS = new Set(['closed', 'group_mm8gtpxp']);
const CLOSED_STAGES = new Set(['Laimėta', 'Prarasta']);

export const STAGE_COLOR: Record<string, string> = {
  'Dėl projektavimo': '#5559df', 'Go / No-go': '#ff6d3b', 'Kainos vertinimas': '#579bfc', 'KP pateiktas': '#66ccff',
  'Derybos': '#4eccc6', 'Laimėta': '#00c875', 'Prarasta': '#df2f4a', 'Pristabdyta': '#ffcb00',
  'Projektavimo ir rangos pirkimas': '#9cd326', 'Prišprojektiniai pasiūlymai': '#cab641',
};

export type Kryptis = 'nauja' | 'reno';
export type SalesTask = {
  id: string; name: string; owner: string; ownerIds: string[]; status: string; done: boolean; doneAt: string; due: string;
  doneWhen: string; risk: string; createdAt: string; comments: Note[];
};
export type Note = { id: string; text: string; at: string; author: string; weekly: boolean };
export const WEEKLY_PREFIX = 'Savaitės ataskaita';
export type Deal = {
  id: string; name: string; group: string; kryptis: Kryptis; general: boolean;
  stage: string; stageChangedAt: string; owner: string; value: number | null; country: string; delivery: string;
  code: string; area: number | null; dataState: string; renoStage: string; renoHealth: string; tasks: SalesTask[]; notes: Note[];
};

type Upd = { id: string; text_body: string; created_at: string; creator: { name: string } | null };
type CV = { id: string; text: string | null; value: string | null; display_value?: string };
type Raw = { id: string; name: string; created_at: string; group: { id: string; title: string }; column_values: CV[]; updates?: Upd[]; subitems?: { id: string; name: string; created_at: string; column_values: CV[]; updates?: Upd[] }[] };

const t = (cv: CV[], id: string) => { const c = cv.find((x) => x.id === id); return (c?.display_value ?? c?.text ?? '') || ''; };
const changedAt = (cv: CV[], id: string) => {
  try { return String(JSON.parse(cv.find((x) => x.id === id)?.value ?? 'null')?.changed_at ?? '').slice(0, 10); } catch { return ''; }
};
const ownerIdsOf = (cv: CV[]) => {
  try { return ((JSON.parse(cv.find((x) => x.id === T.owner)?.value ?? 'null')?.personsAndTeams ?? []) as { id: number; kind: string }[]).filter((p) => p.kind === 'person').map((p) => String(p.id)); } catch { return []; }
};
// Per portalą parašytos pastabos prasideda „Vardas (portalas):“ – rodomas tikrasis autorius.
const toNote = (u: Upd): Note => {
  const m = u.text_body.match(/^\s*([^:\n]{2,60}) \(portalas\):\s*/);
  const text = (m ? u.text_body.slice(m[0].length) : u.text_body).trim();
  return { id: u.id, text, at: u.created_at.slice(0, 10), author: m ? m[1] : (u.creator?.name ?? ''), weekly: text.startsWith(WEEKLY_PREFIX) };
};
const num = (s: string) => (s === '' ? null : Number(s));

export async function loadDeals(): Promise<Deal[]> {
  const cols = Object.values(C), tcols = Object.values(T);
  const d = await gql<{ boards: { items_page: { items: Raw[] } }[] }>(
    `query($b:[ID!],$c:[String!],$tc:[String!]){ boards(ids:$b){ items_page(limit:500){ items{ id name created_at group{ id title }
      column_values(ids:$c){ id text value ... on MirrorValue { display_value } }
      subitems{ id name created_at column_values(ids:$tc){ id text value } updates(limit:5){ id text_body created_at creator{ name } } }
      updates(limit:15){ id text_body created_at creator{ name } } } } } }`,
    { b: [DEALS_BOARD], c: cols, tc: tcols }, true,
  );
  const items = d.boards[0]?.items_page.items ?? [];
  return items.map((i) => {
    const cv = i.column_values;
    const code = t(cv, C.code), dir = t(cv, C.direction);
    const reno = dir === 'Renovacija' || RENO_GROUPS.has(i.group.id) || /^(R\d|RMR|DUS)/.test(code);
    const tasks: SalesTask[] = (i.subitems ?? []).map((s) => {
      const status = t(s.column_values, T.status);
      return {
        id: s.id, name: s.name, owner: t(s.column_values, T.owner), ownerIds: ownerIdsOf(s.column_values), status, done: status === 'Done',
        doneAt: status === 'Done' ? changedAt(s.column_values, T.status) : '', due: t(s.column_values, T.due).slice(0, 10),
        doneWhen: t(s.column_values, T.done), risk: t(s.column_values, T.risk), createdAt: s.created_at.slice(0, 10), comments: (s.updates ?? []).map(toNote),
      };
    });
    return {
      id: i.id, name: i.name, group: i.group.id, kryptis: reno ? 'reno' : 'nauja', general: i.group.id === GENERAL_GROUP,
      stage: t(cv, C.stage), stageChangedAt: changedAt(cv, C.stage), owner: t(cv, C.owner), value: num(t(cv, C.value)),
      country: t(cv, C.country), delivery: t(cv, C.delivery), code, area: num(t(cv, C.area)), dataState: t(cv, C.data),
      renoStage: t(cv, C.renoStage), renoHealth: t(cv, C.renoHealth), tasks,
      notes: (i.updates ?? []).map(toNote),
    } satisfies Deal;
  }).filter((x) => x.general || (!CLOSED_GROUPS.has(x.group) && !CLOSED_STAGES.has(x.stage)));
}

export const TASK_STATUS: Record<string, string> = { '': 'Nepradėta', 'Working on it': 'Vykdoma', 'Stuck': 'Stringa', 'Done': 'Atlikta' };
/** Užduoties būsena Monday ('' – išvalyti). */
export async function setTaskStatus(id: string, status: string) {
  await gql(
    `mutation($b:ID!,$i:ID!,$v:JSON!){ change_multiple_column_values(board_id:$b, item_id:$i, column_values:$v){ id } }`,
    { b: DEAL_TASKS_BOARD, i: id, v: JSON.stringify({ [T.status]: status ? { label: status } : null }) }, true,
  );
}

/** Užduoties pažymėjimas atlikta / neatlikta Monday. */
export async function setTaskDone(id: string, done: boolean) {
  await gql(
    `mutation($b:ID!,$i:ID!,$v:JSON!){ change_multiple_column_values(board_id:$b, item_id:$i, column_values:$v){ id } }`,
    { b: DEAL_TASKS_BOARD, i: id, v: JSON.stringify({ [T.status]: { label: done ? 'Done' : 'Working on it' } }) }, true,
  );
}

const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Pastaba / savaitės ataskaita apie objektą – įrašoma kaip Monday update (matosi ir Monday, ir portale). */
export async function addDealNote(itemId: string, author: string, text: string) {
  const body = `<p><b>${esc(author)} (portalas):</b> ${esc(text).replace(/\n/g, '<br>')}</p>`;
  await gql(`mutation($i:ID!,$b:String!){ create_update(item_id:$i, body:$b){ id } }`, { i: itemId, b: body }, true);
}

/** Nauja SMART užduotis objektui (Monday subitem). */
export async function createDealTask(parentId: string, o: { name: string; due: string; ownerId: string; doneWhen: string; risk: string }) {
  const v: Record<string, unknown> = { [T.done]: o.doneWhen, [T.risk]: o.risk };
  if (o.due) v[T.due] = { date: o.due };
  if (o.ownerId) v[T.owner] = { personsAndTeams: [{ id: Number(o.ownerId), kind: 'person' }] };
  await gql(`mutation($p:ID!,$n:String!,$v:JSON!){ create_subitem(parent_item_id:$p, item_name:$n, column_values:$v){ id } }`,
    { p: parentId, n: o.name.slice(0, 250), v: JSON.stringify(v) }, true);
}

/** Užduoties patikslinimas (pavadinimas, rezultatas, terminas, atsakingas, rizika) Monday. */
export async function updateDealTask(id: string, o: { name: string; due: string; ownerId: string; doneWhen: string; risk: string }) {
  const v: Record<string, unknown> = { name: o.name.slice(0, 250), [T.done]: o.doneWhen, [T.risk]: o.risk, [T.due]: o.due ? { date: o.due } : null };
  if (o.ownerId) v[T.owner] = { personsAndTeams: [{ id: Number(o.ownerId), kind: 'person' }] };
  await gql(`mutation($b:ID!,$i:ID!,$v:JSON!){ change_multiple_column_values(board_id:$b, item_id:$i, column_values:$v){ id } }`,
    { b: DEAL_TASKS_BOARD, i: id, v: JSON.stringify(v) }, true);
}

// ---------- Savaitės ----------
/** Šiandiena Lietuvos laiku (YYYY-MM-DD). */
export const todayLT = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Vilnius' }).format(new Date());
const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const mondayOf = (iso: string) => { const d = new Date(iso + 'T12:00:00Z'); return addDays(iso, -((d.getUTCDay() + 6) % 7)); };
export const weekRange = (monday: string) => ({ from: monday, to: addDays(monday, 6), fri: addDays(monday, 4), prev: addDays(monday, -7), next: addDays(monday, 7) });

// ---------- Prieiga ----------
/** Pardavimų prieiga iš sales_members: member – gali matyti / žymėti; only – mato TIK Pardavimus. */
export async function salesMembership(userId: string): Promise<{ member: boolean; only: boolean }> {
  const { data, error } = await (await createClient()).from('sales_members').select('only_sales').eq('user_id', userId).maybeSingle();
  if (error || !data) return { member: false, only: false };
  return { member: true, only: !!(data as { only_sales: boolean }).only_sales };
}
export async function isSalesMember(userId: string): Promise<boolean> {
  return (await salesMembership(userId)).member;
}
export async function salesAccess(me: Me) {
  const viewer = ['owner', 'manager', 'shareholder'].includes(me.role);
  const member = viewer && me.role !== 'shareholder' ? false : await isSalesMember(me.id);
  return { see: viewer || member, edit: me.role === 'owner' || me.role === 'manager' || member };
}

// ---------- Momentinė kopija (savaitės pradžia) ----------
export type Snapshot = { taken_at: string; data: { deals: Record<string, { stage: string; value: number | null }>; tasks: Record<string, { done: boolean }> } };
export function toSnapshot(deals: Deal[]): Snapshot['data'] {
  const out: Snapshot['data'] = { deals: {}, tasks: {} };
  deals.forEach((d) => { out.deals[d.id] = { stage: d.stage, value: d.value }; d.tasks.forEach((x) => { out.tasks[x.id] = { done: x.done }; }); });
  return out;
}
/** Grąžina savaitės kopiją; einamai savaitei – sukuria, jei dar nėra. null – lentelė dar nesukurta (migracija nepaleista). */
export async function weekSnapshot(monday: string, deals: Deal[], isCurrent: boolean): Promise<Snapshot | null | 'missing-table'> {
  const sb = await createClient();
  const { data, error } = await sb.from('sales_snapshots').select('taken_at,data').eq('week', monday).maybeSingle();
  if (error) return 'missing-table';
  if (data) return data as Snapshot;
  if (!isCurrent) return null;
  const row = { week: monday, data: toSnapshot(deals) };
  const ins = await sb.from('sales_snapshots').insert(row).select('taken_at,data').maybeSingle();
  return ins.error ? null : (ins.data as Snapshot);
}

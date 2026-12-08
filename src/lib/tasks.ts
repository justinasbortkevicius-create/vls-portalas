import 'server-only';
import { boardItems, BOARDS, col, txt, type MondayItem } from './monday';
import { norm } from './report';

// Visos užduočių lentos Monday ir kur jose kokie stulpeliai.
type Src = { board: number; saltinis: string; owner: string; status: string; due: string; project?: string; priority?: string; stage?: string; team?: string; type?: string; plan?: string; rez?: string };
const SOURCES: Src[] = [
  { board: 5095963718, saltinis: 'Prefab', owner: 'multiple_person_mm2xvc91', status: 'color_mm2x7qjh', due: 'date_mm32c00e', project: 'board_relation_mm2xmj6q', priority: 'color_mm2xhspr', stage: 'color_mm2xeq0y', team: 'dropdown_mm3tg5t5', type: 'dropdown_mm9tnxg4', plan: 'numeric_mm9c49x2', rez: 'text_mm9c8hag' },
  { board: 5095963294, saltinis: 'Renovacija', owner: 'multiple_person_mm2xvc91', status: 'color_mm2x7qjh', due: 'date_mm32c00e', project: 'board_relation_mm2xmj6q', priority: 'color_mm2xhspr', stage: 'color_mm2xeq0y', team: 'dropdown_mm3trnm5', plan: 'numeric_mm9cy4dn', rez: 'text_mm9caqq6' },
  { board: 5097469969, saltinis: 'Ketvirčio užduotys', owner: 'multiple_person_mm3tzyb3', status: 'color_mm3t66fm', due: 'date_mm3tky6t', project: 'board_relation_mm3tr0zp', priority: 'color_mm3tze0y', team: 'dropdown_mm3tygg6', plan: 'numeric_mm9c1g9', rez: 'text_mm9csbrx' },
  { board: 5096860085, saltinis: 'Užklausos', owner: 'multiple_person_mm3hj8y2', status: 'color_mm3hg0t9', due: 'date_mm3h21yg', project: 'board_relation_mm3hhkyz', priority: 'color_mm3hekrh', team: 'dropdown_mm3tpnde' },
];
const PROJECT_BOARDS = [
  { board: 5095963716, tipas: 'Prefab', code: 'text_mm4sxqjm', stage: 'color_mm2xddr9' },
  { board: 5095963292, tipas: 'Renovacija', code: 'text_mm4szpev', stage: 'color_mm2xddr9' },
];

const DONE = new Set(['done', 'closed', 'approved', 'atlikta', 'uzbaigta', 'baigta', 'patvirtinta']);
const CANCEL = new Set(['canceled', 'cancelled', 'atsaukta']);
export type Busena = 'aktyvi' | 'uzbaigta' | 'atsaukta';

export type Task = {
  id: string; saltinis: string; uzduotis: string; projektas: string; projektoId: string;
  atsakingi: string[]; statusas: string; busena: Busena; terminas: string; veluoja: boolean;
  prioritetas: string; etapas: string; komanda: string; veiklos_tipas: string; rezultatas: string;
  planuota: number | null; faktas: number; eur: number | null;
};
export type Project = { id: string; pavadinimas: string; kodas: string; tipas: string; stadija: string; grupe: string };

const num = (s: string) => (s === '' ? null : Number(s));
const round = (n: number) => Math.round(n * 100) / 100;
const today = () => new Date().toISOString().slice(0, 10);

export async function loadTasks(opts: { includeRates: boolean }) {
  const cols = (s: Src) => [s.owner, s.status, s.due, s.project, s.priority, s.stage, s.team, s.type, s.plan, s.rez].filter(Boolean) as string[];
  const [ts, rates, nuolat, projs, ...boards] = await Promise.all([
    boardItems(BOARDS.timesheets, ['multiple_person_mm33n2qk', 'numeric_mm33cw36', 'board_relation_mm33djy7']),
    boardItems(BOARDS.rates, ['numeric_mm9txyjc']),
    boardItems(BOARDS.nuolatiniai, ['dropdown_mm9t5xy5']),
    Promise.all(PROJECT_BOARDS.map((p) => boardItems(p.board, [p.code, p.stage]))),
    ...SOURCES.map((s) => boardItems(s.board, cols(s))),
  ]);

  // Faktinės valandos ir jų vertė kiekvienai užduočiai (iš Timesheets).
  const rate = new Map(rates.map((r) => [norm(r.name), num(txt(r, 'numeric_mm9txyjc'))]));
  const fact = new Map<string, { val: number; eur: number }>();
  ts.forEach((e) => {
    const rel = col(e, 'board_relation_mm33djy7')?.linked_items?.[0];
    const val = Number(txt(e, 'numeric_mm33cw36')) || 0;
    if (!rel || !val) return;
    const who = txt(e, 'multiple_person_mm33n2qk').split(',')[0].trim();
    const f = fact.get(rel.id) ?? { val: 0, eur: 0 };
    f.val += val; f.eur += val * (rate.get(norm(who)) ?? 0);
    fact.set(rel.id, f);
  });

  const now = today();
  const mk = (s: Src, i: MondayItem): Task => {
    const st = txt(i, s.status), n = norm(st);
    const busena: Busena = DONE.has(n) ? 'uzbaigta' : CANCEL.has(n) ? 'atsaukta' : 'aktyvi';
    const pr = s.project ? col(i, s.project)?.linked_items?.[0] : undefined;
    const due = txt(i, s.due).slice(0, 10);
    const f = fact.get(i.id);
    return {
      id: i.id, saltinis: s.saltinis, uzduotis: i.name, projektas: pr?.name ?? '', projektoId: pr?.id ?? '',
      atsakingi: txt(i, s.owner).split(',').map((x) => x.trim()).filter(Boolean),
      statusas: st || 'Be būsenos', busena, terminas: due, veluoja: busena === 'aktyvi' && !!due && due < now,
      prioritetas: s.priority ? txt(i, s.priority) : '', etapas: s.stage ? txt(i, s.stage) : '',
      komanda: s.team ? txt(i, s.team) : '', veiklos_tipas: s.type ? txt(i, s.type) : '', rezultatas: s.rez ? txt(i, s.rez) : '',
      planuota: s.plan ? num(txt(i, s.plan)) : null,
      faktas: round(f?.val ?? 0), eur: opts.includeRates ? round(f?.eur ?? 0) : null,
    };
  };
  const tasks: Task[] = SOURCES.flatMap((s, k) => boards[k].map((i) => mk(s, i)));
  nuolat.forEach((i) => {
    const f = fact.get(i.id);
    tasks.push({ id: i.id, saltinis: 'Nuolatiniai darbai', uzduotis: i.name, projektas: '', projektoId: '', atsakingi: [], statusas: 'Nuolatinis', busena: 'aktyvi', terminas: '', veluoja: false, prioritetas: '', etapas: '', komanda: '', veiklos_tipas: txt(i, 'dropdown_mm9t5xy5'), rezultatas: '', planuota: null, faktas: round(f?.val ?? 0), eur: opts.includeRates ? round(f?.eur ?? 0) : null });
  });

  const projects: Project[] = PROJECT_BOARDS.flatMap((p, k) => projs[k].map((i) => ({ id: i.id, pavadinimas: i.name, kodas: txt(i, p.code), tipas: p.tipas, stadija: txt(i, p.stage), grupe: i.group?.title ?? '' })));
  return { tasks, projects };
}

import { requirePage } from '@/lib/session';
import { loadTasks, type Task } from '@/lib/tasks';
import { norm } from '@/lib/report';
import { fe, fh } from '@/lib/format';

const GROUPS = { atsakingas: 'Atsakingas', projektas: 'Projektas', statusas: 'Būsena', saltinis: 'Lenta', komanda: 'Komanda', veiklos_tipas: 'Veiklos tipas', menuo: 'Termino mėnuo', nera: 'Negrupuoti' } as const;
type G = keyof typeof GROUPS;
const FILTERS = { aktyvios: 'Aktyvios', veluoja: 'Vėluojančios', savaite: 'Terminas per 7 d.', be_termino: 'Aktyvios be termino', uzbaigtos: 'Užbaigtos', visos: 'Visos' } as const;
type F = keyof typeof FILTERS;

const keysOf = (t: Task, g: G): string[] => {
  switch (g) {
    case 'atsakingas': return t.atsakingi.length ? t.atsakingi : ['Reikia nurodyti'];
    case 'projektas': return [t.projektas || 'Be projekto'];
    case 'statusas': return [t.statusas];
    case 'saltinis': return [t.saltinis];
    case 'komanda': return [t.komanda || 'Nenurodyta'];
    case 'veiklos_tipas': return [t.veiklos_tipas || 'Nenurodyta'];
    case 'menuo': return [t.terminas ? t.terminas.slice(0, 7) : 'Be termino'];
    default: return ['Visos užduotys'];
  }
};

const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

export default async function Uzduotys({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requirePage('/uzduotys');
  const sp = await searchParams;
  const showEur = me.role === 'owner' || me.role === 'shareholder';
  const g = (sp.g && sp.g in GROUPS ? sp.g : 'atsakingas') as G;
  const f = (sp.f && sp.f in FILTERS ? sp.f : 'aktyvios') as F;

  let data: Awaited<ReturnType<typeof loadTasks>>;
  try {
    data = await loadTasks({ includeRates: showEur });
  } catch (e) {
    return (<><h1>Užduotys ir terminai</h1><div className="notice">Nepavyko gauti duomenų iš Monday. {(e as Error).message}</div></>);
  }
  const all = data.tasks;
  const d = new Date();
  const today = d.toISOString().slice(0, 10);
  d.setDate(d.getDate() + 7);
  const in7 = d.toISOString().slice(0, 10);

  const rows = all.filter((t) => {
    if (f === 'aktyvios' && t.busena !== 'aktyvi') return false;
    if (f === 'veluoja' && !t.veluoja) return false;
    if (f === 'savaite' && !(t.busena === 'aktyvi' && t.terminas && t.terminas >= today && t.terminas <= in7)) return false;
    if (f === 'be_termino' && !(t.busena === 'aktyvi' && !t.terminas && t.saltinis !== 'Nuolatiniai darbai')) return false;
    if (f === 'uzbaigtos' && t.busena !== 'uzbaigta') return false;
    if (sp.zmogus && !t.atsakingi.some((a) => norm(a) === norm(sp.zmogus!))) return false;
    if (sp.projektas && t.projektas !== sp.projektas) return false;
    if (sp.lenta && t.saltinis !== sp.lenta) return false;
    if (sp.q && !norm(`${t.uzduotis} ${t.projektas}`).includes(norm(sp.q))) return false;
    return true;
  }).sort((a, b) => (a.terminas || '9999').localeCompare(b.terminas || '9999'));

  const groups = new Map<string, Task[]>();
  rows.forEach((t) => keysOf(t, g).forEach((k) => groups.set(k, [...(groups.get(k) ?? []), t])));
  const sorted = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], 'lt'));
  const sum = (ts: Task[]) => ({ n: ts.length, ve: ts.filter((t) => t.veluoja).length, plan: ts.reduce((s, t) => s + (t.planuota ?? 0), 0), fakt: ts.reduce((s, t) => s + t.faktas, 0), eur: ts.reduce((s, t) => s + (t.eur ?? 0), 0) });
  const tot = sum(rows);

  const people = [...new Set(all.flatMap((t) => t.atsakingi))].sort((a, b) => a.localeCompare(b, 'lt'));
  const projects = [...new Set(all.map((t) => t.projektas).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'lt'));
  const boards = [...new Set(all.map((t) => t.saltinis))];

  const head = ['Užduotis', 'Projektas', 'Atsakingi', 'Būsena', 'Terminas', 'Vėluoja', 'Prioritetas', 'Etapas', 'Komanda', 'Veiklos tipas', 'Lenta', 'Planuota val.', 'Faktas val.', ...(showEur ? ['Vertė EUR'] : [])];
  const csv = '﻿' + [head, ...rows.map((t) => [t.uzduotis, t.projektas, t.atsakingi.join(', '), t.statusas, t.terminas, t.veluoja ? 'Taip' : '', t.prioritetas, t.etapas, t.komanda, t.veiklos_tipas, t.saltinis, t.planuota ?? '', t.faktas, ...(showEur ? [t.eur ?? ''] : [])])].map((r) => r.map(csvCell).join(';')).join('\n');
  const cols = showEur ? 9 : 8;

  return (
    <>
      <div>
        <h1>Užduotys ir terminai</h1>
        <p className="muted">Visos užduotys iš Monday lentų (Prefab, Renovacija, Ketvirčio užduotys, Užklausos, Nuolatiniai darbai). Faktas – valandos iš Timesheets. Atnaujinama kas ~5 min.</p>
      </div>

      <form className="row noprint">
        <label>Rodyti<select name="f" defaultValue={f}>{Object.entries(FILTERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Grupuoti pagal<select name="g" defaultValue={g}>{Object.entries(GROUPS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Atsakingas<select name="zmogus" defaultValue={sp.zmogus ?? ''}><option value="">Visi</option>{people.map((n) => <option key={n}>{n}</option>)}</select></label>
        <label>Projektas<select name="projektas" defaultValue={sp.projektas ?? ''}><option value="">Visi</option>{projects.map((n) => <option key={n}>{n}</option>)}</select></label>
        <label>Lenta<select name="lenta" defaultValue={sp.lenta ?? ''}><option value="">Visos</option>{boards.map((n) => <option key={n}>{n}</option>)}</select></label>
        <label>Paieška<input name="q" defaultValue={sp.q ?? ''} placeholder="užduotis ar projektas" /></label>
        <button type="submit">Rodyti</button>
        <a className="badge" download={`uzduotys-${today}.csv`} href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}>Atsisiųsti Excel (CSV)</a>
      </form>

      <div className="kpis">
        <div className="card kpi"><span className="muted">Užduočių</span><span className="n">{tot.n}</span></div>
        <div className="card kpi"><span className="muted">Vėluoja</span><span className={`n ${tot.ve ? 'over' : ''}`}>{tot.ve}</span></div>
        <div className="card kpi"><span className="muted">Planuota, val.</span><span className="n">{fh(tot.plan)}</span></div>
        <div className="card kpi"><span className="muted">Faktas, val.</span><span className="n">{fh(tot.fakt)}</span></div>
        {showEur && <div className="card kpi"><span className="muted">Fakto vertė, EUR</span><span className="n">{fe(tot.eur)}</span></div>}
      </div>

      <div className="card tw">
        <table>
          <thead><tr><th>Užduotis</th><th>Projektas</th><th>Atsakingi</th><th>Būsena</th><th>Terminas</th><th>Lenta</th><th className="r">Plan. val.</th><th className="r">Fakt. val.</th>{showEur && <th className="r">EUR</th>}</tr></thead>
          <tbody>
            {sorted.length === 0 && <tr><td colSpan={cols} className="muted">Pagal pasirinktus filtrus užduočių nėra.</td></tr>}
            {sorted.map(([k, ts]) => {
              const s = sum(ts);
              return [
                g !== 'nera' && <tr key={`g-${k}`} className="grp"><td colSpan={6}><b>{GROUPS[g]}: {k}</b> <span className="muted">· {s.n} užd.{s.ve ? ` · vėluoja ${s.ve}` : ''}</span></td><td className="r"><b>{fh(s.plan)}</b></td><td className="r"><b>{fh(s.fakt)}</b></td>{showEur && <td className="r"><b>{fe(s.eur)}</b></td>}</tr>,
                ...ts.map((t) => (
                  <tr key={`${k}-${t.id}`}>
                    <td>{t.uzduotis}</td><td>{t.projektas || '—'}</td><td>{t.atsakingi.join(', ') || <span className="over">Reikia nurodyti</span>}</td>
                    <td>{t.statusas}</td><td className={t.veluoja ? 'over' : ''}>{t.terminas || '—'}</td><td className="muted">{t.saltinis}</td>
                    <td className="r">{fh(t.planuota)}</td><td className={`r ${t.planuota && t.faktas > t.planuota ? 'over' : ''}`}>{fh(t.faktas)}</td>{showEur && <td className="r">{fe(t.eur)}</td>}
                  </tr>
                )),
              ];
            })}
          </tbody>
        </table>
      </div>
      {g === 'atsakingas' && <p className="muted">Užduotis su keliais atsakingais rodoma prie kiekvieno, todėl grupių sumos gali būti didesnės už bendrą.</p>}
    </>
  );
}

import Link from 'next/link';
import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { AREAS, FREQS, PERIOD_LABEL, overdue, periodKey, today } from '@/lib/admin';
import { markDone, saveTask } from './actions';

type Task = { id: string; title: string; area: string; frequency: string; due_day: number | null; minutes: number | null; instructions: string | null; owner_note: string | null; active: boolean; sort: number };

function TaskForm({ t }: { t?: Task }) {
  return (
    <form action={saveTask} className="row" style={{ margin: '8px 0' }}>
      {t && <input type="hidden" name="id" value={t.id} />}
      <label>Darbas<input name="title" required defaultValue={t?.title} style={{ minWidth: 260 }} /></label>
      <label>Sritis<select name="area" defaultValue={t?.area ?? 'Biuras ir ūkis'}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select></label>
      <label>Kaip dažnai<select name="frequency" defaultValue={t?.frequency ?? 'Kas mėnesį'}>{FREQS.map((a) => <option key={a}>{a}</option>)}</select></label>
      <label>Iki dienos<input name="due_day" defaultValue={t?.due_day ?? ''} placeholder="mėn. d. / sav. d." style={{ width: 110 }} /></label>
      <label>Min.<input name="minutes" defaultValue={t?.minutes ?? ''} style={{ width: 60 }} /></label>
      <label style={{ flexBasis: '100%' }}>Kaip daryti<textarea name="instructions" rows={2} defaultValue={t?.instructions ?? ''} /></label>
      <label>Kas tvirtina / kam pranešti<input name="owner_note" defaultValue={t?.owner_note ?? ''} /></label>
      {t && <label>Būsena<select name="active" defaultValue={t.active ? 'on' : 'off'}><option value="on">Aktyvus</option><option value="off">Nebeatliekamas</option></select></label>}
      <button>{t ? 'Išsaugoti' : 'Pridėti darbą'}</button>
    </form>
  );
}

export default async function Administravimas() {
  await requirePage('/administravimas');
  const supabase = await createClient();
  const [{ data: tasks }, { data: done }, { count: newReq }, { count: urgentReq }] = await Promise.all([
    supabase.from('admin_tasks').select('*').order('sort'),
    supabase.from('admin_task_done').select('task_id,period,done_at,comment').order('done_at', { ascending: false }).limit(1000),
    supabase.from('service_requests').select('id', { count: 'exact', head: true }).eq('status', 'Nauja'),
    supabase.from('service_requests').select('id', { count: 'exact', head: true }).eq('urgent', true).in('status', ['Nauja', 'Priimta', 'Perduota']),
  ]);
  const all = (tasks ?? []) as Task[];
  const active = all.filter((t) => t.active);
  const doneSet = new Map((done ?? []).map((d) => [`${d.task_id}|${d.period}`, d]));
  const lastDone = new Map<string, string>();
  (done ?? []).forEach((d) => { if (!lastDone.has(d.task_id)) lastDone.set(d.task_id, d.done_at.slice(0, 10)); });
  const periodic = active.filter((t) => t.frequency !== 'Pagal poreikį');
  const todo = periodic.filter((t) => !doneSet.has(`${t.id}|${periodKey(t.frequency)}`));
  const minutesMonth = periodic.reduce((s, t) => s + (t.minutes ?? 0) * ({ 'Kasdien': 21, 'Kas savaitę': 4.3, 'Kas mėnesį': 1, 'Kas ketvirtį': 1 / 3, 'Kas metus': 1 / 12 }[t.frequency] ?? 0), 0);
  const noMin = periodic.filter((t) => t.minutes == null).length;

  return (
    <>
      <h1>Administravimas</h1>
      <p className="muted">Šiandien {today().iso}. Pažymėk darbą atliktą – jis vėl atsiras kitą laikotarpį.</p>

      <div className="kpis">
        <div className="card kpi"><span className="muted">Liko atlikti šį laikotarpį</span><span className="n">{todo.length}</span></div>
        <div className="card kpi"><span className="muted">Nauji prašymai</span><span className="n"><Link href="/administravimas/prasymai">{newReq ?? 0}</Link></span></div>
        <div className="card kpi"><span className="muted">Skubūs neuždaryti</span><span className={'n' + (urgentReq ? ' over' : '')}>{urgentReq ?? 0}</span></div>
        <div className="card kpi"><span className="muted">Nuolatiniai darbai, val. per mėn.</span><span className="n">{minutesMonth ? (minutesMonth / 60).toFixed(1).replace('.', ',') : '—'}</span>{noMin > 0 && <span className="muted">{noMin} darbams trukmė nenurodyta</span>}</div>
      </div>

      <div className="card">
        <h2>Ką reikia padaryti</h2>
        <div className="tw"><table>
          <thead><tr><th>Darbas</th><th>Sritis</th><th>Kaip dažnai</th><th>Terminas</th><th>Paskutinį kartą</th><th /></tr></thead>
          <tbody>
            {periodic.map((t) => {
              const p = periodKey(t.frequency)!;
              const d = doneSet.get(`${t.id}|${p}`);
              return (
                <tr key={t.id} style={d ? { opacity: 0.55 } : undefined}>
                  <td>{t.title}{t.instructions && <details className="inl"><summary>kaip daryti</summary><p className="muted" style={{ whiteSpace: 'pre-wrap' }}>{t.instructions}</p></details>}</td>
                  <td>{t.area}</td><td>{t.frequency}</td>
                  <td className={!d && overdue(t.frequency, t.due_day) ? 'over' : ''}>{t.due_day ? (t.frequency === 'Kas savaitę' ? ['', 'pirm.', 'antr.', 'treč.', 'ketv.', 'penkt.', 'šešt.', 'sekm.'][t.due_day] ?? '—' : `iki ${t.due_day} d.`) : '—'}</td>
                  <td>{lastDone.get(t.id) ?? '—'}</td>
                  <td><form action={markDone}><input type="hidden" name="task_id" value={t.id} /><input type="hidden" name="period" value={p} />
                    {d ? <><input type="hidden" name="undo" value="1" /><button className="ghost">✓ Atlikta {PERIOD_LABEL[t.frequency]}</button></> : <button>Atlikta</button>}
                  </form></td>
                </tr>
              );
            })}
            {!periodic.length && <tr><td colSpan={6} className="muted">Darbų dar nėra. Paleiskite SQL migraciją 0007 arba pridėkite darbą žemiau.</td></tr>}
          </tbody>
        </table></div>
      </div>

      <div className="card">
        <h2>Pagal poreikį</h2>
        <div className="tw"><table>
          <thead><tr><th>Darbas</th><th>Sritis</th><th>Kaip daryti</th></tr></thead>
          <tbody>{active.filter((t) => t.frequency === 'Pagal poreikį').map((t) => (
            <tr key={t.id}><td>{t.title}</td><td>{t.area}</td><td className="muted" style={{ whiteSpace: 'pre-wrap' }}>{t.instructions ?? 'Reikia aprašyti'}</td></tr>))}
          </tbody>
        </table></div>
      </div>

      <div className="card">
        <h2>Darbų sąrašo tvarkymas</h2>
        <p className="muted">Čia keičiami darbų aprašai, dažnis, terminai ir trukmė. Trukmė (min.) reikalinga, kad matytume, kiek valandų per mėnesį reikia administratoriui.</p>
        <TaskForm />
        {all.map((t) => (
          <details key={t.id} className="inl" style={{ borderTop: '1px solid var(--line)', padding: '6px 0' }}>
            <summary>{t.title}{!t.active && ' (nebeatliekamas)'} · {t.frequency}{t.minutes ? ` · ${t.minutes} min.` : ''}</summary>
            <TaskForm t={t} />
          </details>
        ))}
      </div>
    </>
  );
}

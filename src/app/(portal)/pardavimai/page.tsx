import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe, logAction } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { fe } from '@/lib/format';
import {
  loadDeals, mondayOf, salesAccess, STAGE_COLOR, todayLT, weekRange, weekSnapshot,
  type Deal, type Kryptis, type SalesTask, type Snapshot,
} from '@/lib/sales';
import { setSalesMember, toggleTask } from './actions';

const KRYPTIS: Record<Kryptis, string> = { nauja: 'Nauja statyba', reno: 'Renovacija' };
const md = (iso: string) => (iso ? iso.slice(5) : '');

export default async function Pardavimai({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await getMe();
  if (!me) redirect('/login');
  const acc = await salesAccess(me);
  if (!acc.see) redirect('/?be-teisiu=1');
  await logAction('view', '/pardavimai');
  const sp = await searchParams;

  const today = todayLT();
  const cur = mondayOf(today);
  const mon = sp.sav && /^\d{4}-\d{2}-\d{2}$/.test(sp.sav) ? mondayOf(sp.sav) : cur;
  const wk = weekRange(mon);
  const isCurrent = mon === cur;
  const k = (sp.k === 'nauja' || sp.k === 'reno' ? sp.k : 'visi') as Kryptis | 'visi';
  const who = sp.zmogus ?? '';

  let all: Deal[];
  try {
    all = await loadDeals();
  } catch (e) {
    return (<><h1>Pardavimai</h1><div className="notice">Nepavyko gauti duomenų iš Monday CRM. {(e as Error).message}</div></>);
  }
  const snapRes = await weekSnapshot(mon, all, isCurrent);
  const snap: Snapshot | null = snapRes && snapRes !== 'missing-table' ? snapRes : null;

  // Kas rodoma savaitės kortelėje: neatliktos užduotys + šią savaitę atliktos.
  const inWeek = (d: string) => !!d && d >= wk.from && d <= wk.to;
  const visible = (x: SalesTask) => (!x.done && (isCurrent || !x.createdAt || x.createdAt <= wk.to)) || inWeek(x.doneAt);
  const weekly = (x: SalesTask) => inWeek(x.doneAt) || (!x.done && !!x.due && x.due <= wk.to);
  const late = (x: SalesTask) => !x.done && !!x.due && x.due < (isCurrent ? today : wk.fri);

  const owners = [...new Set(all.flatMap((d) => d.owner.split(',').map((s) => s.trim())).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'lt'));
  const deals = all.filter((d) => (k === 'visi' || d.kryptis === k) && (!who || d.owner.includes(who) || d.tasks.some((x) => x.owner.includes(who))));

  const tasksAll = deals.flatMap((d) => d.tasks.filter(visible));
  const wTasks = tasksAll.filter(weekly);
  const wDone = wTasks.filter((x) => inWeek(x.doneAt)).length;
  const lateN = tasksAll.filter(late).length;
  const noSmart = tasksAll.filter((x) => !x.done && !x.doneWhen).length;
  const stageChange = (d: Deal) => {
    const s = snap?.data.deals[d.id];
    if (s && s.stage !== d.stage) return `${s.stage || '—'} → ${d.stage || '—'}`;
    if (!s && inWeek(d.stageChangedAt)) return `→ ${d.stage}`;
    return '';
  };
  const changes = deals.filter((d) => !d.general && stageChange(d)).length;
  const active = (d: Deal) => d.general || d.tasks.some(visible) || (d.stage !== 'Pristabdyta' && d.stage !== '');
  const mastas = deals.filter((d) => !d.general && active(d)).reduce((s, d) => s + (d.value ?? 0), 0);
  const pct = wTasks.length ? Math.round((wDone / wTasks.length) * 100) : 0;

  const qs = (o: Record<string, string>) => {
    const p = new URLSearchParams({ ...(mon !== cur ? { sav: mon } : {}), ...(k !== 'visi' ? { k } : {}), ...(who ? { zmogus: who } : {}), ...o });
    [...p.entries()].forEach(([key, v]) => { if (!v) p.delete(key); });
    const s = p.toString();
    return `/pardavimai${s ? `?${s}` : ''}`;
  };
  const back = qs({});

  const renderTask = (x: SalesTask) => (
    <li key={x.id} className={`sl-task ${x.done ? 'done' : ''}`}>
      {acc.edit ? (
        <form action={toggleTask}>
          <input type="hidden" name="id" value={x.id} /><input type="hidden" name="done" value={x.done ? '0' : '1'} /><input type="hidden" name="back" value={back} />
          <button className={`sl-box ${x.done ? 'on' : ''}`} title={x.done ? 'Pažymėti kaip neatliktą' : 'Pažymėti kaip atliktą'}>{x.done ? '✓' : ''}</button>
        </form>
      ) : <span className={`sl-box ${x.done ? 'on' : ''}`}>{x.done ? '✓' : ''}</span>}
      <div className="sl-tx">
        <div className="sl-what">{x.name}</div>
        {x.doneWhen ? <div className="sl-dod"><b>Padaryta, kai:</b> {x.doneWhen}</div> : !x.done && <div className="sl-dod sl-warn">Nėra „Padaryta, kai“ – užduotis ne pagal SMART</div>}
        <div className="sl-meta">
          {x.done ? <span className="sl-date ok">atlikta {md(x.doneAt)}</span>
            : x.due ? <span className={`sl-date ${late(x) ? 'late' : ''}`}>iki {md(x.due)}{late(x) ? ' · vėluoja' : ''}</span>
            : <span className="sl-date none">be termino</span>}
          {x.owner && <span className="muted">{x.owner}</span>}
        </div>
        {x.risk && !x.done && <div className="sl-risk">⚠ {x.risk}</div>}
      </div>
    </li>
  );

  const renderCard = (d: Deal) => {
    const ts = d.tasks.filter(visible).sort((a, b) => Number(a.done) - Number(b.done) || (a.due || '9999').localeCompare(b.due || '9999'));
    const w = ts.filter(weekly), wd = w.filter((x) => inWeek(x.doneAt)).length;
    const ch = stageChange(d);
    const col = STAGE_COLOR[d.stage] ?? '#c4c4c4';
    return (
      <section key={d.id} className="card sl-card">
        <div className="sl-head">
          <h3>{d.name}</h3>
          {w.length > 0 && <span className={`sl-prog ${wd === w.length ? 'full' : ''}`}>{wd}/{w.length}</span>}
        </div>
        <div className="sl-chips">
          {d.stage && <span className="sl-stage" style={{ background: `${col}33`, borderColor: col }}>{d.stage}</span>}
          <span className={`sl-chip ${d.value == null ? 'na' : ''}`}>{d.value == null ? 'Vertė: nežinoma' : fe(d.value)}</span>
          {d.area != null && <span className="sl-chip">{d.area.toLocaleString('lt-LT')} m²</span>}
          <span className={`sl-chip ${d.delivery ? '' : 'na'}`}>Gamyba: {d.delivery || 'nežinoma'}</span>
          {d.country && <span className="sl-chip">{d.country}</span>}
          {d.code && <span className="sl-chip">{d.code}</span>}
        </div>
        {(d.renoStage || ch) && (
          <div className="sl-sub">
            {d.renoStage && <span>Projekto stadija: <b>{d.renoStage}</b>{d.renoHealth ? ` · ${d.renoHealth}` : ''}</span>}
            {ch && <span className="sl-moved">Stadija šią savaitę: {ch}</span>}
          </div>
        )}
        {w.length > 0 && <div className="sl-bar"><div style={{ width: `${Math.round((wd / w.length) * 100)}%` }} /></div>}
        {ts.length ? <ul className="sl-list">{ts.map((x) => renderTask(x))}</ul> : <p className="muted">Atvirų užduočių nėra.</p>}
        <div className="sl-foot muted">{d.owner || 'Atsakingas nenurodytas'}</div>
      </section>
    );
  };

  const renderGeneral = (ds: Deal[]) => {
    const ts = ds.flatMap((d) => d.tasks.filter(visible));
    if (!ts.length) return null;
    return (
      <section className="card sl-general">
        <h3>Bendros užduotys</h3>
        <ul className="sl-list sl-gl">{ts.map((x) => renderTask(x))}</ul>
      </section>
    );
  };

  const renderSection = (kr: Kryptis) => {
    const ds = deals.filter((d) => d.kryptis === kr);
    if (!ds.length) return null;
    const gen = ds.filter((d) => d.general);
    const act = ds.filter((d) => !d.general && active(d)).sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
    const idle = ds.filter((d) => !d.general && !active(d));
    const sw = act.flatMap((d) => d.tasks.filter(visible).filter(weekly));
    const sd = sw.filter((x) => inWeek(x.doneAt)).length;
    return (
      <div className="sl-section">
        <h2>{KRYPTIS[kr]} <span className="muted">· {act.length} projektai · šią savaitę atlikta {sd}/{sw.length} · {fe(act.reduce((s, d) => s + (d.value ?? 0), 0))}</span></h2>
        {renderGeneral(gen)}
        <div className="sl-cols">{act.map((d) => renderCard(d))}</div>
        {idle.length > 0 && (
          <details className="inl"><summary>Pristabdyti, be atvirų užduočių ({idle.length})</summary>
            <table><tbody>{idle.map((d) => <tr key={d.id}><td>{d.name}</td><td>{d.stage || '—'}</td><td className="r">{d.value == null ? '—' : fe(d.value)}</td><td className="muted">{d.delivery || ''}</td></tr>)}</tbody></table>
          </details>
        )}
      </div>
    );
  };

  // Prieigos valdymas (tik savininkui).
  let accessPanel: React.ReactNode = null;
  if (me.role === 'owner') {
    const sb = await createClient();
    const [{ data: profs }, mem] = await Promise.all([
      sb.from('profiles').select('id,email,full_name,role,active').eq('active', true).order('full_name'),
      sb.from('sales_members').select('user_id'),
    ]);
    const ids = new Set((mem.data ?? []).map((m: { user_id: string }) => m.user_id));
    const others = (profs ?? []).filter((p: { role: string }) => !['owner', 'manager', 'shareholder'].includes(p.role));
    accessPanel = (
      <details className="card noprint" open={!!sp.prieiga}>
        <summary><b>Prieiga pardavimų vadybininkams</b> <span className="muted">· mato šį puslapį ir žymi užduotis</span></summary>
        {mem.error ? <p className="notice" style={{ marginTop: 10 }}>Paleiskite <code>supabase/migrations/0008_pardavimai.sql</code> Supabase SQL Editor – tada čia bus galima suteikti prieigą.</p> : (
          <table style={{ marginTop: 10 }}><tbody>
            {others.map((p: { id: string; email: string; full_name: string | null }) => (
              <tr key={p.id}><td>{p.full_name ?? p.email}</td><td className="muted">{p.email}</td>
                <td className="r"><form action={setSalesMember}><input type="hidden" name="user" value={p.id} />{ids.has(p.id) && <input type="hidden" name="remove" value="1" />}
                  <button className={ids.has(p.id) ? 'ghost' : ''} style={{ padding: '3px 10px' }}>{ids.has(p.id) ? 'Atimti prieigą' : 'Suteikti prieigą'}</button></form></td></tr>
            ))}
            {!others.length && <tr><td className="muted">Pakvieskite žmogų per „Vartotojai ir prieigos“, tada suteikite prieigą čia.</td></tr>}
          </tbody></table>
        )}
      </details>
    );
  }

  return (
    <>
      <div className="sl-top">
        <div>
          <h1>Pardavimai – savaitės užduotys</h1>
          <p className="muted">{mon} – {md(wk.to)} · Monday CRM (Deals) gyvai · varnelė įrašoma tiesiai į Monday</p>
        </div>
        <div className="sl-week noprint">
          <Link className="badge" href={qs({ sav: wk.prev })}>← Praėjusi</Link>
          {!isCurrent && <Link className="badge" href={qs({ sav: '' })}>Ši savaitė</Link>}
          <Link className="badge" href={qs({ sav: wk.next })}>Kita →</Link>
        </div>
      </div>

      {sp.klaida === 'teises' && <div className="notice">Neturite teisės žymėti užduočių.</div>}
      {snapRes === 'missing-table' && me.role === 'owner' && <div className="notice">Savaitės progresui (stadijų pokyčiams nuo pirmadienio) paleiskite <code>supabase/migrations/0008_pardavimai.sql</code> Supabase SQL Editor.</div>}

      <form className="row noprint">
        {mon !== cur && <input type="hidden" name="sav" value={mon} />}
        <label>Kryptis<select name="k" defaultValue={k}><option value="visi">Visos</option><option value="nauja">Nauja statyba</option><option value="reno">Renovacija</option></select></label>
        <label>Atsakingas<select name="zmogus" defaultValue={who}><option value="">Visi</option>{owners.map((n) => <option key={n}>{n}</option>)}</select></label>
        <button type="submit">Rodyti</button>
      </form>

      <div className="kpis">
        <div className="card kpi"><span className="muted">Savaitės užduotys</span><span className="n">{wTasks.length}</span></div>
        <div className="card kpi"><span className="muted">Atlikta šią savaitę</span><span className="n">{wDone} <small className="muted">({pct}%)</small></span><div className="sl-bar"><div style={{ width: `${pct}%` }} /></div></div>
        <div className="card kpi"><span className="muted">Vėluoja</span><span className={`n ${lateN ? 'over' : ''}`}>{lateN}</span></div>
        <div className="card kpi"><span className="muted">Stadijų pokyčiai</span><span className="n">{changes}</span></div>
        <div className="card kpi"><span className="muted">Mastas (aktyvūs)</span><span className="n" style={{ fontSize: 22 }}>{fe(mastas)}</span></div>
        <div className="card kpi"><span className="muted">Užduotys be SMART</span><span className={`n ${noSmart ? 'over' : ''}`}>{noSmart}</span></div>
      </div>
      {snap && <p className="muted">Savaitės pradžios būsena užfiksuota {new Date(snap.taken_at).toLocaleString('lt-LT', { timeZone: 'Europe/Vilnius' })} – su ja lyginamos stadijos.</p>}

      {(k === 'visi' || k === 'nauja') && renderSection('nauja')}
      {(k === 'visi' || k === 'reno') && renderSection('reno')}

      {accessPanel}
    </>
  );
}

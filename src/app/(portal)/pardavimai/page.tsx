import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe, logAction } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { fe } from '@/lib/format';
import {
  loadDeals, mondayOf, salesAccess, STAGE_COLOR, TASK_STATUS, todayLT, weekRange, weekSnapshot,
  type Deal, type Kryptis, type SalesTask, type Snapshot,
} from '@/lib/sales';
import { addNote, addTask, setSalesMember, toggleTask, updateTaskAll } from './actions';
import { people, type Person } from '@/lib/timesheet';
import PrintButton from '@/components/PrintButton';

const KRYPTIS: Record<Kryptis, string> = { nauja: 'Nauja statyba', reno: 'Renovacija' };
const md = (iso: string) => (iso ? iso.slice(5) : '');
const eur = (v: number) => `${Math.round(v).toLocaleString('lt-LT')} €`;
const ST_CLASS: Record<string, string> = { 'Working on it': 'run', Stuck: 'stuck', Done: 'ok' };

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
  const view = sp.v === 'ataskaita' ? 'ataskaita' : 'planas';

  let all: Deal[];
  try {
    all = await loadDeals();
  } catch (e) {
    return (<><h1>Pardavimai</h1><div className="notice">Nepavyko gauti duomenų iš Monday CRM. {(e as Error).message}</div></>);
  }
  const snapRes = await weekSnapshot(mon, all, isCurrent);
  let ppl: Person[] = [];
  if (acc.edit) { try { ppl = await people(); } catch { ppl = []; } }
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
  const repDeals = deals.filter((d) => !d.general && active(d));
  const repAll = repDeals.length, repDone = repDeals.filter((d) => d.notes.some((x) => x.weekly && inWeek(x.at))).length;
  const pct = wTasks.length ? Math.round((wDone / wTasks.length) * 100) : 0;

  const qs = (o: Record<string, string>) => {
    const p = new URLSearchParams({ ...(mon !== cur ? { sav: mon } : {}), ...(k !== 'visi' ? { k } : {}), ...(who ? { zmogus: who } : {}), ...(view !== 'planas' ? { v: view } : {}), ...o });
    [...p.entries()].forEach(([key, v]) => { if (!v) p.delete(key); });
    const s = p.toString();
    return `/pardavimai${s ? `?${s}` : ''}`;
  };
  const back = qs({});

  const backFor = (o: string, t2 = '') => qs({ o, t: t2 });
  const ownerDefault = (d: Deal) => ppl.find((p) => d.owner && (d.owner.toLowerCase().includes(p.email.toLowerCase()) || d.owner.includes(p.name)))?.id ?? '';
  const missingOf = (x: SalesTask) => [!x.doneWhen && 'rezultatas', !x.due && 'terminas', !x.owner && 'atsakingas'].filter(Boolean) as string[];

  // Viena užduotis: eilutė (varnelė + pavadinimas + terminas), paspaudus – detalės ir viena forma.
  const renderTask = (x: SalesTask, dealId: string) => {
    const miss = x.done ? [] : missingOf(x);
    return (
      <li key={x.id} className={`sl-task ${x.done ? 'done' : ''}`}>
        {acc.edit ? (
          <form action={toggleTask}>
            <input type="hidden" name="id" value={x.id} /><input type="hidden" name="done" value={x.done ? '0' : '1'} /><input type="hidden" name="back" value={backFor(dealId)} />
            <button className={`sl-box ${x.done ? 'on' : ''}`} title={x.done ? 'Pažymėti kaip neatliktą' : 'Pažymėti kaip atliktą'}>{x.done ? '✓' : ''}</button>
          </form>
        ) : <span className={`sl-box ${x.done ? 'on' : ''}`}>{x.done ? '✓' : ''}</span>}
        <details className="sl-td" open={sp.t === x.id}>
          <summary>
            <span className="sl-what">{x.name}</span>
            <span className="sl-meta">
              {x.done ? <span className="sl-date ok">atlikta {md(x.doneAt)}</span>
                : x.due ? <span className={`sl-date ${late(x) ? 'late' : ''}`}>{late(x) ? 'vėluoja · ' : ''}iki {md(x.due)}</span>
                : <span className="sl-date none">be termino</span>}
              {!x.done && x.status && <span className={`sl-st ${ST_CLASS[x.status] ?? ''}`}>{TASK_STATUS[x.status] ?? x.status}</span>}
              {x.comments.length > 0 && <span className="sl-ic" title="Komentarai">💬 {x.comments.length}</span>}
              {miss.length > 0 && <span className="sl-ic warn" title={`Trūksta: ${miss.join(', ')}`}>!</span>}
            </span>
          </summary>
          <div className="sl-tbody">
            <dl className="sl-dl">
              <dt>Padaryta, kai</dt><dd>{x.doneWhen || <span className="sl-miss">neįrašyta</span>}</dd>
              <dt>Atsakingas</dt><dd>{x.owner || <span className="sl-miss">nenurodytas</span>}</dd>
              {x.risk && <><dt>Rizika</dt><dd className="sl-riskt">{x.risk}</dd></>}
            </dl>
            {x.comments.length > 0 && (
              <div className="sl-cmts">{x.comments.slice(0, 3).map((c) => <div key={c.id} className="sl-cmt"><span className="muted">{md(c.at)} · {c.author}</span><br />{c.text}</div>)}</div>
            )}
            {acc.edit && (
              <form action={updateTaskAll} className="sl-form sl-tform">
                <input type="hidden" name="id" value={x.id} /><input type="hidden" name="back" value={backFor(dealId, x.id)} />
                <input type="hidden" name="o_name" value={x.name} /><input type="hidden" name="o_doneWhen" value={x.doneWhen} /><input type="hidden" name="o_due" value={x.due} />
                <input type="hidden" name="o_owner" value={x.ownerIds[0] ?? ''} /><input type="hidden" name="o_risk" value={x.risk} /><input type="hidden" name="o_status" value={x.status} />
                <div className="sl-frow">
                  <label>Būsena<select name="status" defaultValue={x.status}>
                    <option value="">Nepradėta</option><option value="Working on it">Vykdoma</option><option value="Stuck">Stringa / nepavyko</option><option value="Done">Atlikta</option>
                  </select></label>
                  <label>Terminas<input type="date" name="due" defaultValue={x.due} /></label>
                </div>
                <label>Komentaras<textarea name="comment" rows={2} placeholder="pvz. Klientas neatsakė, perskambinsiu 12-17" /></label>
                <details className="sl-more"><summary>Keisti užduoties tekstą, rezultatą, atsakingą</summary>
                  <label>Užduotis<input name="name" defaultValue={x.name} /></label>
                  <label>Padaryta, kai<input name="doneWhen" defaultValue={x.doneWhen} placeholder="ką galėsime parodyti: laiškas, dokumentas, CRM įrašas" /></label>
                  <label>Atsakingas<select name="owner" defaultValue={x.ownerIds[0] ?? ''}><option value="">—</option>{ppl.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
                  <label>Rizika / priklausomybė<input name="risk" defaultValue={x.risk} /></label>
                </details>
                <button>Išsaugoti</button>
              </form>
            )}
          </div>
        </details>
      </li>
    );
  };

  const renderNewTask = (d: Deal) => acc.edit && (
    <details className="sl-new noprint" open={sp.nauja === d.id}>
      <summary>+ Nauja užduotis</summary>
      <form action={addTask} className="sl-form">
        <input type="hidden" name="id" value={d.id} /><input type="hidden" name="back" value={backFor(d.id)} />
        <label>Ką tiksliai padaryti<input name="name" required placeholder="veiksmas + objektas, pvz. Išsiųsti KP v2 klientui" /></label>
        <label>Padaryta, kai<input name="doneWhen" placeholder="pvz. KP išsiųstas, CRM įrašyta data" /></label>
        <div className="sl-frow">
          <label>Terminas<input type="date" name="due" defaultValue={wk.fri} /></label>
          <label>Atsakingas<select name="owner" defaultValue={ownerDefault(d)}><option value="">—</option>{ppl.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        </div>
        <button>Pridėti</button>
      </form>
    </details>
  );

  const renderNotes = (d: Deal) => (
    <details className="sl-new noprint">
      <summary>Pastabos apie projektą{d.notes.length ? ` (${d.notes.length})` : ''}</summary>
      {d.notes.slice(0, 4).map((x) => <div key={x.id} className={`sl-cmt ${x.weekly ? 'wk' : ''}`}><span className="muted">{md(x.at)} · {x.author}</span><br />{x.text}</div>)}
      {acc.edit && (
        <form action={addNote} className="sl-form">
          <input type="hidden" name="id" value={d.id} /><input type="hidden" name="back" value={backFor(d.id)} /><input type="hidden" name="sav" value={mon} />
          <textarea name="text" rows={2} required placeholder="Kas įvyko, ką sutarėme, kitas žingsnis" />
          <div className="sl-frow">
            <select name="kind" defaultValue="pastaba"><option value="pastaba">Pastaba</option><option value="savaites">Savaitės ataskaita</option></select>
            <button>Įrašyti</button>
          </div>
        </form>
      )}
    </details>
  );

  // Projekto kortelė: suskleista – tik santrauka; išskleista – užduotys.
  const renderCard = (d: Deal) => {
    const ts = d.tasks.filter(visible).sort((a, b) => Number(a.done) - Number(b.done) || (a.due || '9999').localeCompare(b.due || '9999'));
    const w = ts.filter(weekly), wd = w.filter((x) => inWeek(x.doneAt)).length;
    const open = ts.filter((x) => !x.done), lt = open.filter(late).length, stuck = open.filter((x) => x.status === 'Stuck').length;
    const nextDue = open.map((x) => x.due).filter(Boolean).sort()[0];
    const ch = stageChange(d);
    const col = STAGE_COLOR[d.stage] ?? '#c4c4c4';
    return (
      <details key={d.id} className="card sl-card" open={sp.o === d.id || sp.atverti === '1'}>
        <summary className="sl-sum">
          <div className="sl-head">
            <h3>{d.name}</h3>
            <span className={`sl-prog ${w.length && wd === w.length ? 'full' : ''}`}>{w.length ? `${wd}/${w.length}` : '–'}</span>
          </div>
          <div className="sl-chips">
            {d.stage && <span className="sl-stage" style={{ background: `${col}33`, borderColor: col }}>{d.stage}</span>}
            <span className={`sl-chip ${d.value == null ? 'na' : ''}`}>{d.value == null ? 'vertė ?' : eur(d.value)}</span>
            <span className={`sl-chip ${d.delivery ? '' : 'na'}`}>gamyba {d.delivery || '?'}</span>
          </div>
          <div className="sl-bar"><div style={{ width: `${w.length ? Math.round((wd / w.length) * 100) : 0}%` }} /></div>
          <div className="sl-line">
            <span>{open.length} užd.</span>
            {lt > 0 && <span className="over">{lt} vėluoja</span>}
            {stuck > 0 && <span className="over">{stuck} stringa</span>}
            {nextDue && <span className="muted">artimiausias {md(nextDue)}</span>}
            {ch && <span className="sl-moved">{ch}</span>}
          </div>
        </summary>
        <div className="sl-body">
          {(d.renoStage || d.country || d.code || d.area != null) && (
            <div className="sl-sub">{[d.renoStage && `Projekto stadija: ${d.renoStage}${d.renoHealth ? ` · ${d.renoHealth}` : ''}`, d.country, d.code, d.area != null && `${d.area.toLocaleString('lt-LT')} m²`].filter(Boolean).join(' · ')}</div>
          )}
          {ts.length ? <ul className="sl-list">{ts.map((x) => renderTask(x, d.id))}</ul> : <p className="muted">Atvirų užduočių nėra.</p>}
          <div className="sl-actions">{renderNewTask(d)}{renderNotes(d)}</div>
          <div className="sl-foot muted">{d.owner || 'Atsakingas nenurodytas'}</div>
        </div>
      </details>
    );
  };

  const renderGeneral = (ds: Deal[]) => {
    const items = ds.filter((d) => d.tasks.some(visible));
    if (!items.length) return null;
    return (
      <details className="card sl-general" open={items.some((d) => sp.o === d.id)}>
        <summary className="sl-sum"><h3>Bendros užduotys <span className="muted">· {items.reduce((n, d) => n + d.tasks.filter((x) => !x.done && visible(x)).length, 0)} atviros</span></h3></summary>
        <ul className="sl-list sl-gl">{items.flatMap((d) => d.tasks.filter(visible).map((x) => renderTask(x, d.id)))}</ul>
      </details>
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
        <div className="sl-grid">{act.map((d) => renderCard(d))}</div>
        {idle.length > 0 && (
          <details className="inl"><summary>Pristabdyti, be atvirų užduočių ({idle.length})</summary>
            <table><tbody>{idle.map((d) => <tr key={d.id}><td>{d.name}</td><td>{d.stage || '—'}</td><td className="r">{d.value == null ? '—' : fe(d.value)}</td><td className="muted">{d.delivery || ''}</td></tr>)}</tbody></table>
          </details>
        )}
      </div>
    );
  };


  // Penktadienio ataskaita: vienas objektas – viena eilutė.
  const weeklyNote = (d: Deal) => d.notes.find((x) => x.weekly && inWeek(x.at));
  const renderReport = (kr: Kryptis) => {
    const ds = deals.filter((d) => d.kryptis === kr && (d.general || active(d)));
    if (!ds.length) return null;
    const rows = ds.sort((a, b) => Number(b.general) - Number(a.general) || (b.value ?? 0) - (a.value ?? 0));
    return (
      <div className="card tw">
        <h2>{KRYPTIS[kr]}</h2>
        <table className="sl-rep">
          <thead><tr><th>Objektas</th><th>Atlikta šią savaitę</th><th>Neatlikta (terminas iki {md(wk.fri)})</th><th>Kitas žingsnis</th><th>Savaitės ataskaita</th></tr></thead>
          <tbody>{rows.map((d) => {
            const ts = d.tasks;
            const done = ts.filter((x) => inWeek(x.doneAt));
            const open = ts.filter((x) => !x.done && !!x.due && x.due <= wk.fri);
            const next = ts.filter((x) => !x.done && (!x.due || x.due > wk.fri)).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'))[0];
            const ch = stageChange(d), wn = weeklyNote(d);
            return (
              <tr key={d.id}>
                <td><b>{d.general ? `Bendros: ${d.name}` : d.name}</b>{!d.general && <div className="muted">{d.stage || '—'}{d.value != null ? ` · ${fe(d.value)}` : ''}{ch && <span className="sl-moved"> · {ch}</span>}</div>}</td>
                <td>{done.length ? <ul className="sl-ul">{done.map((x) => <li key={x.id}>✓ {x.name}</li>)}</ul> : <span className="muted">—</span>}</td>
                <td>{open.length ? <ul className="sl-ul over">{open.map((x) => <li key={x.id}>{x.name} <span className="muted">({md(x.due)})</span></li>)}</ul> : <span className="muted">—</span>}</td>
                <td>{next ? <>{next.name}{next.due && <span className="muted"> ({md(next.due)})</span>}</> : <span className="muted">—</span>}</td>
                <td>{wn ? <span>{wn.text.replace(/^Savaitės ataskaita \([^)]*\):\s*/, '')} <span className="muted">– {wn.author}</span></span>
                  : acc.edit && !d.general ? (
                    <form action={addNote} className="sl-form noprint">
                      <input type="hidden" name="id" value={d.id} /><input type="hidden" name="back" value={back} /><input type="hidden" name="sav" value={mon} /><input type="hidden" name="kind" value="savaites" />
                      <textarea name="text" rows={2} required placeholder="Kas pajudėjo, kas stringa, kitas žingsnis" />
                      <button className="ghost">Įrašyti</button>
                    </form>
                  ) : <span className="over">neparašyta</span>}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
    );
  };

  // Prieigos valdymas (tik savininkui).
  let accessPanel: React.ReactNode = null;
  if (me.role === 'owner') {
    const sb = await createClient();
    const [{ data: profs }, mem] = await Promise.all([
      sb.from('profiles').select('id,email,full_name,role,active').eq('active', true).order('full_name'),
      sb.from('sales_members').select('user_id,only_sales'),
    ]);
    const mm = new Map((mem.data ?? []).map((m: { user_id: string; only_sales: boolean }) => [m.user_id, m.only_sales]));
    const others = (profs ?? []).filter((p: { role: string }) => !['owner', 'manager', 'shareholder'].includes(p.role));
    accessPanel = (
      <details className="card noprint" open={!!sp.prieiga}>
        <summary><b>Prieiga pardavimų vadybininkams</b> <span className="muted">· mato šį puslapį ir žymi užduotis</span></summary>
        {mem.error ? <p className="notice" style={{ marginTop: 10 }}>Paleiskite <code>supabase/migrations/0008_pardavimai.sql</code> Supabase SQL Editor – tada čia bus galima suteikti prieigą.</p> : (
          <table style={{ marginTop: 10 }}><tbody>
            {others.map((p: { id: string; email: string; full_name: string | null }) => {
              const has = mm.has(p.id), only = mm.get(p.id);
              return (
                <tr key={p.id}><td>{p.full_name ?? p.email}</td><td className="muted">{p.email}</td>
                  <td>{has ? (only ? 'Mato tik Pardavimus' : 'Pardavimai + kitos skiltys pagal rolę') : <span className="muted">Prieigos nėra</span>}</td>
                  <td className="r" style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                    {has && <form action={setSalesMember}><input type="hidden" name="user" value={p.id} /><input type="hidden" name="only" value={only ? '0' : '1'} />
                      <button className="ghost" style={{ padding: '3px 10px' }}>{only ? 'Leisti ir kitas skiltis' : 'Tik Pardavimai'}</button></form>}
                    <form action={setSalesMember}><input type="hidden" name="user" value={p.id} />{has && <input type="hidden" name="remove" value="1" />}
                      <button className={has ? 'ghost' : ''} style={{ padding: '3px 10px' }}>{has ? 'Atimti prieigą' : 'Suteikti prieigą'}</button></form>
                  </td></tr>
              );
            })}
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
          <h1>{view === 'ataskaita' ? 'Pardavimai – savaitės ataskaita' : 'Pardavimai – savaitės užduotys'}</h1>
          <p className="muted">{mon} – {md(wk.to)} · Monday CRM (Deals) gyvai · varnelė įrašoma tiesiai į Monday</p>
        </div>
        <div className="sl-week noprint">
          <Link className={`badge ${view === 'planas' ? 'live' : ''}`} href={qs({ v: '' })}>Pirmadienio planas</Link>
          <Link className={`badge ${view === 'ataskaita' ? 'live' : ''}`} href={qs({ v: 'ataskaita' })}>Penktadienio ataskaita</Link>
          {view === 'ataskaita' && <PrintButton />}
          <Link className="badge" href={qs({ sav: wk.prev })}>← Praėjusi</Link>
          {!isCurrent && <Link className="badge" href={qs({ sav: '' })}>Ši savaitė</Link>}
          <Link className="badge" href={qs({ sav: wk.next })}>Kita →</Link>
        </div>
      </div>

      {sp.klaida === 'teises' && <div className="notice">Neturite teisės žymėti užduočių.</div>}
      {snapRes === 'missing-table' && me.role === 'owner' && <div className="notice">Savaitės progresui (stadijų pokyčiams nuo pirmadienio) paleiskite <code>supabase/migrations/0008_pardavimai.sql</code> Supabase SQL Editor.</div>}

      <form className="row noprint">
        {mon !== cur && <input type="hidden" name="sav" value={mon} />}
        {view !== 'planas' && <input type="hidden" name="v" value={view} />}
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
        <div className="card kpi"><span className="muted">Savaitės ataskaitos</span><span className="n">{repDone}/{repAll}</span></div>
        <div className="card kpi"><span className="muted">Užduotys be SMART</span><span className={`n ${noSmart ? 'over' : ''}`}>{noSmart}</span></div>
      </div>
      {snap && <p className="muted">Savaitės pradžios būsena užfiksuota {new Date(snap.taken_at).toLocaleString('lt-LT', { timeZone: 'Europe/Vilnius' })} – su ja lyginamos stadijos.</p>}

      {view === 'planas' ? <>
        {(k === 'visi' || k === 'nauja') && renderSection('nauja')}
        {(k === 'visi' || k === 'reno') && renderSection('reno')}
      </> : <>
        {(k === 'visi' || k === 'nauja') && renderReport('nauja')}
        {(k === 'visi' || k === 'reno') && renderReport('reno')}
      </>}

      {accessPanel}
    </>
  );
}

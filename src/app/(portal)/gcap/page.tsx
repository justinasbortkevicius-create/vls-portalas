import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { ingest } from './actions';
import { FileLink } from './FileLink';
import { PlanView } from './PlanView';
import { reviewUpload } from './reviewActions';
import { PEOPLE } from './people';
import { GcapChat } from './GcapChat';
import { ClaimsView } from './ClaimsView';

type Mark = 'y' | 'p' | 'n' | 'x';
type Project = {
  id: string; name: string; code: string; phase: number; phaseNote: string;
  matrix: Mark[]; matrixNote: string[]; uploaded: string[]; missing: string[]; watch: string[];
};
type State = {
  headline: string; lead: string; nextCheck?: string;
  kpis: { label: string; value: string }[];
  phases: string[]; cols: string[]; projects: Project[];
  team: { who: string; role: string; look: string }[];
  questions: string[];
  changes: { el: string; offer: string; now: string; src: string }[];
  docs: { t: string; u: string }[];
};
type Upload = { id: number; project: string; folder: string; uploaded_at: string; uploader: string | null; files: number; examples: string | null; summary: string | null; audience: string | null;
  assignee?: string | null; due?: string | null; category?: string | null; status?: string | null; review_note?: string | null; reviewed_at?: string | null; reviewer?: string | null };
const ST: Record<string, string> = { laukia: 'Laukia peržiūros', perziureta: '✓ Peržiūrėta', veiksmas: '✓ Peržiūrėta – reikia veiksmo', info: '✓ Tik informacijai' };
const ymd = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Vilnius' });
type Check = { id: number; checked_at: string; new_items: number; summary: string | null; ok: boolean };

const dt = new Intl.DateTimeFormat('lt-LT', { timeZone: 'Europe/Vilnius', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const when = (s: string) => dt.format(new Date(s));
const MARK: Record<Mark, string> = { y: 'Yra', p: 'Dalinai', n: 'Nėra', x: '—' };
const SAGAX: Record<string, string> = {
  VOLK: 'https://sagax.feps.info/planung/a1451e8e-6e04-4ea8-b85a-074f551e73c3?tab=dokumente',
  ALT: 'https://sagax.feps.info/planung/2f68065c-b970-46e3-8fa2-d222737430a3?tab=dokumente',
  NIEN: 'https://sagax.feps.info/planung/8fb68b46-fd35-4867-9a52-d0167bef7525?tab=dokumente',
  BASIS: 'https://sagax.feps.info/planung/ca6a44b1-7682-49f4-8084-67f76062f763?tab=dokumente',
};
const day = new Intl.DateTimeFormat('lt-LT', { timeZone: 'Europe/Vilnius', year: 'numeric', month: '2-digit', day: '2-digit' });
const isToday = (s: string) => day.format(new Date(s)) === day.format(new Date());

export default async function Gcap({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requirePage('/gcap');
  const sp = await searchParams;
  const sb = await createClient();
  const [{ data: st, error: se }, { data: up }, { data: ch }] = await Promise.all([
    sb.from('gcap_state').select('data,updated_at').eq('id', 1).maybeSingle(),
    sb.from('gcap_uploads').select('*').order('uploaded_at', { ascending: false }).limit(150),
    sb.from('gcap_checks').select('*').order('checked_at', { ascending: false }).limit(12),
  ]);
  const s = (st?.data ?? null) as State | null;
  const uploads = (up ?? []) as Upload[];
  const checks = (ch ?? []) as Check[];
  const obj = sp.obj ?? '';
  const names = new Map((s?.projects ?? []).map((p) => [p.id, p.name]));
  const who = sp.who ?? '';
  const open = (u: Upload) => (u.status ?? 'laukia') === 'laukia' && !!u.assignee;
  const todayYmd = ymd.format(new Date());
  const late = (u: Upload) => open(u) && !!u.due && u.due < todayYmd;
  const shown = uploads.filter((u) => (!obj || u.project === obj) && (!who || (who === 'atviri' ? open(u) : u.assignee === who)));
  const qs = (o: Record<string, string>) => '/gcap?' + new URLSearchParams(Object.entries({ obj, who, ...o }).filter(([, v]) => v)).toString() + '#ikelimai';
  const lastCheck = checks[0];
  const today = uploads.filter((u) => isToday(u.uploaded_at));

  return (
    <>
      {process.env.ANTHROPIC_API_KEY && <GcapChat />}
      <div>
        <h1>G-CAP Inland</h1>
        <p className="muted">
          SAGAX (FEPS) būklė pagal objektus ir LPH.
        </p>
      </div>
      <div className="row gc-filter gc-tabs">
        <a className={!sp.view ? 'on' : ''} href="/gcap">SAGAX būklė</a>
        <a className={sp.view === 'planas' ? 'on' : ''} href="/gcap?view=planas">Darbų planas ir grafikas</a>
        <a className={sp.view === 'nachtrag' ? 'on' : ''} href="/gcap?view=nachtrag">Pakeitimai ir Nachtrag</a>
      </div>
      {sp.view === 'nachtrag' ? <ClaimsView isOwner={me.role === 'owner'} sp={sp} /> : sp.view === 'planas' ? <PlanView isOwner={me.role === 'owner'} sp={sp} /> : (<>
      <div className={`card gc-check ${lastCheck && !lastCheck.ok ? 'bad' : ''}`}>
        <div><span className="muted">Paskutinis SAGAX tikrinimas</span><b>{lastCheck ? when(lastCheck.checked_at) : '—'}</b></div>
        <div><span className="muted">Rezultatas</span><b>{!lastCheck ? '—' : lastCheck.ok ? `${lastCheck.new_items} nauj. įkėlimų` : 'Nepavyko'}</b></div>
        <div><span className="muted">Šiandien nauja</span><b className={today.length ? 'gc-red' : ''}>{today.length} įkėlim.</b></div>
        <div><span className="muted">Tikrinama</span><b>Kas valandą, d. d. 7:40–17:40</b></div>
        {lastCheck?.summary && <p className="gc-small">{lastCheck.summary}</p>}
      </div>
      {se && <div className="notice">G-CAP lentelės dar nesukurtos duomenų bazėje (reikia paleisti supabase/migrations/0009_gcap.sql). {se.message}</div>}
      {sp.ikelta && <div className="notice">Duomenys įkelti.</div>}
      {sp.klaida && <div className="notice">Klaida: {sp.klaida}</div>}
      {!s && !se && <div className="notice">Duomenų dar nėra. Juos įkelia savininkas arba automatinis SAGAX tikrinimas.</div>}

      {s && (
        <>
          <div className="card gc-lead">
            <h2>{s.headline}</h2>
            <p>{s.lead}</p>
          </div>

          <div className="kpis">
            {s.kpis.map((k) => (
              <div key={k.label} className="card kpi"><span className="muted">{k.label}</span><span className="n">{k.value}</span></div>
            ))}
          </div>

          <h2>Kur kiekvienas objektas dabar</h2>
          <p className="muted">Fazė pagal SAGAX dokumentus ir Design Freeze paketo punktai pagal Annex „Design Handover“ §2.</p>
          <div className="card tw">
            <table className="gc-mx">
              <thead><tr><th>Objektas</th><th>Fazė</th>{s.cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>
                {s.projects.map((p) => (
                  <tr key={p.id}>
                    <td><b>{p.name}</b><br /><span className="muted">{p.code}</span></td>
                    <td>
                      <div className="gc-ph">{s.phases.map((ph, i) => <span key={ph} className={i <= p.phase ? 'on' : ''} title={ph} />)}</div>
                      <span className="gc-small">{p.phaseNote}</span>
                    </td>
                    {p.matrix.map((m, i) => (
                      <td key={i} className={`gc-c gc-${m}`}><b>{MARK[m]}</b><span className="gc-small">{p.matrixNote[i]}</span></td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted gc-small">Fazės: {s.phases.join(' → ')}</p>
          </div>

          <h2>Objektai</h2>
          <div className="gc-grid">
            {s.projects.map((p) => (
              <div key={p.id} className="card gc-obj">
                <h3>{p.name} <span className="muted">{p.code}</span></h3>
                <p className="gc-phase">{p.phaseNote}</p>
                {(() => {
                  const t = today.filter((u) => u.project === p.id && (u.status ?? 'laukia') !== 'info');
                  const info = today.filter((u) => u.project === p.id && u.status === 'info').length;
                  if (!t.length && !info) return null;
                  return (
                    <div className="gc-todaybox">
                      <h4><span className="gc-new">NEW</span> šiandien</h4>
                      <ul className="gc-today">{t.slice(0, 6).map((u) => (
                        <li key={u.id}>
                          <b>{u.category ?? u.folder.split('/').pop()}</b>
                          {u.assignee && <span className="muted"> · {u.assignee}</span>}
                          {u.summary && <span className="gc-sum">{u.summary.split(/(?<=\.)\s/)[0]}</span>}
                        </li>
                      ))}</ul>
                      <p className="gc-small">
                        {t.length > 6 && <>+{t.length - 6} daugiau · </>}
                        {info > 0 && <>{info} tik informacijai · </>}
                        <a href={`/gcap?obj=${p.id}#ikelimai`}>Visi šiandienos įkėlimai →</a>
                      </p>
                    </div>
                  );
                })()}
                <h4>Įkelta</h4><ul>{p.uploaded.map((x) => <li key={x}>{x}</li>)}</ul>
                <h4>Trūksta iki Design Freeze</h4><ul className="gc-miss">{p.missing.map((x) => <li key={x}>{x}</li>)}</ul>
                <h4>Mums svarbu</h4><ul>{p.watch.map((x) => <li key={x}>{x}</li>)}</ul>
                <a href={`/gcap?obj=${p.id}#ikelimai`}>Šio objekto įkėlimai →</a>
                {SAGAX[p.id] && <> · <a href={SAGAX[p.id]} target="_blank" rel="noreferrer">Atidaryti SAGAX ↗</a></>}
              </div>
            ))}
          </div>
        </>
      )}

      <h2 id="ikelimai">Naujausi SAGAX įkėlimai</h2>
      <div className="row gc-filter">
        <a className={!obj ? 'on' : ''} href="/gcap#ikelimai">Visi</a>
        {[...names].map(([id, n]) => <a key={id} className={obj === id ? 'on' : ''} href={`/gcap?obj=${id}#ikelimai`}>{n}</a>)}
      </div>
      <div className="row gc-filter">
        <span className="muted gc-small">Atsakingas:</span>
        <a className={!who ? 'on' : ''} href={qs({ who: '' })}>Visi</a>
        <a className={who === 'atviri' ? 'on' : ''} href={qs({ who: 'atviri' })}>Neperžiūrėti ({uploads.filter(open).length})</a>
        {PEOPLE.map((n) => {
          const o = uploads.filter((u) => u.assignee === n && open(u)).length;
          const l = uploads.filter((u) => u.assignee === n && late(u)).length;
          return <a key={n} className={who === n ? 'on' : ''} href={qs({ who: n })}>{n}{o ? ` · ${o}` : ''}{l ? <b className="gc-red"> ({l} vėl.)</b> : null}</a>;
        })}
      </div>
      <div className="card tw">
        {shown.length === 0 ? <p className="muted">Įkėlimų nėra.</p> : (
          <table className="stack">
            <thead><tr><th>Įkelta</th><th>Objektas</th><th>Aplankas</th><th className="r">Failų</th><th>Kas įkelta</th><th>Ką keičia / kam</th><th>Atsakingas · CHECK</th></tr></thead>
            <tbody>
              {shown.map((u) => (
                <tr key={u.id} className={isToday(u.uploaded_at) ? 'gc-today-row' : ''}>
                  <td>{isToday(u.uploaded_at) && <span className="gc-new">NEW</span>} {when(u.uploaded_at)}<br /><span className="muted gc-small">{u.uploader}</span></td>
                  <td>{names.get(u.project) ?? u.project}</td>
                  <td className="gc-sm gc-fold" title={u.folder}>{(() => { const f = u.folder.split(/\s*\/\s*/).slice(-2).join(' / '); return SAGAX[u.project] ? <a href={SAGAX[u.project]} target="_blank" rel="noreferrer">{f} ↗</a> : f; })()}</td>
                  <td className="r">{u.files}</td>
                  <td className="gc-sm">{u.category && <span className="gc-cat">{u.category}</span>}{u.examples && SAGAX[u.project]
                    ? u.examples.split(/;\s+/).filter(Boolean).map((n, i, a) => {
                      const m = n.trim().match(/^(.*?)\s*(\(.*\))?$/) ?? [n, n, ''];
                      return <span key={i} className="gc-file"><FileLink name={m[1]} href={SAGAX[u.project]} />{m[2] && <span className="muted"> {m[2]}</span>}{i < a.length - 1 ? '' : ''}</span>;
                    })
                    : u.examples}</td>
                  <td className="gc-sm">{u.summary}{u.audience && <><br /><span className="badge">{u.audience}</span></>}</td>
                  <td className="gc-rev">
                    <span className={`gc-st ${(u.status ?? 'laukia') === 'laukia' ? (late(u) ? 'late' : 'wait') : 'done'}`}>
                      {late(u) ? 'Vėluoja' : ST[u.status ?? 'laukia']}
                    </span>
                    {u.reviewer && <span className="gc-small">{u.reviewer}, {u.reviewed_at ? when(u.reviewed_at) : ''}</span>}
                    {u.review_note && <span className="gc-small"><b>Toliau:</b> {u.review_note}</span>}
                    <details>
                      <summary className="gc-small">Keisti</summary>
                      <form action={reviewUpload} className="gc-revf">
                        <input type="hidden" name="id" value={u.id} />
                        <input type="hidden" name="back" value={qs({})} />
                        <select name="assignee" defaultValue={u.assignee ?? ''}>
                          <option value="">— nepriskirta</option>
                          {PEOPLE.map((n) => <option key={n} value={n}>{n}</option>)}
                        </select>
                        <input type="date" name="due" defaultValue={u.due ?? ''} title="Peržiūrėti iki" />
                        <select name="status" defaultValue={u.status ?? 'laukia'}>
                          <option value="laukia">Laukia peržiūros</option>
                          <option value="perziureta">✓ Peržiūrėta – pastabų nėra</option>
                          <option value="veiksmas">✓ Peržiūrėta – reikia veiksmo</option>
                          <option value="info">✓ Tik informacijai</option>
                        </select>
                        <textarea name="review_note" rows={2} defaultValue={u.review_note ?? ''} placeholder="Išvada / ką darome toliau, kas, iki kada" />
                        <button type="submit">Išsaugoti</button>
                      </form>
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {s && (
        <>
          <h2>Sprendinių pokyčiai prieš mūsų pasiūlymą 26-022.1</h2>
          <div className="card tw">
            <table className="stack">
              <thead><tr><th>Elementas</th><th>Pasiūlymas / sutarta</th><th>Dabar SAGAX</th><th>Šaltinis</th></tr></thead>
              <tbody>{s.changes.map((c) => (
                <tr key={c.el}><td><b>{c.el}</b></td><td>{c.offer}</td><td>{c.now}</td><td className="muted gc-small">{c.src}</td></tr>
              ))}</tbody>
            </table>
          </div>

          <div className="two gc-two">
            <div className="card">
              <h2>Tikrinimų istorija</h2>
              {checks.length === 0 ? <p className="muted">Dar netikrinta.</p> : (
                <ul className="gc-checks">{checks.map((c) => (
                  <li key={c.id}><b>{when(c.checked_at)}</b> · {c.ok ? `${c.new_items} nauj.` : 'nepavyko'}{c.summary && <> – {c.summary}</>}</li>
                ))}</ul>
              )}
            </div>
          </div>
        </>
      )}

      {me.role === 'owner' && (
        <details className="card gc-admin">
          <summary>Įkelti SAGAX tikrinimo duomenis (savininkui)</summary>
          <form action={ingest}>
            <textarea name="json" rows={8} placeholder='{"state": {...}, "uploads": [...], "check": {"new_items": 0, "summary": "..."}}' />
            <button type="submit">Įkelti</button>
          </form>
          {s && (
            <>
              <p className="muted gc-small">Dabartinė būklė (state) – keičiant objektų fazę ar matricą, siųsti visą pataisytą:</p>
              <textarea id="gcap-state" readOnly rows={6} defaultValue={JSON.stringify(s)} />
            </>
          )}
        </details>
      )}
      </>)}
    </>
  );
}

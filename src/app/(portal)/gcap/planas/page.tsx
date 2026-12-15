import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { uploadPlan } from './actions';

type Impact = { area: string; plan: string; sagax: string; impact: string; level: 'high' | 'med' | 'low' | 'ok'; who?: string; src?: string; isNew?: boolean };
type Plan = { id: string; title: string; source: string | null; revision: string | null; html: string; updated_at: string };

const dt = new Intl.DateTimeFormat('lt-LT', { timeZone: 'Europe/Vilnius', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const LEVEL: Record<Impact['level'], string> = { high: 'Didelė rizika', med: 'Vidutinė', low: 'Maža', ok: 'Atitinka planą' };

export default async function GcapPlanas({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requirePage('/gcap');
  const sp = await searchParams;
  const sb = await createClient();
  const [{ data: st }, { data: pl, error: pe }] = await Promise.all([
    sb.from('gcap_state').select('data,updated_at').eq('id', 1).maybeSingle(),
    sb.from('gcap_plan').select('*').order('updated_at', { ascending: false }).limit(1),
  ]);
  const state = (st?.data ?? {}) as { planImpact?: Impact[]; planImpactNote?: string; planImpactUpdated?: string };
  const impact = state.planImpact ?? [];
  const plan = (pl?.[0] ?? null) as Plan | null;

  return (
    <>
      <div>
        <p className="muted gc-small"><a href="/gcap">← G-CAP Inland</a></p>
        <h1>Darbų planas ir grafikas</h1>
        <p className="muted">Altengrabow ir Nienburg projektavimo planas (mūsų apimtis) ir kaip nauja SAGAX informacija jį veikia.</p>
      </div>
      {sp.ikelta && <div className="notice">Planas įkeltas.</div>}
      {sp.klaida && <div className="notice">Klaida: {sp.klaida}</div>}

      <h2>Naujos SAGAX informacijos poveikis planui</h2>
      {state.planImpactUpdated && <p className="muted gc-small">Įvertinta: {state.planImpactUpdated}{state.planImpactNote ? ` · ${state.planImpactNote}` : ''}</p>}
      <div className="card tw">
        {impact.length === 0 ? <p className="muted">Poveikis dar neįvertintas.</p> : (
          <table className="stack">
            <thead><tr><th>Sritis</th><th>Plane</th><th>Nauja SAGAX&apos;e</th><th>Ką reiškia planui</th><th>Įtaka</th><th>Kam</th></tr></thead>
            <tbody>{impact.map((r, i) => (
              <tr key={i} className={r.isNew ? 'gc-today-row' : ''}>
                <td><b>{r.area}</b>{r.isNew && <> <span className="gc-new">NEW</span></>}</td>
                <td className="gc-small">{r.plan}</td>
                <td className="gc-small">{r.sagax}{r.src && <span className="muted"> ({r.src})</span>}</td>
                <td className="gc-small">{r.impact}</td>
                <td><span className={`gc-lvl gc-lvl-${r.level}`}>{LEVEL[r.level]}</span></td>
                <td className="gc-small">{r.who}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>

      <h2>Planas</h2>
      {pe && <div className="notice">Plano lentelė dar nesukurta (reikia paleisti supabase/migrations/0011_gcap_plan.sql). {pe.message}</div>}
      {!pe && !plan && <div className="notice">Planas dar neįkeltas.</div>}
      {plan && (
        <>
          <p className="muted gc-small">{plan.title}{plan.revision ? ` · ${plan.revision}` : ''}{plan.source ? ` · ${plan.source}` : ''} · įkelta {dt.format(new Date(plan.updated_at))}</p>
          <iframe className="gc-plan" title={plan.title} srcDoc={plan.html} sandbox="allow-scripts" />
        </>
      )}

      {me.role === 'owner' && (
        <details className="card gc-admin">
          <summary>Įkelti / pakeisti planą (savininkui)</summary>
          <form action={uploadPlan}>
            <input type="hidden" name="id" value="ALT-NIEN" />
            <label>Pavadinimas<input name="title" defaultValue={plan?.title ?? 'G-CAP projektavimo planas: Altengrabow ir Nienburg'} /></label>
            <label>Revizija<input name="revision" defaultValue={plan?.revision ?? ''} placeholder="rev.0" /></label>
            <label>Šaltinis<input name="source" defaultValue={plan?.source ?? ''} placeholder="Svajūnas Sandaras, laiškas 15.12" /></label>
            <label>HTML failas<input type="file" name="file" accept=".html,.htm,text/html" /></label>
            <textarea name="html" rows={4} placeholder="arba įklijuokite HTML" />
            <button type="submit">Įkelti</button>
          </form>
        </details>
      )}
    </>
  );
}

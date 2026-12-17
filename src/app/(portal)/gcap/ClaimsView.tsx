import { createClient } from '@/lib/supabase/server';
import { setClaimDecision } from './claimActions';

export type Decision = 'claim' | 'priced' | 'absorb' | 'reject' | 'feps' | 'check';
export type Claim = {
  nr: number; element: string; sweco: string; req: string; offer: string;
  verdict: string; decision: Decision; eurMin?: number | null; eurMax?: number | null;
  calc?: string; action: string; who?: string;
};

export const DECISION: Record<Decision, string> = {
  claim: 'Teikti Nachtrag',
  priced: 'Jau įkainota v2',
  absorb: 'Prisiimti (FLB)',
  reject: 'Atmesti reikalavimą',
  feps: 'FEPS apimtis',
  check: 'Tikrinti',
};
const ORDER: Decision[] = ['claim', 'reject', 'priced', 'absorb', 'check', 'feps'];
const eur = (n: number) => new Intl.NumberFormat('lt-LT', { maximumFractionDigits: 0 }).format(Math.round(n / 1000)) + ' tūkst. €';
const range = (a?: number | null, b?: number | null) =>
  a == null && b == null ? '—' : a != null && b != null && a !== b ? `${eur(a)} – ${eur(b)}` : eur((a ?? b) as number);

/** Sweco / FEPS reikalavimai prieš FLB ir pasiūlymą: ką teikti kaip Nachtrag, ką prisiimti, kiek tai kainuoja. */
export async function ClaimsView({ isOwner, sp }: { isOwner: boolean; sp: Record<string, string | undefined> }) {
  const sb = await createClient();
  const { data: st } = await sb.from('gcap_state').select('data,updated_at').eq('id', 1).maybeSingle();
  const s = (st?.data ?? {}) as { claims?: Claim[]; claimsNote?: string; claimsUpdated?: string; claimsLead?: string };
  const claims = [...(s.claims ?? [])].sort((a, b) => ORDER.indexOf(a.decision) - ORDER.indexOf(b.decision) || a.nr - b.nr);
  const sum = (d: Decision, k: 'eurMin' | 'eurMax') => claims.filter((c) => c.decision === d).reduce((t, c) => t + (c[k] ?? 0), 0);
  const count = (d: Decision) => claims.filter((c) => c.decision === d).length;

  return (
    <>
      <p className="muted">Sweco / FEPS sprendiniai prieš FLB, konkurso reikalavimus ir mūsų pasiūlymą 26-022.1: ką teikti kaip Nachtrag (change order), ką prisiimti ir kokia kainos įtaka.</p>
      {sp.ikelta && <div className="notice">Sprendimas išsaugotas.</div>}
      {sp.klaida && <div className="notice">Klaida: {sp.klaida}</div>}
      {s.claimsLead && <div className="card gc-lead"><p>{s.claimsLead}</p></div>}
      {claims.length === 0 ? <div className="card"><p className="muted">Vertinimas dar neįkeltas.</p></div> : (<>
        <div className="row gc-kpis">
          {(['claim', 'reject', 'priced', 'absorb', 'check', 'feps'] as Decision[]).map((d) => (
            <div key={d} className={`card gc-kpi gc-d-${d}`}>
              <span className="muted">{DECISION[d]}</span>
              <b>{count(d)}</b>
              <span className="gc-small">{d === 'feps' || d === 'check' ? '' : range(sum(d, 'eurMin') || null, sum(d, 'eurMax') || null)}</span>
            </div>
          ))}
        </div>
        {s.claimsUpdated && <p className="muted gc-small">Įvertinta: {s.claimsUpdated}{s.claimsNote ? ` · ${s.claimsNote}` : ''}</p>}
        <div className="card tw">
          <table className="stack gc-claims">
            <thead><tr><th>#</th><th>Elementas</th><th>Sweco / FEPS reikalauja</th><th>FLB ir konkursas</th><th>Pasiūlymas</th><th>Vertinimas</th><th>Kainos įtaka</th><th>Sprendimas</th><th>Veiksmas</th></tr></thead>
            <tbody>{claims.map((c) => (
              <tr key={c.nr}>
                <td>{c.nr}</td>
                <td><b>{c.element}</b></td>
                <td className="gc-sm">{c.sweco}</td>
                <td className="gc-sm">{c.req}</td>
                <td className="gc-sm">{c.offer}</td>
                <td className="gc-sm">{c.verdict}</td>
                <td className="gc-sm"><b>{range(c.eurMin, c.eurMax)}</b>{c.calc && <span className="gc-small">{c.calc}</span>}</td>
                <td>
                  <span className={`gc-dec gc-d-${c.decision}`}>{DECISION[c.decision]}</span>
                  {isOwner && (
                    <form action={setClaimDecision} className="gc-dec-form">
                      <input type="hidden" name="nr" value={c.nr} />
                      <select name="decision" defaultValue={c.decision}>
                        {ORDER.map((d) => <option key={d} value={d}>{DECISION[d]}</option>)}
                      </select>
                      <button className="ghost" type="submit">Keisti</button>
                    </form>
                  )}
                </td>
                <td className="gc-sm">{c.action}{c.who && <span className="gc-small">Kas: {c.who}</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <p className="muted gc-small">Sumos – apytikslės, pagal pasiūlymo 26-022.1 (v2, 13.12) vieneto kainas; skaičiavimo prielaida nurodyta po suma. Prieš teikiant Nachtrag – patikslinti kiekius ir patvirtinti.</p>
      </>)}
    </>
  );
}

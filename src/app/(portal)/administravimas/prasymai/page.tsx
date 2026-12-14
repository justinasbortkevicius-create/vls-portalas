import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { REQ_STATUSES } from '@/lib/admin';
import { routeRequest } from '../actions';

export default async function Prasymai({ searchParams }: { searchParams: Promise<{ visi?: string }> }) {
  await requirePage('/administravimas');
  const { visi } = await searchParams;
  const supabase = await createClient();
  let q = supabase.from('service_requests').select('*, inventory_items(type,name,inventory_no)').order('urgent', { ascending: false }).order('created_at', { ascending: false }).limit(200);
  if (!visi) q = q.in('status', ['Nauja', 'Priimta', 'Perduota']);
  const [{ data: reqs }, { data: sups }] = await Promise.all([q, supabase.from('suppliers').select('name,phone,email').eq('active', true).order('name')]);
  return (
    <>
      <h1>Darbuotojų prašymai</h1>
      <p className="muted">Darbuotojai juos pateikia skiltyje „Pranešti apie bėdą“. Priimk, nukreipk (tiekėjui, IT, vadovui) arba atlik. Uždarius darbuotojui išsiunčiamas laiškas.
        {' '}{visi ? <a href="/administravimas/prasymai">Rodyti tik atvirus</a> : <a href="/administravimas/prasymai?visi=1">Rodyti ir uždarytus</a>}</p>
      <datalist id="sup">{(sups ?? []).map((x) => <option key={x.name} value={x.name} />)}<option value="IT" /><option value="Vadovas" /></datalist>
      <div className="tw"><table>
        <thead><tr><th>Data</th><th>Kas</th><th>Prašymas</th><th>Sritis / vieta</th><th>Sprendimas</th></tr></thead>
        <tbody>{(reqs ?? []).map((r) => (
          <tr key={r.id}>
            <td>{r.created_at.slice(0, 10)}</td><td>{r.created_by_name ?? '—'}</td>
            <td>{r.urgent && <span className="badge" style={{ color: 'var(--bad)', borderColor: 'var(--bad)' }}>Skubu</span>} <b>{r.title}</b>
              {r.description && <div className="muted" style={{ whiteSpace: 'pre-wrap' }}>{r.description}</div>}
              {r.inventory_items && <div className="muted">Įranga: {r.inventory_items.type} {r.inventory_items.name}{r.inventory_items.inventory_no ? ` (${r.inventory_items.inventory_no})` : ''}</div>}</td>
            <td>{r.category}{r.location && <div className="muted">{r.location}</div>}</td>
            <td><form action={routeRequest} className="row"><input type="hidden" name="id" value={r.id} />
              <select name="status" defaultValue={r.status}>{REQ_STATUSES.map((x) => <option key={x}>{x}</option>)}</select>
              <input name="routed_to" list="sup" defaultValue={r.routed_to ?? ''} placeholder="Kam perduota" style={{ width: 140 }} />
              <input name="admin_note" defaultValue={r.admin_note ?? ''} placeholder="Komentaras darbuotojui" style={{ width: 200 }} />
              <button className="ghost">Išsaugoti</button></form></td>
          </tr>))}
          {!reqs?.length && <tr><td colSpan={5} className="muted">Atvirų prašymų nėra.</td></tr>}
        </tbody>
      </table></div>
    </>
  );
}

import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { REQ_CATS } from '@/lib/admin';
import { addRequest } from './actions';

export default async function Pagalba() {
  const me = await requirePage('/pagalba');
  const supabase = await createClient();
  const [{ data: reqs }, { data: items }] = await Promise.all([
    supabase.from('service_requests').select('*').eq('created_by', me.id).order('created_at', { ascending: false }).limit(50),
    supabase.from('inventory_items').select('id,type,name,inventory_no,serial_no').eq('assigned_user', me.id).neq('status', 'Nurašytas').order('type'),
  ]);
  return (
    <>
      <h1>Pranešti apie bėdą</h1>
      <p className="muted">Baigėsi kava, sulūžo kėdė, neveikia kompiuteris, šalta biure? Parašyk čia. Administratorius peržiūri prašymus, nukreipia atsakingam ir pažymi, kai sutvarkyta.</p>

      <div className="card">
        <h2>Naujas prašymas</h2>
        <form action={addRequest} className="row" style={{ margin: '10px 0' }}>
          <label>Kas atsitiko / ko reikia<input name="title" required placeholder="pvz. neveikia monitorius" style={{ minWidth: 260 }} /></label>
          <label>Sritis<select name="category">{REQ_CATS.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label>Kur<input name="location" placeholder="pvz. 2 aukštas, virtuvė" /></label>
          {!!items?.length && (
            <label>Mano įranga<select name="item_id" defaultValue=""><option value="">—</option>{items.map((i) => <option key={i.id} value={i.id}>{i.type}: {i.name}{i.inventory_no ? ` (${i.inventory_no})` : ''}</option>)}</select></label>
          )}
          <label style={{ flexBasis: '100%' }}>Plačiau<textarea name="description" rows={2} /></label>
          <label style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><input type="checkbox" name="urgent" /> Skubu (trukdo dirbti)</label>
          <button>Pateikti</button>
        </form>
      </div>

      <div className="card">
        <h2>Mano prašymai</h2>
        <div className="tw"><table>
          <thead><tr><th>Data</th><th>Prašymas</th><th>Sritis</th><th>Būsena</th><th>Kam perduota</th><th>Atsakymas</th></tr></thead>
          <tbody>{(reqs ?? []).map((r) => (
            <tr key={r.id}><td>{r.created_at.slice(0, 10)}</td><td>{r.urgent && <span className="badge">Skubu</span>} {r.title}</td><td>{r.category}</td>
              <td><span className={'badge' + (r.status === 'Atlikta' ? ' live' : '')}>{r.status}</span></td><td>{r.routed_to ?? '—'}</td><td>{r.admin_note ?? '—'}</td></tr>))}
            {!reqs?.length && <tr><td colSpan={6} className="muted">Prašymų dar nėra.</td></tr>}
          </tbody>
        </table></div>
      </div>

      {!!items?.length && (
        <div className="card">
          <h2>Man priskirta įranga</h2>
          <div className="tw"><table>
            <thead><tr><th>Tipas</th><th>Pavadinimas</th><th>Inv. nr.</th><th>Serijos nr.</th></tr></thead>
            <tbody>{items.map((i) => <tr key={i.id}><td>{i.type}</td><td>{i.name}</td><td>{i.inventory_no ?? '—'}</td><td>{i.serial_no ?? '—'}</td></tr>)}</tbody>
          </table></div>
        </div>
      )}
    </>
  );
}

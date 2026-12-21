import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { openContractFile } from '../administravimas/actions';
import { addOrder, setOrderStatus } from './actions';
import { SupplierForm, type Con, type Sup } from './SupplierForm';

const STATUSES = ['Reikia užsakyti', 'Užsakyta', 'Gauta', 'Atšaukta'];
const sm = { padding: '2px 8px', fontSize: 13 };

export default async function Biuras() {
  const me = await requirePage('/ukis');
  const supabase = await createClient();
  const admin = me.role === 'owner' || me.role === 'facility_admin';
  const seesSuppliers = admin || me.role === 'manager' || me.role === 'accounting';
  const [{ data: orders }, { data: sups }, { data: cons }] = await Promise.all([
    supabase.from('facility_orders').select('*').order('created_at', { ascending: false }).limit(50),
    seesSuppliers ? supabase.from('suppliers').select('*').eq('active', true).order('category').order('name') : Promise.resolve({ data: [] as Sup[] }),
    seesSuppliers ? supabase.from('facility_contracts').select('id,valid_to,file_path') : Promise.resolve({ data: [] as Con[] }),
  ]);
  const C = new Map(((cons ?? []) as Con[]).map((c) => [c.id, c]));
  const list = (sups ?? []) as Sup[];
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const soon = new Date(now.getTime() + 60 * 86400000).toISOString().slice(0, 10);

  return (
    <>
      <h1>Biuras</h1>

      {seesSuppliers && (
        <div className="card">
          <h2>Perkamos paslaugos</h2>
          {admin && <details className="inl" style={{ marginBottom: 10 }}><summary>+ Pridėti</summary><SupplierForm /></details>}
          <div className="tw"><table>
            <thead><tr><th>Paslauga</th><th>Tiekėjas – ką teikia</th><th>Kontaktinis žmogus</th><th>Sutartis</th></tr></thead>
            <tbody>{list.map((x) => {
              const c = x.contract_id ? C.get(x.contract_id) : undefined;
              const end = c?.valid_to;
              return (
                <tr key={x.id}>
                  <td><b>{x.category ?? '—'}</b></td>
                  <td>{x.name}<div className="muted">{x.service ?? ''}</div>
                    {admin && <details className="inl"><summary>keisti</summary><SupplierForm x={x} c={c} /></details>}</td>
                  <td>{x.contact_person ?? <span className="muted">—</span>}
                    {(x.phone || x.email) && <div className="muted">{x.phone && <a href={`tel:${x.phone}`}>{x.phone}</a>}{x.phone && x.email && ' · '}{x.email && <a href={`mailto:${x.email}`}>{x.email}</a>}</div>}</td>
                  <td>{c?.file_path
                    ? <form action={openContractFile} className="row" style={{ gap: 6, alignItems: 'center' }}><input type="hidden" name="path" value={c.file_path} /><button className="ghost" style={sm}>Atidaryti</button></form>
                    : <span className="muted">neįkelta</span>}
                    {end && <div className={end <= soon ? 'over' : 'muted'}>{end < today ? `baigėsi ${end}` : `iki ${end}`}</div>}</td>
                </tr>
              );
            })}
              {!list.length && <tr><td colSpan={4} className="muted">Dar nieko nėra.{admin && ' Spausk „+ Pridėti“.'}</td></tr>}
            </tbody>
          </table></div>
        </div>
      )}

      <details className="card" open={!seesSuppliers}>
        <summary><b>Užsakymai biurui</b> <span className="muted">· kava, vanduo, kanceliarija, remontas</span></summary>
        <form action={addOrder} className="row" style={{ margin: '10px 0' }}>
          <label>Ko reikia<input name="item" required placeholder="pvz. kava" /></label>
          <label>Kiekis<input name="quantity" placeholder="pvz. 3 kg" /></label>
          <button>Užsakyti</button>
        </form>
        <div className="tw"><table>
          <thead><tr><th>Data</th><th>Ko reikia</th><th>Kiekis</th><th>Būsena</th></tr></thead>
          <tbody>{(orders ?? []).map((o) => (
            <tr key={o.id}><td>{o.created_at.slice(0, 10)}</td><td>{o.item}</td><td>{o.quantity ?? '—'}</td>
              <td>{admin ? (
                <form action={setOrderStatus} className="row" style={{ gap: 4 }}><input type="hidden" name="id" value={o.id} />
                  <select name="status" defaultValue={o.status}>{STATUSES.map((x) => <option key={x}>{x}</option>)}</select>
                  <input type="hidden" name="amount_eur" value={o.amount_eur ?? ''} /><button className="ghost" style={sm}>Išsaugoti</button></form>
              ) : o.status}</td>
            </tr>))}
            {!orders?.length && <tr><td colSpan={4} className="muted">Užsakymų nėra.</td></tr>}
          </tbody>
        </table></div>
      </details>
    </>
  );
}

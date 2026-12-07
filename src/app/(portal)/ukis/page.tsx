import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { fe } from '@/lib/format';
import { addContract, addOrder, setOrderStatus } from './actions';

const STATUSES = ['Reikia užsakyti', 'Užsakyta', 'Gauta', 'Atšaukta'];
const CATS = ['Nuoma', 'Komunalinės', 'Valymas', 'IT', 'Automobiliai', 'Draudimas', 'Kita'];

export default async function Ukis() {
  const me = await requirePage('/ukis');
  const supabase = await createClient();
  const admin = me.role === 'owner' || me.role === 'facility_admin';
  const canContracts = admin || me.role === 'manager';
  const [{ data: orders }, { data: contracts }] = await Promise.all([
    supabase.from('facility_orders').select('*').order('created_at', { ascending: false }).limit(100),
    canContracts ? supabase.from('facility_contracts').select('*').order('valid_to', { ascending: true }) : Promise.resolve({ data: [] as never[] }),
  ]);
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const soon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 60).toISOString().slice(0, 10);

  return (
    <>
      <h1>Ūkis ir biuras</h1>

      <div className="card">
        <h2>Užsakymai</h2>
        <p className="muted">Ko trūksta biure (kava, vanduo, kanceliarija, remontas). Pateikti gali visi, vykdo ūkio administratorius.</p>
        <form action={addOrder} className="row" style={{ margin: '10px 0' }}>
          <label>Ko reikia<input name="item" required placeholder="pvz. kava" /></label>
          <label>Kiekis<input name="quantity" placeholder="pvz. 3 kg" /></label>
          <label>Tiekėjas<input name="supplier" /></label>
          <button>Pateikti</button>
        </form>
        <div className="tw"><table>
          <thead><tr><th>Data</th><th>Ko reikia</th><th>Kiekis</th><th>Tiekėjas</th><th>Būsena</th><th className="r">Suma €</th>{admin && <th />}</tr></thead>
          <tbody>{(orders ?? []).map((o) => (
            <tr key={o.id}><td>{o.created_at.slice(0, 10)}</td><td>{o.item}</td><td>{o.quantity ?? '—'}</td><td>{o.supplier ?? '—'}</td>
              {admin ? (
                <td colSpan={3}><form action={setOrderStatus} className="row"><input type="hidden" name="id" value={o.id} />
                  <select name="status" defaultValue={o.status}>{STATUSES.map((x) => <option key={x}>{x}</option>)}</select>
                  <input name="amount_eur" defaultValue={o.amount_eur ?? ''} placeholder="€" style={{ width: 80 }} /><button className="ghost">Išsaugoti</button></form></td>
              ) : (<><td>{o.status}</td><td className="r">{fe(o.amount_eur)}</td></>)}
            </tr>))}
            {!orders?.length && <tr><td colSpan={7} className="muted">Užsakymų nėra.</td></tr>}
          </tbody>
        </table></div>
      </div>

      {canContracts && (
        <div className="card">
          <h2>Ūkio sutartys</h2>
          <p className="muted">Nuoma, komunalinės, valymas, IT, automobiliai. Klientų ir projektų sutartys čia nelaikomos. Raudonai – baigiasi per 60 d.</p>
          {admin && (
            <form action={addContract} className="row" style={{ margin: '10px 0' }}>
              <label>Pavadinimas<input name="title" required /></label>
              <label>Kita šalis<input name="counterparty" /></label>
              <label>Kategorija<select name="category">{CATS.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label>Galioja nuo<input type="date" name="valid_from" /></label>
              <label>Galioja iki<input type="date" name="valid_to" /></label>
              <label>€ / mėn.<input name="monthly_eur" style={{ width: 90 }} /></label>
              <label>Failas<input type="file" name="file" /></label>
              <button>Pridėti</button>
            </form>
          )}
          <div className="tw"><table>
            <thead><tr><th>Sutartis</th><th>Kita šalis</th><th>Kategorija</th><th>Galioja</th><th className="r">€ / mėn.</th><th>Failas</th></tr></thead>
            <tbody>{(contracts ?? []).map((c) => (
              <tr key={c.id}><td>{c.title}</td><td>{c.counterparty ?? '—'}</td><td>{c.category ?? '—'}</td>
                <td className={c.valid_to && c.valid_to >= today && c.valid_to <= soon ? 'over' : ''}>{c.valid_from ?? '…'} – {c.valid_to ?? 'neterminuota'}</td>
                <td className="r">{fe(c.monthly_eur)}</td><td>{c.file_path ? 'Yra' : '—'}</td></tr>))}
              {!contracts?.length && <tr><td colSpan={6} className="muted">Sutarčių dar nesuvesta.</td></tr>}
            </tbody>
          </table></div>
        </div>
      )}
    </>
  );
}

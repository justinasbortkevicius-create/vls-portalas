import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { fe } from '@/lib/format';
import { INV_STATUSES, INV_TYPES } from '@/lib/admin';
import { moveItem, saveItem } from '../actions';

type Item = { id: string; type: string; name: string; serial_no: string | null; inventory_no: string | null; purchase_date: string | null; price_eur: number | null; warranty_to: string | null; supplier: string | null; status: string; assigned_user: string | null; assigned_name: string | null; assigned_at: string | null; location: string | null; notes: string | null };

function ItemForm({ i }: { i?: Item }) {
  return (
    <form action={saveItem} className="row" style={{ margin: '8px 0' }}>
      {i && <input type="hidden" name="id" value={i.id} />}
      <label>Tipas<select name="type" defaultValue={i?.type ?? 'Kompiuteris'}>{INV_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
      <label>Modelis / aprašymas<input name="name" required defaultValue={i?.name} placeholder="pvz. Dell Latitude 5440" /></label>
      <label>Inv. nr.<input name="inventory_no" defaultValue={i?.inventory_no ?? ''} style={{ width: 90 }} /></label>
      <label>Serijos nr.<input name="serial_no" defaultValue={i?.serial_no ?? ''} /></label>
      <label>Pirkta<input type="date" name="purchase_date" defaultValue={i?.purchase_date ?? ''} /></label>
      <label>Kaina €<input name="price_eur" defaultValue={i?.price_eur ?? ''} style={{ width: 80 }} /></label>
      <label>Garantija iki<input type="date" name="warranty_to" defaultValue={i?.warranty_to ?? ''} /></label>
      <label>Tiekėjas<input name="supplier" defaultValue={i?.supplier ?? ''} /></label>
      <label>Vieta<input name="location" defaultValue={i?.location ?? ''} /></label>
      <label>Pastabos<input name="notes" defaultValue={i?.notes ?? ''} /></label>
      <button>{i ? 'Išsaugoti' : 'Pridėti'}</button>
    </form>
  );
}

export default async function Inventorius({ searchParams }: { searchParams: Promise<{ tipas?: string; kas?: string; nurasyti?: string }> }) {
  await requirePage('/administravimas');
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: items }, { data: people }, { data: hist }] = await Promise.all([
    supabase.from('inventory_items').select('*').order('type').order('name'),
    supabase.from('profiles').select('id,full_name,email,active').order('full_name'),
    supabase.from('inventory_history').select('item_id,action,person,note,at').order('at', { ascending: false }).limit(500),
  ]);
  const P = new Map((people ?? []).map((p) => [p.id, p.full_name ?? p.email]));
  const who = (i: Item) => (i.assigned_user ? P.get(i.assigned_user) ?? '—' : i.assigned_name) ?? '';
  let list = ((items ?? []) as Item[]).filter((i) => sp.nurasyti || i.status !== 'Nurašytas');
  if (sp.tipas) list = list.filter((i) => i.type === sp.tipas);
  if (sp.kas) list = list.filter((i) => who(i) === sp.kas);
  const H = new Map<string, typeof hist>();
  (hist ?? []).forEach((h) => H.set(h.item_id, [...(H.get(h.item_id) ?? []), h]));
  const byPerson = new Map<string, Item[]>();
  ((items ?? []) as Item[]).filter((i) => i.status === 'Naudojamas').forEach((i) => { const k = who(i) || 'Nepriskirta'; byPerson.set(k, [...(byPerson.get(k) ?? []), i]); });
  const count = (st: string) => (items ?? []).filter((i) => i.status === st).length;

  return (
    <>
      <h1>Inventorius</h1>
      <p className="muted">Kompiuteriai, telefonai, monitoriai, raktai, kortelės ir kt.: kas kam priskirta. Darbuotojas savo įrangą mato skiltyje „Pranešti apie bėdą“. Slaptažodžių ir PIN kodų čia nesaugome.</p>
      <div className="kpis">
        {INV_STATUSES.map((st) => <div key={st} className="card kpi"><span className="muted">{st}</span><span className="n">{count(st)}</span></div>)}
      </div>

      <div className="card">
        <h2>Kas ką turi</h2>
        <div className="tw"><table>
          <thead><tr><th>Žmogus</th><th>Įranga</th></tr></thead>
          <tbody>{[...byPerson.entries()].sort((a, b) => a[0].localeCompare(b[0], 'lt')).map(([k, v]) => (
            <tr key={k}><td><a href={`?kas=${encodeURIComponent(k)}`}>{k}</a></td><td>{v.map((i) => `${i.type}: ${i.name}${i.inventory_no ? ` (${i.inventory_no})` : ''}`).join(' · ')}</td></tr>))}
            {!byPerson.size && <tr><td colSpan={2} className="muted">Priskirtos įrangos dar nėra.</td></tr>}
          </tbody>
        </table></div>
      </div>

      <div className="card">
        <h2>Pridėti daiktą</h2>
        <ItemForm />
      </div>

      <div className="card">
        <h2>Visas sąrašas</h2>
        <form className="row" style={{ marginBottom: 10 }}>
          <label>Tipas<select name="tipas" defaultValue={sp.tipas ?? ''}><option value="">Visi</option>{INV_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><input type="checkbox" name="nurasyti" value="1" defaultChecked={!!sp.nurasyti} /> rodyti nurašytus</label>
          <button className="ghost">Filtruoti</button>{(sp.tipas || sp.kas || sp.nurasyti) && <a href="/administravimas/inventorius">Valyti</a>}
        </form>
        <datalist id="people">{(people ?? []).filter((p) => p.active).map((p) => <option key={p.id} value={p.full_name ?? p.email} />)}</datalist>
        <div className="tw"><table>
          <thead><tr><th>Tipas</th><th>Daiktas</th><th>Inv. / ser. nr.</th><th>Būsena</th><th>Kam priskirta</th><th className="r">Kaina €</th><th>Garantija</th><th>Veiksmas</th></tr></thead>
          <tbody>{list.map((i) => (
            <tr key={i.id}>
              <td>{i.type}</td>
              <td>{i.name}{i.location && <div className="muted">{i.location}</div>}
                <details className="inl"><summary>keisti, istorija</summary><ItemForm i={i} />
                  <ul className="muted">{(H.get(i.id) ?? []).map((h, k) => <li key={k}>{h.at.slice(0, 10)} {h.action}{h.person ? `: ${h.person}` : ''}{h.note ? ` (${h.note})` : ''}</li>)}</ul></details></td>
              <td>{i.inventory_no ?? '—'}<div className="muted">{i.serial_no ?? ''}</div></td>
              <td><span className={'badge' + (i.status === 'Naudojamas' ? ' live' : '')}>{i.status}</span></td>
              <td>{who(i) || '—'}{i.assigned_at && <div className="muted">nuo {i.assigned_at}</div>}</td>
              <td className="r">{fe(i.price_eur)}</td><td>{i.warranty_to ?? '—'}</td>
              <td><form action={moveItem} className="row"><input type="hidden" name="id" value={i.id} />
                <select name="action" defaultValue={i.status === 'Naudojamas' ? 'Grąžinta' : 'Priskirta'}>
                  <option>Priskirta</option><option>Grąžinta</option><option>Remontas</option><option>Nurašyta</option></select>
                <select name="assigned_user" defaultValue=""><option value="">— portalo vartotojas —</option>{(people ?? []).filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.full_name ?? p.email}</option>)}</select>
                <input name="assigned_name" placeholder="arba vardas" style={{ width: 110 }} />
                <input name="note" placeholder="pastaba" style={{ width: 100 }} />
                <button className="ghost">Atlikti</button></form></td>
            </tr>))}
            {!list.length && <tr><td colSpan={8} className="muted">Daiktų nėra.</td></tr>}
          </tbody>
        </table></div>
      </div>
    </>
  );
}

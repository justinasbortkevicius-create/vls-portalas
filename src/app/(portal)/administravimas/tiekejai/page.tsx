import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { SUP_CATS } from '@/lib/admin';
import { saveSupplier } from '../actions';

type Sup = { id: string; name: string; category: string | null; service: string | null; contact_person: string | null; phone: string | null; email: string | null; website: string | null; how_to_order: string | null; invoice_method: string | null; price_note: string | null; approver: string | null; contract_id: string | null; notes: string | null; active: boolean };

function SupForm({ x, contracts }: { x?: Sup; contracts: { id: string; title: string }[] }) {
  return (
    <form action={saveSupplier} className="row" style={{ margin: '8px 0' }}>
      {x && <input type="hidden" name="id" value={x.id} />}
      <label>Įmonė<input name="name" required defaultValue={x?.name} /></label>
      <label>Sritis<select name="category" defaultValue={x?.category ?? 'Kita'}>{SUP_CATS.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label>Ką perkame<input name="service" defaultValue={x?.service ?? ''} /></label>
      <label>Kontaktinis asmuo<input name="contact_person" defaultValue={x?.contact_person ?? ''} /></label>
      <label>Telefonas<input name="phone" defaultValue={x?.phone ?? ''} /></label>
      <label>El. paštas<input name="email" type="email" defaultValue={x?.email ?? ''} /></label>
      <label>Svetainė / užsakymo vieta<input name="website" defaultValue={x?.website ?? ''} /></label>
      <label>Kaip užsakoma<input name="how_to_order" defaultValue={x?.how_to_order ?? ''} placeholder="pvz. el. paštu, e-parduotuvėje" /></label>
      <label>Kaip ateina sąskaita<input name="invoice_method" defaultValue={x?.invoice_method ?? ''} /></label>
      <label>Kaina / tarifas<input name="price_note" defaultValue={x?.price_note ?? ''} /></label>
      <label>Kas tvirtina<input name="approver" defaultValue={x?.approver ?? ''} /></label>
      <label>Sutartis<select name="contract_id" defaultValue={x?.contract_id ?? ''}><option value="">—</option>{contracts.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
      <label>Pastabos<input name="notes" defaultValue={x?.notes ?? ''} /></label>
      {x && <label>Būsena<select name="active" defaultValue={x.active ? 'on' : 'off'}><option value="on">Aktyvus</option><option value="off">Nebenaudojamas</option></select></label>}
      <button>{x ? 'Išsaugoti' : 'Pridėti'}</button>
    </form>
  );
}

export default async function Tiekejai() {
  await requirePage('/administravimas');
  const supabase = await createClient();
  const [{ data: sups }, { data: contracts }] = await Promise.all([
    supabase.from('suppliers').select('*').order('category').order('name'),
    supabase.from('facility_contracts').select('id,title,valid_to').order('title'),
  ]);
  const C = new Map((contracts ?? []).map((c) => [c.id, c]));
  const list = (sups ?? []) as Sup[];
  const missing = (x: Sup) => !x.contact_person && !x.phone && !x.email;
  return (
    <>
      <h1>Tiekėjai ir kontaktai</h1>
      <p className="muted">Visos perkamos paslaugos ir prekės: kas, kaip užsakoma, kontaktai, kaip ateina sąskaita, kas tvirtina. Sutarčių failai – skiltyje „Sutartys ir užsakymai“.</p>
      <div className="tw"><table>
        <thead><tr><th>Įmonė</th><th>Sritis</th><th>Ką perkame</th><th>Kontaktai</th><th>Kaip užsakoma</th><th>Sąskaita</th><th>Sutartis</th></tr></thead>
        <tbody>{list.filter((x) => x.active).map((x) => (
          <tr key={x.id}>
            <td><b>{x.name}</b><details className="inl"><summary>keisti</summary><SupForm x={x} contracts={contracts ?? []} /></details></td>
            <td>{x.category ?? '—'}</td><td>{x.service ?? '—'}{x.price_note && <div className="muted">{x.price_note}</div>}</td>
            <td className={missing(x) ? 'over' : ''}>{missing(x) ? 'Reikia nurodyti' : <>{x.contact_person}{x.phone && <div><a href={`tel:${x.phone}`}>{x.phone}</a></div>}{x.email && <div><a href={`mailto:${x.email}`}>{x.email}</a></div>}</>}</td>
            <td>{x.how_to_order ?? '—'}{x.website && <div className="muted">{x.website}</div>}</td>
            <td>{x.invoice_method ?? '—'}{x.approver && <div className="muted">tvirtina: {x.approver}</div>}</td>
            <td>{x.contract_id ? `${C.get(x.contract_id)?.title ?? ''}${C.get(x.contract_id)?.valid_to ? ` (iki ${C.get(x.contract_id)?.valid_to})` : ''}` : '—'}</td>
          </tr>))}
          {!list.length && <tr><td colSpan={7} className="muted">Tiekėjų dar nėra.</td></tr>}
        </tbody>
      </table></div>
      <div className="card"><h2>Pridėti tiekėją</h2><SupForm contracts={contracts ?? []} /></div>
      {list.some((x) => !x.active) && <p className="muted">Nebenaudojami: {list.filter((x) => !x.active).map((x) => x.name).join(', ')}</p>}
    </>
  );
}

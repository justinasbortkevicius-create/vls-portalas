import { saveService } from '../administravimas/actions';

export type Sup = { id: string; name: string; category: string | null; service: string | null; contact_person: string | null; phone: string | null; email: string | null; contract_id: string | null; active: boolean };
export type Con = { id: string; valid_to: string | null; file_path: string | null };

/** Perkamos paslaugos (pagal jas grupuojamas sąrašas). */
export const SERVICES = ['Valymas', 'Apsauga', 'Patalpų nuoma', 'Komunalinės', 'Atliekos', 'IT ir programos', 'Internetas ir telefonai', 'Kava ir vanduo', 'Kanceliarija ir higiena', 'Kurjeriai ir paštas', 'Draudimas', 'Kita'];

export function SupplierForm({ x, c }: { x?: Sup; c?: Con }) {
  return (
    <form action={saveService} className="svc-form">
      {x && <input type="hidden" name="id" value={x.id} />}
      {c && <input type="hidden" name="contract_id" value={c.id} />}
      <label>Paslauga<select name="category" defaultValue={x?.category ?? ''}><option value="">—</option>{[...SERVICES, ...(x?.category && !SERVICES.includes(x.category) ? [x.category] : [])].map((v) => <option key={v}>{v}</option>)}</select></label>
      <label>Tiekėjas<input name="name" required defaultValue={x?.name} /></label>
      <label className="wide">Ką teikia (vienu sakiniu)<input name="service" defaultValue={x?.service ?? ''} placeholder="pvz. biuro valymas 3 k. per savaitę" /></label>
      <label>Kontaktinis žmogus<input name="contact_person" defaultValue={x?.contact_person ?? ''} /></label>
      <label>Telefonas<input name="phone" defaultValue={x?.phone ?? ''} /></label>
      <label>El. paštas<input name="email" type="email" defaultValue={x?.email ?? ''} /></label>
      <label>Sutartis (failas){c?.file_path ? ' – įkelta' : ''}<input type="file" name="file" /></label>
      <label>Sutartis galioja iki<input type="date" name="valid_to" defaultValue={c?.valid_to ?? ''} /></label>
      {x && <label>Ar dar naudojame?<select name="active" defaultValue={x.active ? 'on' : 'off'}><option value="on">Taip</option><option value="off">Nebe</option></select></label>}
      <div><button>{x ? 'Išsaugoti' : 'Pridėti'}</button></div>
    </form>
  );
}

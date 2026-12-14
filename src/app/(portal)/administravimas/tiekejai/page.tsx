import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { fe } from '@/lib/format';
import { today } from '@/lib/admin';
import { openContractFile, saveService } from '../actions';

type Sup = { id: string; name: string; service: string | null; contact_person: string | null; phone: string | null; email: string | null; notes: string | null; contract_id: string | null; active: boolean };
type Con = { id: string; valid_from: string | null; valid_to: string | null; monthly_eur: number | null; file_path: string | null };

function Form({ x, c }: { x?: Sup; c?: Con }) {
  return (
    <form action={saveService} className="svc-form">
      {x && <input type="hidden" name="id" value={x.id} />}
      {c && <input type="hidden" name="contract_id" value={c.id} />}
      <label>Įmonė<input name="name" required defaultValue={x?.name} /></label>
      <label>Kokią paslaugą teikia<input name="service" defaultValue={x?.service ?? ''} placeholder="pvz. biuro valymas 3 k. per savaitę" /></label>
      <label>Kontaktinis asmuo<input name="contact_person" defaultValue={x?.contact_person ?? ''} /></label>
      <label>Telefonas<input name="phone" defaultValue={x?.phone ?? ''} /></label>
      <label>El. paštas<input name="email" type="email" defaultValue={x?.email ?? ''} /></label>
      <label>Sutartis galioja nuo<input type="date" name="valid_from" defaultValue={c?.valid_from ?? ''} /></label>
      <label>Sutartis galioja iki<input type="date" name="valid_to" defaultValue={c?.valid_to ?? ''} /></label>
      <label>Kaina, € per mėn.<input name="monthly_eur" defaultValue={c?.monthly_eur ?? ''} /></label>
      <label>Sutarties failas{c?.file_path ? ' (jau įkeltas, galima pakeisti)' : ''}<input type="file" name="file" /></label>
      <label className="wide">Pastabos<input name="notes" defaultValue={x?.notes ?? ''} /></label>
      {x && <label>Ar dar naudojame?<select name="active" defaultValue={x.active ? 'on' : 'off'}><option value="on">Taip</option><option value="off">Nebe</option></select></label>}
      <div><button>{x ? 'Išsaugoti' : 'Pridėti'}</button></div>
    </form>
  );
}

export default async function Paslaugos() {
  await requirePage('/administravimas');
  const supabase = await createClient();
  const [{ data: sups }, { data: cons }] = await Promise.all([
    supabase.from('suppliers').select('*').order('name'),
    supabase.from('facility_contracts').select('id,valid_from,valid_to,monthly_eur,file_path'),
  ]);
  const C = new Map(((cons ?? []) as Con[]).map((c) => [c.id, c]));
  const list = ((sups ?? []) as Sup[]).filter((x) => x.active);
  const td = today();
  const now = td.iso;
  const soon = new Date(Date.UTC(td.y, td.m - 1, td.d + 60)).toISOString().slice(0, 10);
  const total = list.reduce((s, x) => s + ((x.contract_id && C.get(x.contract_id)?.monthly_eur) || 0), 0);

  return (
    <>
      <h1>Paslaugos ir sutartys</h1>
      <p className="muted">Kas mums teikia paslaugas, su kuo kalbėti ir kokia sutartis. Iš viso per mėnesį: <b>{fe(total)} €</b>. Raudonai pažymėta tai, ko trūksta, arba sutartis, kuri baigiasi per 60 d.</p>

      <div className="svc-grid">
        {list.map((x) => {
          const c = x.contract_id ? C.get(x.contract_id) : undefined;
          const ends = c?.valid_to && c.valid_to <= soon;
          return (
            <div key={x.id} className="card svc">
              <h2>{x.name}</h2>
              <p>{x.service ?? <span className="over">Paslauga nenurodyta</span>}</p>
              <p className="svc-k">Kontaktai</p>
              {x.contact_person || x.phone || x.email ? (
                <p>{x.contact_person}{x.phone && <><br /><a href={`tel:${x.phone}`}>{x.phone}</a></>}{x.email && <><br /><a href={`mailto:${x.email}`}>{x.email}</a></>}</p>
              ) : <p className="over">Reikia nurodyti</p>}
              <p className="svc-k">Sutartis</p>
              {c ? (
                <p className={ends ? 'over' : ''}>
                  {c.valid_to ? (c.valid_to < now ? `Baigėsi ${c.valid_to}` : `Galioja iki ${c.valid_to}`) : 'Neterminuota'}
                  {c.monthly_eur != null && <> · {fe(c.monthly_eur)} €/mėn.</>}
                  {c.file_path && <form action={openContractFile} style={{ display: 'inline' }}><input type="hidden" name="path" value={c.file_path} /> · <button className="ghost" style={{ padding: '1px 8px' }}>Atidaryti</button></form>}
                </p>
              ) : <p className="over">Sutarties nėra arba neįkelta</p>}
              {x.notes && <p className="muted">{x.notes}</p>}
              <details className="inl"><summary>Keisti</summary><Form x={x} c={c} /></details>
            </div>
          );
        })}
      </div>
      {!list.length && <p className="muted">Paslaugų dar nėra.</p>}

      <div className="card">
        <h2>Pridėti paslaugą</h2>
        <Form />
      </div>
    </>
  );
}

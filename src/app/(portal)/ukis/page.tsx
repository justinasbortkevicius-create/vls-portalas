import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { SupplierForm, type Sup } from './SupplierForm';
import { openContract } from '../sutartys/actions';

export default async function Biuras() {
  const me = await requirePage('/ukis');
  const supabase = await createClient();
  const admin = me.role === 'owner' || me.role === 'facility_admin';
  const seesSuppliers = admin || me.role === 'manager' || me.role === 'accounting';
  // Užsakymai biurui kol kas paslėpti (duomenys lieka, actions.ts nepakeistas).
  const [{ data: sups }, { data: cons }] = await Promise.all([
    seesSuppliers ? supabase.from('suppliers').select('*').eq('active', true).order('category').order('name') : Promise.resolve({ data: [] as Sup[] }),
    seesSuppliers ? supabase.from('facility_contracts').select('supplier_id,file_path,valid_to,created_at').not('supplier_id', 'is', null).order('created_at', { ascending: false })
      : Promise.resolve({ data: [] as { supplier_id: string; file_path: string | null; valid_to: string | null }[] }),
  ]);
  const conOf = (id: string) => (cons ?? []).find((c) => c.supplier_id === id);
  const list = (sups ?? []) as Sup[];

  return (
    <>
      <h1>Biuras</h1>

      {seesSuppliers && (
        <div className="card">
          <h2>Perkamos paslaugos</h2>
          {admin && <details className="inl" style={{ marginBottom: 10 }}><summary>+ Pridėti paslaugą</summary><SupplierForm /></details>}
          <div className="tw"><table>
            <thead><tr><th>Paslauga</th><th>Tiekėjas – ką teikia</th><th>Kontaktinis žmogus</th><th>Kaina</th><th>Sutartis</th></tr></thead>
            <tbody>{list.map((x) => {
              return (
                <tr key={x.id}>
                  <td><b>{x.category ?? '—'}</b></td>
                  <td>{x.name}<div className="muted">{x.service ?? ''}</div>
                    {admin && <details className="inl"><summary>keisti</summary><SupplierForm x={x} /></details>}</td>
                  <td>{x.contact_person ?? <span className="muted">—</span>}
                    {(x.phone || x.email) && <div className="muted">{x.phone && <a href={`tel:${x.phone}`}>{x.phone}</a>}{x.phone && x.email && ' · '}{x.email && <a href={`mailto:${x.email}`}>{x.email}</a>}</div>}</td>
                  <td>{x.price_note ?? <span className="muted">—</span>}</td>
                  <td>{(() => { const c = conOf(x.id); return c?.file_path
                    ? <form action={openContract}><input type="hidden" name="path" value={c.file_path} /><button className="ghost" style={{ padding: '2px 8px', fontSize: 13 }}>Atidaryti</button>{c.valid_to && <span className="muted"> iki {c.valid_to}</span>}</form>
                    : admin ? <a href={`/sutartys?tiekejas=${x.id}`}>+ įkelti</a> : <span className="muted">—</span>; })()}</td>
                </tr>
              );
            })}
              {!list.length && <tr><td colSpan={5} className="muted">Dar nieko nėra.{admin && ' Spausk „+ Pridėti“.'}</td></tr>}
            </tbody>
          </table></div>
        </div>
      )}

    </>
  );
}

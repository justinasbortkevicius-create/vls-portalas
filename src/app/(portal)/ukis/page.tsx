import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { SupplierForm, type Sup } from './SupplierForm';

export default async function Biuras() {
  const me = await requirePage('/ukis');
  const supabase = await createClient();
  const admin = me.role === 'owner' || me.role === 'facility_admin';
  const seesSuppliers = admin || me.role === 'manager' || me.role === 'accounting';
  // Užsakymai biurui kol kas paslėpti (duomenys lieka, actions.ts nepakeistas).
  const [{ data: sups }] = await Promise.all([
    seesSuppliers ? supabase.from('suppliers').select('*').eq('active', true).order('category').order('name') : Promise.resolve({ data: [] as Sup[] }),
  ]);
  const list = (sups ?? []) as Sup[];

  return (
    <>
      <h1>Biuras</h1>

      {seesSuppliers && (
        <div className="card">
          <h2>Perkamos paslaugos</h2>
          {admin && <details className="inl" style={{ marginBottom: 10 }}><summary>+ Pridėti paslaugą</summary><SupplierForm /></details>}
          <div className="tw"><table>
            <thead><tr><th>Paslauga</th><th>Tiekėjas – ką teikia</th><th>Kontaktinis žmogus</th></tr></thead>
            <tbody>{list.map((x) => {
              return (
                <tr key={x.id}>
                  <td><b>{x.category ?? '—'}</b></td>
                  <td>{x.name}<div className="muted">{x.service ?? ''}</div>
                    {admin && <details className="inl"><summary>keisti</summary><SupplierForm x={x} /></details>}</td>
                  <td>{x.contact_person ?? <span className="muted">—</span>}
                    {(x.phone || x.email) && <div className="muted">{x.phone && <a href={`tel:${x.phone}`}>{x.phone}</a>}{x.phone && x.email && ' · '}{x.email && <a href={`mailto:${x.email}`}>{x.email}</a>}</div>}</td>
                </tr>
              );
            })}
              {!list.length && <tr><td colSpan={3} className="muted">Dar nieko nėra.{admin && ' Spausk „+ Pridėti“.'}</td></tr>}
            </tbody>
          </table></div>
        </div>
      )}

    </>
  );
}

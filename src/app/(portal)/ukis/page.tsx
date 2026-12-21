import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { SupplierForm, type Sup } from './SupplierForm';
import { openContract, rescanContract } from '../sutartys/actions';

export default async function Biuras() {
  const me = await requirePage('/ukis');
  const supabase = await createClient();
  const admin = me.role === 'owner' || me.role === 'facility_admin';
  const seesSuppliers = admin || me.role === 'manager' || me.role === 'accounting';
  // Užsakymai biurui kol kas paslėpti (duomenys lieka, actions.ts nepakeistas).
  const [{ data: sups }, { data: cons }] = await Promise.all([
    seesSuppliers ? supabase.from('suppliers').select('*').eq('active', true).order('category').order('name') : Promise.resolve({ data: [] as Sup[] }),
    seesSuppliers ? supabase.from('facility_contracts').select('id,supplier_id,file_path,valid_to,notes,created_at').not('supplier_id', 'is', null).order('created_at', { ascending: false })
      : Promise.resolve({ data: [] as { id: string; supplier_id: string; file_path: string | null; valid_to: string | null; notes: string | null }[] }),
  ]);
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const soon = new Date(now.getTime() + 60 * 86400000).toISOString().slice(0, 10);
  const docsOf = (id: string) => (cons ?? []).filter((c) => c.supplier_id === id);
  // Pagrindinis dokumentas – su vėliausiu galiojimu (arba naujausias); galiojimas – vėliausias iš visų dokumentų.
  const conOf = (id: string) => { const d = docsOf(id); if (!d.length) return undefined; const vt = d.map((c) => c.valid_to).filter(Boolean).sort().pop() ?? null; return { ...d[0], valid_to: vt, notes: d.every((c) => c.notes === 'Kontaktų sutartyje nėra') ? 'Kontaktų sutartyje nėra' : null }; };
  const list = (sups ?? []) as Sup[];

  return (
    <>
      <h1>Biuras</h1>

      {seesSuppliers && (
        <div className="card">
          <h2>Perkamos paslaugos</h2>
          {admin && <details className="inl" style={{ marginBottom: 10 }}><summary>+ Pridėti paslaugą</summary><SupplierForm /></details>}
          <div className="tw"><table>
            <thead><tr><th>Paslauga</th><th>Tiekėjas – ką teikia</th><th>Kontaktinis žmogus</th><th>Kaina</th><th>Sutartis galioja iki</th><th>Sutartis</th></tr></thead>
            <tbody>{list.map((x) => {
              return (
                <tr key={x.id}>
                  <td><b>{x.category ?? '—'}</b></td>
                  <td>{x.name}<div className="muted">{x.service ?? ''}</div>
                    {admin && <details className="inl"><summary>keisti</summary><SupplierForm x={x} /></details>}</td>
                  <td>{x.contact_person ?? <span className="muted">{conOf(x.id)?.notes === 'Kontaktų sutartyje nėra' ? 'sutartyje nenurodyta' : '—'}</span>}
                    {(x.phone || x.email) && <div className="muted">{x.phone && <a href={`tel:${x.phone}`}>{x.phone}</a>}{x.phone && x.email && ' · '}{x.email && <a href={`mailto:${x.email}`}>{x.email}</a>}</div>}</td>
                  <td>{x.price_note ?? <span className="muted">—</span>}</td>
                  <td>{(() => { const c = conOf(x.id); if (!c) return <span className="muted">—</span>;
                    return c.valid_to ? <span className={c.valid_to <= soon ? 'over' : ''}>{c.valid_to < today ? `baigėsi ${c.valid_to}` : c.valid_to}</span> : <span className="muted">neterminuota</span>; })()}</td>
                  <td>{(() => { const c = conOf(x.id); return c?.file_path
                    ? <form action={openContract}><input type="hidden" name="path" value={c.file_path} /><button className="ghost" style={{ padding: '2px 8px', fontSize: 13 }}>Atidaryti</button>{docsOf(x.id).length > 1 && <> <a href="/sutartys">+{docsOf(x.id).length - 1} priedai</a></>}</form>
                    : admin ? <a href={`/sutartys?tiekejas=${x.id}`}>+ įkelti</a> : <span className="muted">—</span>; })()}
                    {admin && conOf(x.id)?.file_path && <form action={rescanContract}><input type="hidden" name="id" value={conOf(x.id)!.id} /><input type="hidden" name="back" value="/ukis" /><button className="ghost" style={{ padding: '2px 8px', fontSize: 12 }}>Nuskaityti</button></form>}</td>
                </tr>
              );
            })}
              {!list.length && <tr><td colSpan={6} className="muted">Dar nieko nėra.{admin && ' Spausk „+ Pridėti“.'}</td></tr>}
            </tbody>
          </table></div>
        </div>
      )}

    </>
  );
}

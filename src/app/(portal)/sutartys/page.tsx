import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { openContract, rescanContract, saveContract, uploadContract } from './actions';

type Con = { id: string; title: string; counterparty: string | null; valid_from: string | null; valid_to: string | null; file_path: string | null; supplier_id: string | null; notes: string | null; created_at: string };
const sm = { padding: '2px 8px', fontSize: 13 };

export default async function Sutartys({ searchParams }: { searchParams: Promise<{ tiekejas?: string }> }) {
  const me = await requirePage('/sutartys');
  const { tiekejas } = await searchParams;
  const supabase = await createClient();
  const admin = me.role === 'owner' || me.role === 'facility_admin';
  const [{ data: cons }, { data: sups }] = await Promise.all([
    supabase.from('facility_contracts').select('*'),
    supabase.from('suppliers').select('id,name').eq('active', true).order('name'),
  ]);
  const supName = (id: string | null) => sups?.find((x) => x.id === id)?.name;
  const list = ((cons ?? []) as Con[]).sort((a, b) => (supName(a.supplier_id) ?? a.counterparty ?? '').localeCompare(supName(b.supplier_id) ?? b.counterparty ?? '') || a.created_at.localeCompare(b.created_at));
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const soon = new Date(now.getTime() + 60 * 86400000).toISOString().slice(0, 10);
  const supSelect = (v?: string | null) => (
    <select name="supplier_id" defaultValue={v ?? ''}><option value="">— nustatyti iš sutarties —</option>{(sups ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
  );

  return (
    <>
      <h1>Sutartys</h1>

      {admin && (
        <div className="card">
          <form action={uploadContract} className="row">
            <label>Įkelti sutartį ir priedus (galima kelis failus)<input type="file" name="file" multiple required accept="application/pdf,image/*" /></label>
            <label>Tiekėjas{supSelect(tiekejas)}</label>
            <button>Įkelti</button>
          </form>
          <p className="muted" style={{ margin: '6px 0 0' }}>Šalis, dalykas ir galiojimas nuskaitomi automatiškai. Tiekėjo paslauga ir kontaktai Biure užpildomi, jei ten tušti.</p>
        </div>
      )}

      <div className="card">
        <div className="tw"><table>
          <thead><tr><th>Tiekėjas / šalis</th><th>Kas tai</th><th>Galioja iki</th><th>Failas</th></tr></thead>
          <tbody>{list.map((c) => (
            <tr key={c.id}>
              <td><b>{supName(c.supplier_id) ?? c.counterparty ?? '—'}</b></td>
              <td>{c.title}{c.notes && <div className="over" style={{ fontSize: 13 }}>{c.notes}</div>}
                {admin && <details className="inl"><summary>keisti</summary>
                  <form action={saveContract} className="svc-form"><input type="hidden" name="id" value={c.id} />
                    <label>Tiekėjas{supSelect(c.supplier_id)}</label>
                    <label>Šalis (jei ne tiekėjas)<input name="counterparty" defaultValue={c.counterparty ?? ''} /></label>
                    <label className="wide">Kas tai<input name="title" required defaultValue={c.title} /></label>
                    <label>Galioja iki<input type="date" name="valid_to" defaultValue={c.valid_to ?? ''} /></label>
                    <div className="row" style={{ gap: 8 }}><button>Išsaugoti</button><a href="/sutartys" className="btn-link">Atšaukti</a></div>
                  </form></details>}</td>
              <td className={c.valid_to && c.valid_to <= soon ? 'over' : ''}>{c.valid_to ? (c.valid_to < today ? `baigėsi ${c.valid_to}` : c.valid_to) : <span className="muted">neterminuota</span>}</td>
              <td>{c.file_path && <form action={openContract} className="row" style={{ gap: 4 }}><input type="hidden" name="path" value={c.file_path} />
                <button className="ghost" style={sm}>Atidaryti</button><button className="ghost" style={sm} name="dl" value="1">⬇</button></form>}
                {admin && c.file_path && <form action={rescanContract}><input type="hidden" name="id" value={c.id} /><button className="ghost" style={sm}>Nuskaityti dar kartą</button></form>}</td>
            </tr>))}
            {!list.length && <tr><td colSpan={4} className="muted">Sutarčių dar nėra.</td></tr>}
          </tbody>
        </table></div>
        <p className="muted" style={{ marginTop: 8 }}>Raudonai – baigiasi per 60 d. arba jau baigėsi.</p>
      </div>
    </>
  );
}

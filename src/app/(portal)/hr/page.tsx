import { requirePage, logAction } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { addEmployee, decideLeave, requestLeave } from './actions';

const TYPES = ['Kasmetinės atostogos', 'Nemokamos atostogos', 'Mokymosi atostogos', 'Liga', 'Komandiruotė', 'Kita'];

export default async function Hr() {
  const me = await requirePage('/hr');
  const supabase = await createClient();
  const hr = me.role === 'owner' || me.role === 'hr';
  // RLS: HR ir savininkas mato visus; vadovas – visus atostogų prašymus; darbuotojas – tik savo.
  const [{ data: leaves }, { data: emps }, { data: people }] = await Promise.all([
    supabase.from('hr_leave_requests').select('*').order('date_from', { ascending: false }).limit(200),
    hr ? supabase.from('hr_employees').select('*').order('full_name') : Promise.resolve({ data: [] as never[] }),
    supabase.from('profiles').select('id,full_name,email'),
  ]);
  if (hr) await logAction('view', 'hr_employees');
  const name = (id: string) => { const p = people?.find((x) => x.id === id); return p?.full_name ?? p?.email ?? (id === me.id ? 'Aš' : '—'); };

  return (
    <>
      <h1>HR ir atostogos</h1>
      <div className="card">
        <h2>Atostogų prašymas</h2>
        <p className="muted">Prašymas nueina tvirtinti, patvirtinus apie jį automatiškai informuojama buhalterija.</p>
        <form action={requestLeave} className="row">
          <label>Tipas<select name="type">{TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label>Nuo<input type="date" name="date_from" required /></label>
          <label>Iki<input type="date" name="date_to" required /></label>
          <label>Komentaras<input name="comment" /></label>
          <button>Pateikti</button>
        </form>
      </div>

      <div className="card">
        <h2>{hr || me.role === 'manager' ? 'Atostogos ir neatvykimai' : me.role === 'accounting' ? 'Patvirtintos atostogos' : 'Mano prašymai'}</h2>
        <div className="tw"><table>
          <thead><tr><th>Darbuotojas</th><th>Tipas</th><th>Nuo</th><th>Iki</th><th>Komentaras</th><th>Būsena</th></tr></thead>
          <tbody>{(leaves ?? []).map((l) => (
            <tr key={l.id}><td>{name(l.user_id)}</td><td>{l.type}</td><td>{l.date_from}</td><td>{l.date_to}</td><td>{l.comment ?? '—'}</td>
              <td>{hr && l.status === 'Pateikta' ? (
                <form action={decideLeave} className="row"><input type="hidden" name="id" value={l.id} />
                  <button name="status" value="Patvirtinta">Patvirtinti</button><button className="ghost" name="status" value="Atmesta">Atmesti</button></form>
              ) : l.status}</td></tr>))}
            {!leaves?.length && <tr><td colSpan={6} className="muted">Prašymų nėra.</td></tr>}
          </tbody>
        </table></div>
      </div>

      {hr && (
        <div className="card">
          <h2>Darbuotojai</h2>
          <p className="muted">Matoma tik HR ir savininkui. Kiekviena peržiūra įrašoma į veiksmų žurnalą.</p>
          <form action={addEmployee} className="row" style={{ margin: '10px 0' }}>
            <label>Vardas, pavardė<input name="full_name" required /></label>
            <label>Pareigybė<input name="position" /></label>
            <label>Lygis<input name="level" style={{ width: 60 }} /></label>
            <label>Pradžia<input type="date" name="start_date" /></label>
            <label>El. paštas<input type="email" name="email" /></label>
            <label>Telefonas<input name="phone" /></label>
            <button>Pridėti</button>
          </form>
          <div className="tw"><table>
            <thead><tr><th>Vardas</th><th>Pareigybė</th><th className="r">Lygis</th><th>Pradžia</th><th>El. paštas</th><th>Telefonas</th></tr></thead>
            <tbody>{(emps ?? []).map((e) => <tr key={e.id}><td>{e.full_name}</td><td>{e.position ?? '—'}</td><td className="r">{e.level ?? '—'}</td><td>{e.start_date ?? '—'}</td><td>{e.email ?? '—'}</td><td>{e.phone ?? '—'}</td></tr>)}
              {!emps?.length && <tr><td colSpan={6} className="muted">Darbuotojų kortelių dar nėra.</td></tr>}
            </tbody>
          </table></div>
        </div>
      )}
    </>
  );
}

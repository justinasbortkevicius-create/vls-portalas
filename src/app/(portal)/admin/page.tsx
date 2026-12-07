import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { ROLE_LABEL, type Role } from '@/lib/roles';
import { invite, setActive, setRole } from './actions';

export default async function Admin() {
  const me = await requirePage('/admin');
  const owner = me.role === 'owner';
  const supabase = await createClient();
  const [{ data: users }, { data: log }] = await Promise.all([
    supabase.from('profiles').select('*').order('email'),
    owner ? supabase.from('audit_log').select('*').order('at', { ascending: false }).limit(200) : Promise.resolve({ data: [] as never[] }),
  ]);
  const roles = (owner ? Object.keys(ROLE_LABEL) : ['employee']) as Role[];
  const who = (id: string | null) => users?.find((u) => u.id === id)?.email ?? '—';

  return (
    <>
      <h1>Vartotojai ir prieigos</h1>
      <div className="card">
        <h2>Pakviesti</h2>
        <p className="muted">Žmogus gaus el. laišką su nuoroda. {owner ? '' : 'Ūkio administratorius gali kviesti tik darbuotojus.'}</p>
        <form action={invite} className="row">
          <label>El. paštas<input type="email" name="email" required /></label>
          <label>Vardas, pavardė<input name="full_name" /></label>
          <label>Rolė<select name="role">{roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></label>
          <button>Siųsti kvietimą</button>
        </form>
      </div>
      <div className="card">
        <h2>Vartotojai</h2>
        <div className="tw"><table>
          <thead><tr><th>El. paštas</th><th>Vardas</th><th>Rolė</th><th>Būsena</th></tr></thead>
          <tbody>{(users ?? []).map((u) => (
            <tr key={u.id}><td>{u.email}</td><td>{u.full_name ?? '—'}</td>
              <td>{owner && u.id !== me.id ? (
                <form action={setRole} className="row"><input type="hidden" name="id" value={u.id} />
                  <select name="role" defaultValue={u.role}>{(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
                  <button className="ghost">Keisti</button></form>) : ROLE_LABEL[u.role as Role]}</td>
              <td>{u.id !== me.id && (owner || u.role === 'employee') ? (
                <form action={setActive}><input type="hidden" name="id" value={u.id} /><input type="hidden" name="active" value={String(!u.active)} />
                  <button className="ghost">{u.active ? 'Išjungti' : 'Įjungti'}</button></form>) : (u.active ? 'Aktyvus' : 'Išjungtas')}</td></tr>))}
          </tbody>
        </table></div>
      </div>
      {owner && (
        <div className="card">
          <h2>Veiksmų žurnalas</h2>
          <div className="tw"><table>
            <thead><tr><th>Laikas</th><th>Kas</th><th>Veiksmas</th><th>Kur</th></tr></thead>
            <tbody>{(log ?? []).map((l) => <tr key={l.id}><td>{new Date(l.at).toLocaleString('lt-LT')}</td><td>{who(l.user_id)}</td><td>{l.action}</td><td>{l.object}</td></tr>)}</tbody>
          </table></div>
        </div>
      )}
    </>
  );
}

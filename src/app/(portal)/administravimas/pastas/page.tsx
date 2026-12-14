import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { today } from '@/lib/admin';
import { addMail } from '../actions';

export default async function Pastas() {
  await requirePage('/administravimas');
  const supabase = await createClient();
  const { data: rows } = await supabase.from('mail_log').select('*').order('date', { ascending: false }).order('created_at', { ascending: false }).limit(200);
  return (
    <>
      <h1>Paštas ir siuntos</h1>
      <p className="muted">Kiekvienas gautas ir išsiųstas laiškas, dokumentas ar siunta. Skenuotą dokumentą galima prisegti.</p>
      <div className="card">
        <form action={addMail} className="row">
          <label>Data<input type="date" name="date" defaultValue={today().iso} /></label>
          <label>Kryptis<select name="direction"><option>Gautas</option><option>Išsiųstas</option></select></label>
          <label>Tipas<select name="kind"><option>Laiškas</option><option>Dokumentas</option><option>Siunta</option></select></label>
          <label>Nuo ko / kam<input name="counterparty" required /></label>
          <label>Kas tai<input name="subject" /></label>
          <label>Siuntos nr.<input name="tracking" /></label>
          <label>Kam perduota / kas siuntė<input name="handed_to" /></label>
          <label>Skenas<input type="file" name="file" /></label>
          <button>Įrašyti</button>
        </form>
      </div>
      <div className="tw"><table>
        <thead><tr><th>Data</th><th>Kryptis</th><th>Tipas</th><th>Nuo ko / kam</th><th>Kas tai</th><th>Siuntos nr.</th><th>Perduota</th><th>Skenas</th></tr></thead>
        <tbody>{(rows ?? []).map((r) => (
          <tr key={r.id}><td>{r.date}</td><td>{r.direction}</td><td>{r.kind}</td><td>{r.counterparty ?? '—'}</td><td>{r.subject ?? '—'}</td><td>{r.tracking ?? '—'}</td><td>{r.handed_to ?? '—'}</td><td>{r.file_path ? 'Yra' : '—'}</td></tr>))}
          {!rows?.length && <tr><td colSpan={8} className="muted">Įrašų nėra.</td></tr>}
        </tbody>
      </table></div>
    </>
  );
}

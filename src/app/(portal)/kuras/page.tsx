import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { fe, fh } from '@/lib/format';
import { addFuel } from './actions';

export default async function Kuras() {
  const me = await requirePage('/kuras');
  const supabase = await createClient();
  const admin = me.role === 'owner' || me.role === 'facility_admin';
  const { data } = await supabase.from('fuel_reports').select('*').order('period', { ascending: false }).limit(300);
  const rows = data ?? [];
  const byPeriod = new Map<string, { l: number; e: number; km: number }>();
  rows.forEach((r) => { const x = byPeriod.get(r.period) ?? { l: 0, e: 0, km: 0 }; x.l += Number(r.liters ?? 0); x.e += Number(r.amount_eur ?? 0); x.km += Number(r.km ?? 0); byPeriod.set(r.period, x); });

  return (
    <>
      <h1>Kuro ataskaitos</h1>
      {admin && (
        <div className="card noprint">
          <h2>Įkelti ataskaitą</h2>
          <form action={addFuel} className="row">
            <label>Mėnuo<input type="month" name="period" required /></label>
            <label>Automobilis<input name="vehicle" placeholder="valst. nr." /></label>
            <label>Vairuotojas<input name="driver" /></label>
            <label>Litrai<input name="liters" style={{ width: 80 }} /></label>
            <label>Suma €<input name="amount_eur" style={{ width: 90 }} /></label>
            <label>Km<input name="km" style={{ width: 80 }} /></label>
            <label>Failas (PDF, Excel)<input type="file" name="file" /></label>
            <button>Įkelti</button>
          </form>
        </div>
      )}
      <div className="card">
        <h2>Suvestinė pagal mėnesį</h2>
        <div className="tw"><table>
          <thead><tr><th>Mėnuo</th><th className="r">Litrai</th><th className="r">Suma €</th><th className="r">Km</th><th className="r">l/100 km</th></tr></thead>
          <tbody>{[...byPeriod.entries()].map(([p, x]) => (
            <tr key={p}><td>{p}</td><td className="r">{fh(x.l)}</td><td className="r">{fe(x.e)}</td><td className="r">{fh(x.km)}</td><td className="r">{x.km ? fh((x.l / x.km) * 100) : '—'}</td></tr>))}
            {!rows.length && <tr><td colSpan={5} className="muted">Ataskaitų dar neįkelta.</td></tr>}
          </tbody>
        </table></div>
      </div>
      <div className="card">
        <h2>Įrašai</h2>
        <div className="tw"><table>
          <thead><tr><th>Mėnuo</th><th>Automobilis</th><th>Vairuotojas</th><th className="r">Litrai</th><th className="r">Suma €</th><th className="r">Km</th><th>Failas</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}><td>{r.period}</td><td>{r.vehicle ?? '—'}</td><td>{r.driver ?? '—'}</td><td className="r">{fh(r.liters)}</td><td className="r">{fe(r.amount_eur)}</td><td className="r">{fh(r.km)}</td><td>{r.file_path ? 'Yra' : '—'}</td></tr>))}
          </tbody>
        </table></div>
      </div>
    </>
  );
}

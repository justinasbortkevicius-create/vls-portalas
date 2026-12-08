import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { loadTasks } from '@/lib/tasks';
import { fe, fh } from '@/lib/format';
import { saveBudget } from './actions';

type Budget = { monday_id: string; biudzetas_val: number | null; biudzetas_eur: number | null };
const pct = (f: number, b: number | null) => (b ? Math.round((f / b) * 100) : null);

export default async function Projektai({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requirePage('/projektai');
  const sp = await searchParams;
  const showEur = me.role === 'owner' || me.role === 'shareholder';
  const canEdit = me.role === 'owner' || me.role === 'manager';

  let data: Awaited<ReturnType<typeof loadTasks>>;
  try {
    data = await loadTasks({ includeRates: showEur });
  } catch (e) {
    return (<><h1>Projektai</h1><div className="notice">Nepavyko gauti duomenų iš Monday. {(e as Error).message}</div></>);
  }
  const supabase = await createClient();
  const { data: b, error: be } = await supabase.from('project_budgets').select('monday_id,biudzetas_val,biudzetas_eur');
  const B = new Map(((b ?? []) as Budget[]).map((x) => [x.monday_id, x]));

  const rows = data.projects
    .map((p) => {
      const ts = data.tasks.filter((t) => t.projektoId === p.id);
      const bud = B.get(p.id);
      const fakt = ts.reduce((s, t) => s + t.faktas, 0), eur = ts.reduce((s, t) => s + (t.eur ?? 0), 0);
      return {
        ...p, uzd: ts.length, aktyvios: ts.filter((t) => t.busena === 'aktyvi').length, veluoja: ts.filter((t) => t.veluoja).length,
        plan: ts.reduce((s, t) => s + (t.planuota ?? 0), 0), fakt, eur,
        bval: bud?.biudzetas_val ?? null, beur: bud?.biudzetas_eur ?? null,
      };
    })
    .filter((p) => (sp.visi ? true : !/archive|archyv|finished|inactive|trash/i.test(p.grupe)))
    .filter((p) => !sp.tipas || p.tipas === sp.tipas)
    .sort((a, b) => b.fakt - a.fakt || a.pavadinimas.localeCompare(b.pavadinimas, 'lt'));

  const tot = { fakt: rows.reduce((s, r) => s + r.fakt, 0), eur: rows.reduce((s, r) => s + r.eur, 0), bval: rows.reduce((s, r) => s + (r.bval ?? 0), 0), beur: rows.reduce((s, r) => s + (r.beur ?? 0), 0), ve: rows.reduce((s, r) => s + r.veluoja, 0) };

  return (
    <>
      <div>
        <h1>Projektai</h1>
        <p className="muted">Projektai iš Monday (Prefab ir Renovacija). Faktas – Timesheets valandos per projekto užduotis{showEur ? ', vertė pagal darbuotojų įkainius' : ''}. Biudžetą įveda vadovas ar savininkas.</p>
      </div>
      {be && <div className="notice">Biudžetų lentelė dar nesukurta duomenų bazėje (reikia paleisti SQL). {be.message}</div>}

      <form className="row noprint">
        <label>Tipas<select name="tipas" defaultValue={sp.tipas ?? ''}><option value="">Visi</option><option>Prefab</option><option>Renovacija</option></select></label>
        <label><span><input type="checkbox" name="visi" value="1" defaultChecked={!!sp.visi} /> Rodyti ir archyvinius</span></label>
        <button type="submit">Rodyti</button>
      </form>

      <div className="kpis">
        <div className="card kpi"><span className="muted">Projektų</span><span className="n">{rows.length}</span></div>
        <div className="card kpi"><span className="muted">Faktas / biudžetas, val.</span><span className="n">{fh(tot.fakt)} / {fh(tot.bval || null)}</span></div>
        {showEur && <div className="card kpi"><span className="muted">Faktas / biudžetas, EUR</span><span className="n">{fe(tot.eur)} / {fe(tot.beur || null)}</span></div>}
        <div className="card kpi"><span className="muted">Vėluojančių užduočių</span><span className={`n ${tot.ve ? 'over' : ''}`}>{tot.ve}</span></div>
      </div>

      <div className="card tw">
        <table>
          <thead><tr>
            <th>Projektas</th><th>Tipas</th><th>Stadija</th><th className="r">Užd. (aktyv./vėl.)</th><th className="r">Plan. val.</th>
            <th className="r">Biudž. val.</th><th className="r">Fakt. val.</th><th className="r">%</th>
            {showEur && <><th className="r">Biudž. EUR</th><th className="r">Fakt. EUR</th><th className="r">%</th></>}
            {canEdit && <th>Biudžetas</th>}
          </tr></thead>
          <tbody>
            {rows.map((r) => {
              const pv = pct(r.fakt, r.bval), pe = pct(r.eur, r.beur);
              return (
                <tr key={r.id}>
                  <td><a href={`/uzduotys?f=visos&projektas=${encodeURIComponent(r.pavadinimas)}`}>{r.pavadinimas}</a>{r.kodas && <span className="muted"> · {r.kodas}</span>}</td>
                  <td>{r.tipas}</td><td>{r.stadija || '—'}</td>
                  <td className="r">{r.uzd} ({r.aktyvios}/<span className={r.veluoja ? 'over' : ''}>{r.veluoja}</span>)</td>
                  <td className="r">{fh(r.plan || null)}</td><td className="r">{fh(r.bval)}</td><td className="r">{fh(r.fakt)}</td>
                  <td className={`r ${pv != null && pv > 100 ? 'over' : ''}`}>{pv == null ? '—' : `${pv} %`}</td>
                  {showEur && <><td className="r">{fe(r.beur)}</td><td className="r">{fe(r.eur)}</td><td className={`r ${pe != null && pe > 100 ? 'over' : ''}`}>{pe == null ? '—' : `${pe} %`}</td></>}
                  {canEdit && (
                    <td>
                      <form action={saveBudget} className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                        <input type="hidden" name="id" value={r.id} /><input type="hidden" name="projektas" value={r.pavadinimas} />
                        <input name="val" defaultValue={r.bval ?? ''} placeholder="val." style={{ width: 70 }} />
                        {showEur && <input name="eur" defaultValue={r.beur ?? ''} placeholder="EUR" style={{ width: 90 }} />}
                        {!showEur && <input type="hidden" name="eur" value={r.beur ?? ''} />}
                        <button className="ghost" type="submit">Išsaugoti</button>
                      </form>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted">Faktas skaičiuojamas tik iš valandų, įvestų per Timesheets ir susietų su projekto užduotimi. Kol valandos nepildomos, faktas bus 0.</p>
    </>
  );
}

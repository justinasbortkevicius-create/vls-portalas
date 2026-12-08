import { requirePage } from '@/lib/session';
import { loadReport, LAIK_LABEL, norm, type Laik } from '@/lib/report';
import { fe, fh } from '@/lib/format';

const NG = ['Projektas', 'Rietuva', 'Investicija (R&D)', 'Vidiniai', 'Nepriskirta'];

export default async function Veikla({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requirePage('/veikla');
  const sp = await searchParams;
  const laik = (sp.laik && sp.laik in LAIK_LABEL ? sp.laik : 'sav') as Laik;
  // Įkainius ir EUR mato tik savininkas ir akcininkas.
  const showEur = me.role === 'owner' || me.role === 'shareholder';

  let r: Awaited<ReturnType<typeof loadReport>>;
  try {
    r = await loadReport({ laik, zmogus: sp.zmogus || undefined, ng: sp.ng || undefined, includeRates: showEur });
  } catch (e) {
    return (<><h1>Veiklos ataskaita</h1><div className="notice">Nepavyko gauti duomenų iš Monday. {(e as Error).message}</div></>);
  }
  const { kpi, team, benef, planfact, entries, range } = r;
  const maxVal = Math.max(0, ...team.map((t) => t.val));
  const groups = team.map((t) => ({ t, rows: entries.filter((e) => norm(e.darbuotojas) === norm(t.darbuotojas)) })).filter((g) => g.rows.length);
  const cols = showEur ? 8 : 7;
  const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['Data', 'Darbuotojas', 'Projektas', 'Užduotis', 'Naudos gavėjas', 'Veiklos tipas', 'Ką padarė', 'Val.', ...(showEur ? ['Įkainis', 'EUR'] : [])];
  const csv = '\ufeff' + [head, ...entries.map((e) => [e.data, e.darbuotojas, e.projektas, e.uzduotis, e.naudos_gavejas, e.veiklos_tipas, e.rezultatas, String(e.val).replace('.', ','), ...(showEur ? [e.ikainis ?? '', e.eur == null ? '' : String(e.eur).replace('.', ',')] : [])])].map((r) => r.map(cell).join(';')).join('\n');

  return (
    <>
      <div>
        <h1>Veiklos ataskaita</h1>
        <p className="muted">{LAIK_LABEL[laik]}{range ? ` (${range[0]} – ${range[1]})` : ''} · {sp.zmogus || 'Visi darbuotojai'} · {sp.ng || 'Visi naudos gavėjai'}</p>
      </div>

      <form className="row noprint">
        <label>Laikotarpis<select name="laik" defaultValue={laik}>{Object.entries(LAIK_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Darbuotojas<select name="zmogus" defaultValue={sp.zmogus ?? ''}><option value="">Visi</option>{r.rates.map((n) => <option key={n}>{n}</option>)}</select></label>
        <label>Naudos gavėjas<select name="ng" defaultValue={sp.ng ?? ''}><option value="">Visi</option>{NG.map((n) => <option key={n}>{n}</option>)}</select></label>
        <button type="submit">Rodyti</button>
        <a className="badge" href="/veikla/israsas">Detalus išrašas (PDF)</a>
        <a className="badge" download={`valandos-${range ? range[0] + '_' + range[1] : 'visos'}.csv`} href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}>Atsisiųsti Excel (CSV)</a>
      </form>

      <p>{kpi.val > 0
        ? `Įvesta ${fh(kpi.val)} val.${showEur ? `, darbo vertė ${fe(kpi.eur)} EUR` : ''}. Valandas pildė ${kpi.pilde} iš ${kpi.sekami} sekamų darbuotojų${benef[0] ? `, daugiausia laiko: ${benef[0].naudos_gavejas} (${fh(benef[0].dalis)} %)` : ''}.`
        : `Per šį laikotarpį valandų įrašų nėra. Pildė 0 iš ${kpi.sekami} sekamų darbuotojų.`}</p>

      <div className="kpis">
        <div className="card kpi"><span className="muted">Valandos</span><span className="n">{fh(kpi.val)}</span></div>
        {showEur && <div className="card kpi"><span className="muted">Darbo vertė, EUR</span><span className="n">{fe(kpi.eur)}</span></div>}
        <div className="card kpi"><span className="muted">Pildė (iš sekamų)</span><span className="n">{kpi.pilde} / {kpi.sekami}</span></div>
        <div className="card kpi"><span className="muted">Užduočių su valandomis</span><span className="n">{kpi.uzduotys}</span></div>
      </div>

      <div className="two">
        <div className="card">
          <h2>Apkrova pagal darbuotoją, val.</h2>
          {team.filter((t) => t.sekamas || t.val > 0).map((t) => (
            <div className="bar" key={t.darbuotojas}><span>{t.darbuotojas}</span><div className="track"><div className="fill" style={{ width: maxVal ? `${(t.val / maxVal) * 100}%` : 0 }} /></div><span style={{ textAlign: 'right' }}>{fh(t.val)}</span></div>
          ))}
        </div>
        <div className="card">
          <h2>Pagal naudos gavėją</h2>
          <div className="tw"><table>
            <thead><tr><th>Naudos gavėjas</th><th className="r">Val.</th>{showEur && <th className="r">EUR</th>}<th className="r">Dalis</th></tr></thead>
            <tbody>{benef.length ? benef.map((b) => <tr key={b.naudos_gavejas}><td>{b.naudos_gavejas}</td><td className="r">{fh(b.val)}</td>{showEur && <td className="r">{fe(b.eur)}</td>}<td className="r">{fh(b.dalis)} %</td></tr>)
              : <tr><td colSpan={4} className="muted">Valandų nėra.</td></tr>}</tbody>
          </table></div>
        </div>
      </div>

      <div className="card">
        <h2>Struktūra ir užimtumas</h2>
        <div className="tw"><table>
          <thead><tr><th>Darbuotojas</th><th>Pareigybė</th><th className="r">Lygis</th>{showEur && <th className="r">Įkainis €/val.</th>}<th className="r">Aktyvios užd.</th><th className="r">Val.</th>{showEur && <th className="r">EUR</th>}</tr></thead>
          <tbody>{team.map((t) => (
            <tr key={t.darbuotojas}><td>{t.darbuotojas}{!t.sekamas && <span className="muted"> (nesekamas)</span>}</td><td>{t.pareigybe || 'Reikia nurodyti'}</td><td className="r">{t.lygis ?? 'Reikia nurodyti'}</td>{showEur && <td className="r">{fe(t.ikainis)}</td>}<td className="r">{t.aktyvios}</td><td className="r">{fh(t.val)}</td>{showEur && <td className="r">{fe(t.eur)}</td>}</tr>
          ))}</tbody>
        </table></div>
      </div>

      <div className="card">
        <h2>Kas ką daro dabar: planas prieš faktą</h2>
        <p className="muted">Neužbaigtos Prefab užduotys. Faktas – visos užduočiai įvestos valandos.</p>
        <div className="tw"><table>
          <thead><tr><th>Atsakingas</th><th>Užduotis</th><th>Projektas</th><th>Veiklos tipas</th><th>Būsena</th><th>Terminas</th><th className="r">Plan. val.</th><th className="r">Fakt. val.</th></tr></thead>
          <tbody>{planfact.length ? planfact.map((p) => (
            <tr key={p.id}><td>{p.atsakingas}</td><td>{p.uzduotis}</td><td>{p.projektas || '—'}</td><td>{p.veiklos_tipas || '—'}</td><td>{p.statusas || '—'}</td><td>{p.terminas || '—'}</td><td className="r">{fh(p.planuota)}</td><td className={'r' + (p.planuota != null && p.faktas > p.planuota ? ' over' : '')}>{fh(p.faktas)}</td></tr>
          )) : <tr><td colSpan={8} className="muted">Neužbaigtų užduočių nėra.</td></tr>}</tbody>
        </table></div>
      </div>

      <div className="card">
        <h2>Valandų ataskaita</h2>
        <div className="tw"><table>
          <thead><tr><th>Data</th><th>Užduotis</th><th>Projektas</th><th>Naudos gavėjas</th><th>Veiklos tipas</th><th>Rezultatas</th><th className="r">Val.</th>{showEur && <th className="r">EUR</th>}</tr></thead>
          <tbody>
            {groups.length === 0 && <tr><td colSpan={cols} className="muted">Valandų įrašų nėra. Darbuotojai juos pildo per Monday formą „Įvesti valandas“.</td></tr>}
            {groups.map(({ t, rows }) => [
              <tr key={t.darbuotojas + '-h'} className="grp"><td colSpan={cols}>{t.darbuotojas} · {t.pareigybe || 'pareigybė nenurodyta'} (lygis {t.lygis ?? 'nenurodytas'}){showEur ? ` · ${t.ikainis == null ? 'įkainis nenurodytas' : fe(t.ikainis) + ' €/val.'}` : ''}</td></tr>,
              ...rows.map((e) => <tr key={e.id}><td>{e.data || '—'}</td><td>{e.uzduotis}</td><td>{e.projektas || '—'}</td><td>{e.naudos_gavejas}</td><td>{e.veiklos_tipas || '—'}</td><td>{e.rezultatas || '—'}</td><td className="r">{fh(e.val)}</td>{showEur && <td className="r">{fe(e.eur)}</td>}</tr>),
              <tr key={t.darbuotojas + '-s'} className="sum"><td colSpan={6}>Iš viso {t.darbuotojas}</td><td className="r">{fh(t.val)}</td>{showEur && <td className="r">{fe(t.eur)}</td>}</tr>,
            ])}
            {groups.length > 0 && <tr className="total"><td colSpan={6}>IŠ VISO</td><td className="r">{fh(kpi.val)}</td>{showEur && <td className="r">{fe(kpi.eur)}</td>}</tr>}
          </tbody>
        </table></div>
      </div>
    </>
  );
}

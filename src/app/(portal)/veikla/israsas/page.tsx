import { requirePage } from '@/lib/session';
import { loadReport, LAIK_LABEL, norm, periodRange } from '@/lib/report';
import { fe, fh } from '@/lib/format';
import PrintButton from '@/components/PrintButton';

const fmtDay = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('lt-LT', { weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' });

export default async function Israsas({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requirePage('/veikla');
  const sp = await searchParams;
  const canEur = me.role === 'owner' || me.role === 'shareholder';
  const showEur = canEur && sp.eur === '1';
  const def = periodRange('pmen')!;
  const nuo = sp.nuo || def[0], iki = sp.iki || def[1];

  let all: Awaited<ReturnType<typeof loadReport>>;
  try {
    all = await loadReport({ laik: 'visi', nuo, iki, includeRates: showEur });
  } catch (e) {
    return (<><h1>Detalus išrašas</h1><div className="notice">Nepavyko gauti duomenų iš Monday. {(e as Error).message}</div></>);
  }
  const projektai = [...new Set(all.entries.map((e) => e.projektas).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'lt'));
  const people = [...new Set(all.entries.map((e) => e.darbuotojas))].sort((a, b) => a.localeCompare(b, 'lt'));
  const r = { entries: all.entries.filter((e) => (!sp.zmogus || e.darbuotojas === sp.zmogus) && (!sp.projektas || e.projektas === sp.projektas)) };

  const byUser = new Map<string, typeof r.entries>();
  r.entries.forEach((e) => byUser.set(e.darbuotojas, [...(byUser.get(e.darbuotojas) ?? []), e]));
  const users = [...byUser.entries()].sort((a, b) => a[0].localeCompare(b[0], 'lt'));
  const tot = r.entries.reduce((s, e) => s + e.val, 0), totEur = r.entries.reduce((s, e) => s + (e.eur ?? 0), 0);

  const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['Darbuotojas', 'Diena', 'Projektas', 'Užduotis', 'Val.', 'Ką padarė (rezultatas)', ...(showEur ? ['Įkainis', 'EUR'] : [])];
  const csv = '﻿' + [head, ...r.entries.map((e) => [e.darbuotojas, e.data, e.projektas, e.uzduotis, String(e.val).replace('.', ','), e.rezultatas, ...(showEur ? [e.ikainis ?? '', e.eur == null ? '' : String(e.eur).replace('.', ',')] : [])])].map((x) => x.map(cell).join(';')).join('\n');
  const cols = showEur ? 6 : 5;

  return (
    <>
      <form className="row noprint">
        <label>Nuo<input type="date" name="nuo" defaultValue={nuo} /></label>
        <label>Iki<input type="date" name="iki" defaultValue={iki} /></label>
        <label>Darbuotojas<select name="zmogus" defaultValue={sp.zmogus ?? ''}><option value="">Visi</option>{people.map((n) => <option key={n}>{n}</option>)}</select></label>
        <label>Projektas<select name="projektas" defaultValue={sp.projektas ?? ''}><option value="">Visi</option>{projektai.map((n) => <option key={n}>{n}</option>)}</select></label>
        {canEur && <label><span><input type="checkbox" name="eur" value="1" defaultChecked={showEur} /> su įkainiais (EUR)</span></label>}
        <button type="submit">Rodyti</button>
        <PrintButton />
        <a className="badge" download={`israsas_${nuo}_${iki}.csv`} href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}>Excel (CSV)</a>
        <span className="muted">Greiti: {(['psav', 'pmen', 'men'] as const).map((k) => { const p = periodRange(k)!; return <a key={k} className="badge" href={`?nuo=${p[0]}&iki=${p[1]}`}>{LAIK_LABEL[k]}</a>; })}</span>
      </form>

      <div className="card">
        <h1 style={{ marginBottom: 4 }}>DETALUS IŠRAŠAS</h1>
        <table style={{ width: 'auto', marginBottom: 12 }}><tbody>
          <tr><td className="muted">Laikotarpis</td><td>{nuo} – {iki}</td></tr>
          {sp.projektas && <tr><td className="muted">Projektas</td><td>{sp.projektas}</td></tr>}
          <tr><td className="muted">Iš viso valandų</td><td><b>{fh(tot)}</b></td></tr>
          {showEur && <tr><td className="muted">Iš viso EUR</td><td><b>{fe(totEur)}</b></td></tr>}
        </tbody></table>

        <div className="tw"><table>
          <thead><tr><th>Diena</th><th>Projektas</th><th>Užduotis</th><th className="r">Val.</th>{showEur && <th className="r">EUR</th>}<th>Ką padarė (rezultatas)</th></tr></thead>
          <tbody>
            {users.length === 0 && <tr><td colSpan={cols} className="muted">Per šį laikotarpį įrašų nėra.</td></tr>}
            {users.map(([u, es]) => [
              <tr key={`u-${u}`} className="grp"><td colSpan={3}>Darbuotojas: {u}</td><td className="r">{fh(es.reduce((s, e) => s + e.val, 0))}</td>{showEur && <td className="r">{fe(es.reduce((s, e) => s + (e.eur ?? 0), 0))}</td>}<td /></tr>,
              ...es.map((e) => (
                <tr key={e.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{fmtDay(e.data)}</td><td>{e.projektas || <span className="muted">—</span>}</td><td>{e.uzduotis}</td>
                  <td className="r">{fh(e.val)}</td>{showEur && <td className="r">{fe(e.eur)}</td>}
                  <td className={norm(e.rezultatas) ? '' : 'muted'}>{e.rezultatas || 'Neaprašyta'}</td>
                </tr>
              )),
            ])}
          </tbody>
        </table></div>
      </div>
    </>
  );
}

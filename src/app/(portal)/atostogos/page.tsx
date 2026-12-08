import { requirePage } from '@/lib/session';
import { loadLeave, PARTS, iso, ts } from '@/lib/leave';
import AutoSelect from '@/components/AutoSelect';
import { savePlan, decidePlan, saveGroups } from './actions';

type SP = Promise<Record<string, string | undefined>>;
const MEN = ['Sau', 'Vas', 'Kov', 'Bal', 'Geg', 'Bir', 'Lie', 'Rgp', 'Rgs', 'Spa', 'Lap', 'Gru'];

/** Iš eilės einančias dienas sujungia į intervalus. */
function ranges(dates: string[]) {
  const out: [string, string][] = [];
  for (const d of dates) { const l = out[out.length - 1]; if (l && ts(d) - ts(l[1]) <= 3 * 86_400_000) l[1] = d; else out.push([d, d]); }
  return out;
}

export default async function Atostogos({ searchParams }: { searchParams: SP }) {
  const me = await requirePage('/atostogos');
  const sp = await searchParams;
  const year = Number(sp.y) || 2027;
  const L = await loadLeave(year);
  const admin = ['owner', 'hr', 'manager'].includes(me.role);
  const canApprove = ['owner', 'hr'].includes(me.role);
  const mine = L.people.find((p) => p.user_id === me.id || (p.email && p.email.toLowerCase() === me.email.toLowerCase()));
  const empId = admin ? (sp.emp ?? mine?.id ?? L.people[0]?.id) : mine?.id;
  const row = L.rows.find((r) => r.p.id === empId);
  const name = (id: string | null) => L.people.find((p) => p.id === id)?.full_name ?? '';

  const days: string[] = [];
  for (let t = ts(L.from); t <= ts(L.to); t += 86_400_000) days.push(iso(t));
  const W = 3;
  const csv = ['Nr.;Grupė;Vardas, pavardė;Pareigybė;Pavaduoja;Pagr. nuo;Pagr. iki;d.d.;Kitos nuo;Kitos iki;d.d.;Dar nuo;Dar iki;d.d.;Iš viso d.d.;Būsena',
    ...L.rows.map((r, i) => [i + 1, r.p.grupe ?? '', r.p.full_name, r.p.pareigybe ?? '', name(r.sub), ...r.parts.flatMap((x) => [x?.date_from ?? '', x?.date_to ?? '', x?.wd ?? '']), r.total, r.status].join(';'))].join('\n');
  const gapsBy = new Map<string, string[]>();
  L.gaps.forEach((g) => gapsBy.set(g.grupe, [...(gapsBy.get(g.grupe) ?? []), g.date]));

  return (
    <>
      <h1>Atostogų planas {year}</h1>
      <p className="muted">Pagrindinės atostogos privalomos – ne trumpiau kaip {L.minMain} darbo dienų iš eilės. Kitos – jei reikia. Pasirink, kas pavaduoja. Raudona = konfliktas.{L.deadline ? ` Terminas: ${L.deadline}.` : ''}</p>
      {sp.ok && <div className="card" style={{ borderColor: '#2f7d5b' }}>Išsaugota.</div>}
      {sp.klaida && <div className="card" style={{ borderColor: '#a33' }}>{sp.klaida}</div>}

      <div className="card">
        <form className="row noprint" style={{ marginBottom: 8 }}>
          <label>Metai<AutoSelect name="y" value={String(year)} options={[2026, 2027, 2028].map((y) => ({ value: String(y), label: String(y) }))} /></label>
          {admin && <label>Darbuotojas<AutoSelect name="emp" value={empId} options={L.people.map((p) => ({ value: p.id, label: `${p.full_name}${p.grupe ? ` · ${p.grupe}` : ''}` }))} /></label>}
        </form>
        <h2>{row && row.p.id === mine?.id ? 'Mano atostogos' : row ? row.p.full_name : 'Mano atostogos'}</h2>
        {!row ? (
          <p>Jūsų darbuotojo kortelė nesusieta su prisijungimu. Kreipkitės į HR (kortelėje turi būti jūsų el. paštas).</p>
        ) : (
          <form action={savePlan}>
            <input type="hidden" name="emp" value={row.p.id} /><input type="hidden" name="y" value={year} />
            <div className="tw"><table>
              <thead><tr><th>Dalis</th><th>Nuo</th><th>Iki</th><th className="r">Darbo dienų</th><th>Būsena</th></tr></thead>
              <tbody>{[1, 2, 3].map((k) => { const x = row.parts[k - 1]; return (
                <tr key={k}><td>{PARTS[k]}</td>
                  <td><input type="date" name={`nuo${k}`} defaultValue={x?.date_from ?? ''} disabled={!admin && x?.status === 'Patvirtinta'} /></td>
                  <td><input type="date" name={`iki${k}`} defaultValue={x?.date_to ?? ''} disabled={!admin && x?.status === 'Patvirtinta'} />{x && <input type="hidden" name={`id${k}`} value={x.id} />}</td>
                  <td className="r" style={k === 1 && x && x.wd < L.minMain ? { color: '#e66' } : undefined}>{x?.wd ?? ''}</td>
                  <td className="muted">{x?.status ?? ''}</td></tr>); })}
              </tbody>
            </table></div>
            <div className="row" style={{ marginTop: 8 }}>
              <label>Kas pavaduoja<select name="sub" defaultValue={row.sub ?? ''}><option value="">— pasirink —</option>{L.people.filter((p) => p.id !== row.p.id).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></label>
              <button>Išsaugoti ir pateikti</button>
              <span className={row.issues.length ? '' : 'muted'} style={row.issues.length ? { color: '#e66' } : undefined}>{row.status} · iš viso {row.total} d.d.</span>
            </div>
            <p className="muted" style={{ fontSize: 12 }}>Darbo dienos skaičiuojamos be savaitgalių ir švenčių. Norėdami ištrinti dalį – išvalykite datas. Patvirtintą dalį keisti gali tik vadovas / HR.</p>
          </form>
        )}
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2>Suvestinė</h2>
          <a className="badge noprint" download={`atostogos_${year}.csv`} href={`data:text/csv;charset=utf-8,${encodeURIComponent('﻿' + csv)}`}>Excel (CSV)</a>
        </div>
        <div className="tw"><table>
          <thead><tr><th>Nr.</th><th>Grupė</th><th>Vardas, pavardė</th><th>Pavaduoja</th>{[1, 2, 3].map((k) => <th key={k}>{PARTS[k].replace(' (privaloma)', '')}</th>)}<th className="r">Iš viso d.d.</th><th>Būsena</th>{canApprove && <th></th>}</tr></thead>
          <tbody>{L.rows.map((r, i) => (
            <tr key={r.p.id}>
              <td>{i + 1}</td><td className="muted">{r.p.grupe ?? '—'}</td>
              <td>{admin ? <a href={`?y=${year}&emp=${r.p.id}`}>{r.p.full_name}</a> : r.p.full_name}</td>
              <td>{name(r.sub) || '—'}</td>
              {r.parts.map((x, k) => <td key={k} style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{x ? `${x.date_from.slice(5)} – ${x.date_to.slice(5)} (${x.wd})` : ''}</td>)}
              <td className="r">{r.total}</td>
              <td style={{ fontSize: 12, color: r.issues.length ? '#e66' : r.status.startsWith('⏳') ? '#d9a441' : undefined }}>{r.status}</td>
              {canApprove && <td>{r.parts.some(Boolean) && !r.approved && (
                <form action={decidePlan} className="row" style={{ gap: 4 }}><input type="hidden" name="emp" value={r.p.id} /><input type="hidden" name="y" value={year} />
                  <button name="status" value="Patvirtinta" style={{ padding: '2px 8px' }}>Patvirtinti</button></form>)}</td>}
            </tr>))}
          </tbody>
        </table></div>
      </div>

      <div className="card">
        <h2>Grafikas</h2>
        <div className="tw" style={{ overflowX: 'auto' }}>
          <div style={{ display: 'grid', gridTemplateColumns: `190px ${days.length * W}px`, fontSize: 11, rowGap: 2 }}>
            <div></div>
            <div style={{ display: 'flex' }}>{days.filter((d) => d.endsWith('-01')).map((d) => {
              const n = days.filter((x) => x.slice(0, 7) === d.slice(0, 7)).length;
              return <div key={d} style={{ width: n * W, borderLeft: '1px solid #555', paddingLeft: 2 }} className="muted">{MEN[Number(d.slice(5, 7)) - 1]}{d.slice(5, 7) === '01' || d === days[0] ? ` ${d.slice(0, 4)}` : ''}</div>; })}</div>
            {L.rows.map((r) => {
              const mine = L.plans.filter((x) => x.employee_id === r.p.id && x.status !== 'Atmesta');
              const subPl = L.plans.filter((x) => x.employee_id === r.sub && x.status !== 'Atmesta');
              return [
                <div key={`n${r.p.id}`} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', paddingRight: 6 }}>{r.p.full_name}</div>,
                <div key={`g${r.p.id}`} style={{ display: 'flex', height: 14 }}>{days.map((d) => {
                  const x = mine.find((m) => m.date_from <= d && d <= m.date_to);
                  const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
                  const conflict = x && subPl.some((m) => m.date_from <= d && d <= m.date_to);
                  const bg = conflict ? '#d64545' : x ? (x.status === 'Patvirtinta' ? '#2f9e6e' : '#7cc4a0') : L.hol.has(d) ? '#6b5a2a' : !wd || wd === 6 ? '#333' : '#232323';
                  return <span key={d} title={x ? `${d} · ${PARTS[x.part]}${conflict ? ' · pavaduojantis irgi atostogauja' : ''}` : d} style={{ width: W, background: bg, borderLeft: d.endsWith('-01') ? '1px solid #555' : undefined }} />;
                })}</div>,
              ];
            })}
          </div>
        </div>
        <p className="muted" style={{ fontSize: 12 }}>Žalia – suplanuota (tamsiau – patvirtinta), raudona – pavaduojantis tuo pačiu metu atostogauja, ruda – šventė, pilka – savaitgalis.</p>
        <h3 style={{ marginTop: 12 }}>Dirbančių pagal grupę</h3>
        {L.groups.map((g) => { const r = ranges(gapsBy.get(g.name) ?? []); const n = L.people.filter((p) => p.grupe === g.name).length; return (
          <p key={g.name} style={{ margin: '4px 0' }}><b>{g.name}</b> <span className="muted">({n} žm., min. dirbančių {g.min_working})</span>: {r.length ? <span style={{ color: '#e66' }}>trūksta dirbančių {r.map(([a, b]) => a === b ? a : `${a} – ${b}`).join(', ')}</span> : <span className="muted">✔ visada užtenka</span>}</p>); })}
      </div>

      {canApprove && (
        <div className="card noprint">
          <h2>Nustatymai</h2>
          <form action={saveGroups} className="row">
            <input type="hidden" name="y" value={year} />
            {L.groups.map((g) => <label key={g.name}><input type="hidden" name="g" value={g.name} />{g.name}: min. dirbančių<input name={`min_${g.name}`} defaultValue={g.min_working} style={{ width: 60 }} /></label>)}
            <label>Min. pagrindinių atostogų d.d.<input name="min_main_days" defaultValue={L.minMain} style={{ width: 60 }} /></label>
            <label>Pildymo terminas<input type="date" name="deadline" defaultValue={L.deadline ?? ''} /></label>
            <button className="ghost">Išsaugoti</button>
          </form>
          <p className="muted" style={{ fontSize: 12 }}>Šventės: {L.holidays.map((h) => `${h.date} ${h.name}`).join(' · ')}</p>
        </div>
      )}
    </>
  );
}

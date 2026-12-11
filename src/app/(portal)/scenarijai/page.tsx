import { requirePage } from '@/lib/session';
import { SCENARIOS, STEPS, S1_BLOCKS, ASSUMPTIONS, GROUP_COST_K, type Who } from '@/lib/scenarios';

const n = new Intl.NumberFormat('lt-LT', { maximumFractionDigits: 1 });
const k = (v: number) => n.format(v);
const sgn = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '') + n.format(Math.abs(v));
const range = (a: number, b: number) => (a === b ? k(a) : `${k(a)}–${k(b)}`);

const SD_COLOR = '#2F5F8F';
const SP_COLOR = '#B8692A';

function Step({ who }: { who: Who }) {
  if (!who) return <td />;
  if (who === 'SD+SP') return <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}><span style={{ display: 'inline-block', padding: '2px 6px', borderRadius: '6px 0 0 6px', background: SD_COLOR, color: '#fff', fontSize: 12, fontWeight: 600 }}>SD</span><span style={{ display: 'inline-block', padding: '2px 6px', borderRadius: '0 6px 6px 0', background: SP_COLOR, color: '#fff', fontSize: 12, fontWeight: 600 }}>Prefab</span></td>;
  const bg = who === 'SD' ? SD_COLOR : SP_COLOR;
  return <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', minWidth: 38, padding: '2px 6px', borderRadius: 6, background: bg, color: '#fff', fontSize: 12, fontWeight: 600 }}>{who === 'SD' ? 'SD' : 'Prefab'}</span></td>;
}

export default async function Page() {
  await requirePage('/scenarijai');
  const tot = S1_BLOCKS.reduce((a, b) => ({ kaina: a.kaina + b.kainaK, min: a.min + b.pajMin, max: a.max + b.pajMax }), { kaina: 0, min: 0, max: 0 });

  return (
    <>
      <div>
        <h1>SOLO Design scenarijai 2027</h1>
        <p className="muted">Kaip darbai, žmonės ir pinigai pasiskirsto tarp SOLO Design (SD) ir SOLO Prefab. Grupės sąnaudos visuose scenarijuose tos pačios – ~{k(GROUP_COST_K)} k€ per metus. Keičiasi tik tai, kurioje įmonėje jos yra.</p>
      </div>

      <div className="card">
        <h2>Palyginimas</h2>
        <div className="tw"><table>
          <thead><tr><th>Scenarijus</th><th className="r">SD FTE</th><th className="r">Į Prefab FTE</th><th className="r">SD sąnaudos, k€/m.</th><th className="r">Į Prefab, k€/m.</th><th className="r">SD reikia per mėn., k€</th><th>Perdavimo taškas</th></tr></thead>
          <tbody>{SCENARIOS.map((s) => (
            <tr key={s.id}><td><b>{s.title}</b><br /><span className="muted">{s.note}</span></td><td className="r">{k(s.sdFte)}</td><td className="r">{k(s.spFte)}</td><td className="r">{k(s.sdK)}</td><td className="r">{k(s.spK)}</td><td className="r">{k(s.monthK)}</td><td>{s.handoff}</td></tr>
          ))}</tbody>
        </table></div>
      </div>

      <div className="card">
        <h2>Kurioje įmonėje guli grupės sąnaudos</h2>
        <p className="muted" style={{ display: 'flex', gap: 16 }}>
          <span><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: SD_COLOR, marginRight: 6 }} />SOLO Design</span>
          <span><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: SP_COLOR, marginRight: 6 }} />Persikelia į SOLO Prefab</span>
        </p>
        {SCENARIOS.map((s) => {
          const t = s.sdK + s.spK;
          return (
            <div key={s.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(140px,260px) 1fr', gap: 10, alignItems: 'center', fontSize: 13, margin: '6px 0' }}>
              <span>{s.title}</span>
              <div style={{ display: 'flex', height: 22, borderRadius: 3, overflow: 'hidden', background: 'var(--bg)' }}>
                <div style={{ width: `${(s.sdK / t) * 100}%`, background: SD_COLOR, color: '#fff', fontSize: 12, padding: '0 6px', display: 'flex', alignItems: 'center', whiteSpace: 'nowrap' }}>{k(s.sdK)} k€</div>
                {s.spK > 0 && <div style={{ width: `${(s.spK / t) * 100}%`, background: SP_COLOR, color: '#fff', fontSize: 12, padding: '0 6px', display: 'flex', alignItems: 'center', whiteSpace: 'nowrap' }}>{k(s.spK)} k€</div>}
              </div>
            </div>
          );
        })}
      </div>

      <div className="card">
        <h2>Kas ką daro: nuo užklausos iki garantijos</h2>
        <p className="muted">Visuose scenarijuose SOLO Design lieka produkto vystymas, R&amp;D, NTĮ / ETA ir marketingo koordinavimas. „SD + Prefab“ 3 scenarijuje: SD atveda užklausas per marketingą, pristatymus ir renovacijos įvedimą į rinką, teikia sales support sąmatai ir KP, o parduoda ir sutartį pasirašo Prefab.</p>
        <div className="tw"><table>
          <thead><tr><th>Scenarijus</th>{STEPS.map((s, i) => <th key={s} style={{ textAlign: 'center' }}>{i + 1}. {s}</th>)}</tr></thead>
          <tbody>{SCENARIOS.map((s) => <tr key={s.id}><td>{s.title}</td>{s.steps.map((w, i) => <Step key={i} who={w} />)}</tr>)}</tbody>
        </table></div>
      </div>

      <div className="grid">
        {SCENARIOS.map((s) => (
          <div className="card" key={s.id}>
            <h2>{s.title}</h2>
            <p className="muted">{s.note}</p>
            <p style={{ margin: '10px 0 2px', fontWeight: 600, color: SD_COLOR }}>SOLO Design</p>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>{s.sd.map((x) => <li key={x}>{x}</li>)}</ul>
            <p style={{ margin: '10px 0 2px', fontWeight: 600, color: SP_COLOR }}>SOLO Prefab</p>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>{s.sp.map((x) => <li key={x}>{x}</li>)}</ul>
            <p style={{ margin: '10px 0 2px', fontWeight: 600, color: 'var(--ok)' }}>Pliusai</p>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>{s.plus.map((x) => <li key={x}>{x}</li>)}</ul>
            <p style={{ margin: '10px 0 2px', fontWeight: 600, color: 'var(--bad)' }}>Rizikos</p>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>{s.risks.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>1 scenarijus: kiek kainuoja ir iš ko uždirba kiekvienas blokas</h2>
        <p className="muted">2027 m., k€. Viską lemia G-CAP sutartis: be jos projektavimo blokas nuostolingas.</p>
        <div className="tw"><table>
          <thead><tr><th>Blokas</th><th className="r">FTE</th><th className="r">Kainuoja</th><th>Kas moka</th><th className="r">Galimos pajamos</th><th className="r">Rezultatas</th></tr></thead>
          <tbody>
            {S1_BLOCKS.map((b) => {
              const rMin = b.pajMin - b.kainaK, rMax = b.pajMax - b.kainaK;
              return (
                <tr key={b.blokas}><td>{b.blokas}</td><td className="r">{k(b.fte)}</td><td className="r">{k(b.kainaK)}</td><td>{b.kasMoka}{b.beGcap && <><br /><span className="over">{b.beGcap}</span></>}</td><td className="r">{range(b.pajMin, b.pajMax)}</td><td className={'r' + (rMax < 0 ? ' over' : '')}>{rMin === rMax ? sgn(rMin) : `${sgn(rMin)} … ${sgn(rMax)}`}</td></tr>
              );
            })}
            <tr className="total"><td>Iš viso</td><td className="r">{k(S1_BLOCKS.reduce((a, b) => a + b.fte, 0))}</td><td className="r">{k(tot.kaina)}</td><td>Biudžeto planas – 1 898 k€</td><td className="r">{range(tot.min, tot.max)}</td><td className="r">{sgn(tot.min - tot.kaina)} … {sgn(tot.max - tot.kaina)}</td></tr>
          </tbody>
        </table></div>
      </div>

      <details>
        <summary className="muted">Prielaidos ir šaltiniai</summary>
        <ul className="muted" style={{ fontSize: 13 }}>{ASSUMPTIONS.map((a) => <li key={a}>{a}</li>)}</ul>
      </details>
    </>
  );
}

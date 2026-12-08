import Link from 'next/link';
import { requirePage } from '@/lib/session';
import { loadMonth, monthOptions, COMPANY, APPROVER } from '@/lib/fleet';
import AutoSelect from '@/components/AutoSelect';
import PrintButton from '@/components/PrintButton';

type SP = Promise<Record<string, string | undefined>>;
const MEN = ['Sausio', 'Vasario', 'Kovo', 'Balandžio', 'Gegužės', 'Birželio', 'Liepos', 'Rugpjūčio', 'Rugsėjo', 'Spalio', 'Lapkričio', 'Gruodžio'];
const f2 = (v: number | null | undefined, d = 2) => (v == null ? '' : v.toLocaleString('lt-LT', { minimumFractionDigits: d, maximumFractionDigits: d }));
const f1 = (v: number | null | undefined) => (v == null ? '' : v.toLocaleString('lt-LT', { maximumFractionDigits: 1 }));

export default async function Lapas({ searchParams }: { searchParams: SP }) {
  await requirePage('/kuras');
  const sp = await searchParams;
  const m = /^\d{4}-\d{2}$/.test(sp.m ?? '') ? sp.m! : new Date().toISOString().slice(0, 7);
  const d = sp.v ? await loadMonth(sp.v, m) : null;
  if (!d?.vehicle) return <div className="card">Automobilis nerastas arba neturite prieigos. <Link href="/kuras">Atgal</Link></div>;
  const v = d.vehicle;
  const [y, mo] = m.split('-').map(Number);
  const cell: React.CSSProperties = { border: '1px solid #000', padding: '3px 6px', color: '#000' };
  const th: React.CSSProperties = { ...cell, fontWeight: 600, textAlign: 'center', background: '#eee' };
  const r: React.CSSProperties = { ...cell, textAlign: 'right' };

  return (
    <>
      <div className="row noprint" style={{ marginBottom: 12 }}>
        <Link className="badge" href={`/kuras?v=${v.id}&m=${m}`}>← Atgal</Link>
        <form className="row" style={{ margin: 0 }}><input type="hidden" name="v" value={v.id} /><label>Mėnuo<AutoSelect name="m" value={m} options={monthOptions(new Date().toISOString().slice(0, 7))} /></label></form>
        <PrintButton />
        {d.receipts.some((x) => !x.checked) && <span style={{ color: '#d9a441' }}>Yra nepatikrintų kvitų.</span>}
      </div>
      <div style={{ background: '#fff', color: '#000', padding: 28, maxWidth: 900, fontSize: 13, fontFamily: 'Arial, sans-serif' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}><tbody><tr>
          <td style={{ verticalAlign: 'top', color: '#000' }}><b>{COMPANY}</b><br /><span style={{ fontSize: 11 }}>(Įmonės pavadinimas, kodas)</span></td>
          <td style={{ verticalAlign: 'top', textAlign: 'right', color: '#000' }}><b>TVIRTINU</b><br />{APPROVER}<br /><br />_____________________<br /><span style={{ fontSize: 11 }}>(parašas)</span></td>
        </tr></tbody></table>
        <h2 style={{ textAlign: 'center', margin: '18px 0 4px', color: '#000' }}>LENGVOJO AUTOMOBILIO KELIONĖS LAPAS</h2>
        <p style={{ textAlign: 'center', marginTop: 0 }}>{y} m. {MEN[mo - 1]} mėn.</p>
        <table style={{ borderCollapse: 'collapse', marginBottom: 14 }}><tbody>
          <tr><td style={{ paddingRight: 12 }}>Lengvasis automobilis:</td><td style={{ paddingRight: 40 }}><b>{v.make}</b></td><td style={{ paddingRight: 12 }}>Kuro bako talpa, ltr</td><td><b>{v.tank_l != null ? `${v.tank_l} ltr` : 'reikia nurodyti'}</b></td></tr>
          <tr><td>Valstybinis numeris:</td><td><b>{v.plate}</b></td><td>Kuro rūšis</td><td><b>{v.fuel_type ?? 'reikia nurodyti'}</b></td></tr>
        </tbody></table>

        <b>1. Maršrutas:</b>
        <table style={{ width: '100%', borderCollapse: 'collapse', margin: '6px 0 14px' }}>
          <thead><tr><th style={th}>Eil. Nr.</th><th style={th}>Data</th><th style={th}>Maršrutas</th><th style={th}>Skaitiklio parodymai kelionės pradžioje</th><th style={th}>Skaitiklio parodymai kelionės pabaigoje</th><th style={th}>Nuvažiuota km</th></tr></thead>
          <tbody>
            {d.trips.map((t, i) => (<tr key={t.id}><td style={{ ...cell, textAlign: 'center' }}>{i + 1}</td><td style={cell}>{t.date}</td><td style={cell}>{t.route}{t.purpose ? ` (${t.purpose})` : ''}</td><td style={r}>{f1(t.odo_from)}</td><td style={r}>{f1(t.odo_to)}</td><td style={r}>{f1(t.km)}</td></tr>))}
            <tr><td colSpan={5} style={{ ...r, fontWeight: 600 }}>Iš viso:</td><td style={{ ...r, fontWeight: 600 }}>{f1(d.km)}</td></tr>
          </tbody>
        </table>

        <b>2. Kuro įsigijimai: (pagal kuro kvitus)</b>
        <table style={{ width: '100%', borderCollapse: 'collapse', margin: '6px 0 14px' }}>
          <thead><tr><th style={th}>Eil. Nr.</th><th style={th}>Data</th><th style={th}>DOK Nr.</th><th style={th}>Kuras</th><th style={th}>Mato vnt.</th><th style={th}>Kiekis</th><th style={th}>Suma, €</th></tr></thead>
          <tbody>
            {d.receipts.map((x, i) => (<tr key={x.id}><td style={{ ...cell, textAlign: 'center' }}>{i + 1}</td><td style={cell}>{x.date ?? ''}</td><td style={cell}>{x.doc_no ?? ''}</td><td style={cell}>{x.fuel_type ?? v.fuel_type ?? ''}</td><td style={cell}>ltr</td><td style={r}>{f2(x.liters)}</td><td style={r}>{f2(x.amount_eur)}</td></tr>))}
            <tr><td colSpan={5} style={{ ...r, fontWeight: 600 }}>Iš viso:</td><td style={{ ...r, fontWeight: 600 }}>{f2(d.bought)}</td><td style={{ ...r, fontWeight: 600 }}>{d.eur ? f2(d.eur) : ''}</td></tr>
          </tbody>
        </table>

        <b>3. Sunaudoto kuro apskaita:</b>
        <table style={{ width: '100%', borderCollapse: 'collapse', margin: '6px 0 24px' }}>
          <thead><tr><th style={th}>Kuro likutis mėnesio pradžioje, l</th><th style={th}>Įsigyta degalų per mėnesį, l</th><th style={th}>Kuro likutis mėnesio pabaigoje, l</th><th style={th}>Sunaudota degalų per mėn., l</th><th style={th}>Kuro sąnaudų norma l/100 km</th><th style={th}>Patvirtinta kuro norma l/100 km</th></tr></thead>
          <tbody><tr><td style={r}>{f2(d.fuelStart)}</td><td style={r}>{f2(d.bought)}</td><td style={r}>{f2(d.fuelEnd)}</td><td style={r}>{f2(d.used)}</td><td style={r}>{f2(d.actual)}</td><td style={r}>{v.norm_l100 != null ? f2(Number(v.norm_l100), 1) : ''}</td></tr></tbody>
        </table>

        <p>Vairuotojas: <b>{v.driver_name ?? '____________________'}</b> &nbsp; _____________________</p>
        <p style={{ fontSize: 11, marginTop: -8 }}>(vardas, pavardė, parašas)</p>
      </div>
    </>
  );
}

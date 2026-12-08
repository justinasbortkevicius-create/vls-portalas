import Link from 'next/link';
import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { fe, fh } from '@/lib/format';
import { loadMonth, routeLibrary, monthOptions, type Vehicle, type Receipt } from '@/lib/fleet';
import AutoSelect from '@/components/AutoSelect';
import ReceiptInput from '@/components/ReceiptInput';
import { uploadReceipts, saveReceipt, addTrip, deleteTrip, saveSheet, saveVehicle, openReceipt } from './actions';

type SP = Promise<Record<string, string | undefined>>;
const ADMIN = ['owner', 'facility_admin'];

export default async function Kuras({ searchParams }: { searchParams: SP }) {
  const me = await requirePage('/kuras');
  const sp = await searchParams;
  const supabase = await createClient();
  const admin = ADMIN.includes(me.role);
  const { data: vs } = await supabase.from('vehicles').select('*').order('plate');
  const vehicles = (vs ?? []) as Vehicle[];
  const nowM = new Date().toISOString().slice(0, 7);
  const m = /^\d{4}-\d{2}$/.test(sp.m ?? '') ? sp.m! : nowM;
  const vid = vehicles.find((v) => v.id === sp.v)?.id ?? vehicles.find((v) => v.active)?.id;

  if (!vehicles.length) return (<><h1>Kuras ir kelionės</h1><div className="card">Jums dar nepriskirtas nė vienas automobilis. Kreipkitės į administratorių.</div></>);

  const d = vid ? await loadMonth(vid, m) : null;
  const lib = vid ? await routeLibrary() : [];
  const tripDates = new Set(d?.trips.map((t) => t.date));
  const missing = [...new Set((d?.receipts ?? []).map((r) => r.date).filter((x): x is string => !!x && !tripDates.has(x)))];
  // Nepatikrinti kvitai rodomi visada (nuskaityta data gali būti kito mėnesio arba tuščia).
  const pending = vid ? (((await supabase.from('fuel_receipts').select('*').eq('vehicle_id', vid).eq('checked', false).order('created_at')).data ?? []) as Receipt[]) : [];
  const shown = [...pending, ...(d?.receipts ?? []).filter((r) => r.checked)];
  const unchecked = pending.length;
  const hidden = (<><input type="hidden" name="v" value={vid} /><input type="hidden" name="m" value={m} /></>);
  const users = admin ? (await supabase.from('profiles').select('id,full_name,email,active').eq('active', true).order('full_name')).data ?? [] : [];
  const access = admin ? (await supabase.from('vehicle_users').select('vehicle_id,user_id')).data ?? [] : [];

  return (
    <>
      <h1>Kuras ir kelionės</h1>
      {sp.ikelta && <div className="card" style={{ borderColor: '#2f7d5b' }}>Įkelta kvitų: {sp.ikelta}. Patikrinkite nuskaitytus duomenis ir spauskite „Patvirtinti“.</div>}
      {sp.klaida && <div className="card" style={{ borderColor: '#a33' }}>{sp.klaida}</div>}

      <form className="row noprint" style={{ marginBottom: 12 }}>
        <label>Automobilis<AutoSelect name="v" value={vid} options={vehicles.map((v) => ({ value: v.id, label: `${v.plate} · ${v.make}${v.active ? '' : ' (neaktyvus)'}` }))} /></label>
        <label>Mėnuo<AutoSelect name="m" value={m} options={monthOptions(nowM)} /></label>
        <button className="ghost">Rodyti</button>
        {vid && <Link href={`/kuras/lapas?v=${vid}&m=${m}`} className="badge">Kelionės lapas (PDF)</Link>}
      </form>

      {d && d.vehicle && (<>
        <div className="kpis" style={{ marginBottom: 12 }}>
          <div className="card kpi"><div className="muted">Nuvažiuota</div><b>{fh(d.km)} km</b></div>
          <div className="card kpi"><div className="muted">Įsigyta kuro</div><b>{fh(d.bought)} l · {fe(d.eur)} €</b></div>
          <div className="card kpi"><div className="muted">Faktinės sąnaudos</div><b>{d.actual != null ? `${fh(d.actual)} l/100 km` : '—'}</b> <span className="muted">norma {d.vehicle.norm_l100 ?? 'reikia nurodyti'}</span></div>
          <div className="card kpi"><div className="muted">Rida</div><b>{fh(d.odoStart)} → {fh(d.odoEnd)}</b></div>
        </div>
        {d.kmByNorm != null && d.used > 0 && Math.abs(d.kmByNorm - d.km) > 0.05 * d.kmByNorm && (
          <div className="card" style={{ borderColor: '#b58a2b' }}>Sunaudotam kurui ({fh(d.used)} l) pagal normą atitiktų apie <b>{d.kmByNorm} km</b>, įvesta <b>{fh(d.km)} km</b>. Patikrinkite, ar suvestos visos kelionės ir kvitai.</div>
        )}

        <div className="card">
          <h2>1. Kuro kvitai</h2>
          <form action={uploadReceipts} className="row noprint">{hidden}<ReceiptInput /></form>
          <p className="muted" style={{ fontSize: 12 }}>Kvitas nuskaitomas automatiškai (data, nr., litrai, suma). Geltonos eilutės – patikrinkite, pataisykite ir spauskite „Patvirtinti“.{unchecked ? ` Laukia patikrinimo: ${unchecked}.` : ''}</p>
          <div className="tw"><table>
            <thead><tr><th>Data</th><th>Dok. nr.</th><th>Kuras</th><th className="r">Litrai</th><th className="r">Suma €</th><th>Šaltinis</th><th></th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} style={r.checked ? undefined : { background: 'rgba(181,138,43,.12)' }}>
                  <td colSpan={7} style={{ padding: 0 }}>
                    <form action={saveReceipt} className="row" style={{ gap: 6, padding: '4px 8px', alignItems: 'center' }}>
                      {hidden}<input type="hidden" name="id" value={r.id} />
                      <input type="date" name="date" defaultValue={r.date ?? ''} />
                      <input name="doc_no" defaultValue={r.doc_no ?? ''} placeholder="Dok. nr." style={{ width: 110 }} />
                      <input name="fuel_type" defaultValue={r.fuel_type ?? d.vehicle!.fuel_type ?? ''} style={{ width: 100 }} />
                      <input name="liters" defaultValue={r.liters ?? ''} placeholder="l" style={{ width: 70 }} />
                      <input name="amount_eur" defaultValue={r.amount_eur ?? ''} placeholder="€" style={{ width: 80 }} />
                      <span className="muted" style={{ fontSize: 12, flex: 1 }}>{r.checked ? '✓ patikrinta' : `⚠ patikrinkite${r.date && !r.date.startsWith(m) ? ' (kito mėnesio data)' : ''}: ${r.ai_note ?? ''}`}{r.station ? ` · ${r.station}` : ''}</span>
                      <button className="ghost">{r.checked ? 'Išsaugoti' : 'Patvirtinti'}</button>
                      <button className="ghost" name="del" value="1" title="Ištrinti">✕</button>
                    </form>
                    {r.file_path && <form action={openReceipt} style={{ padding: '0 8px 4px' }}><input type="hidden" name="path" value={r.file_path} /><button className="ghost" style={{ fontSize: 12, padding: '1px 8px' }}>Atidaryti kvitą</button></form>}
                  </td>
                </tr>))}
              {!shown.length && <tr><td colSpan={7} className="muted">Šį mėnesį kvitų nėra.</td></tr>}
            </tbody>
          </table></div>
        </div>

        <div className="card">
          <h2>2. Kelionės (maršrutas)</h2>
          {missing.length > 0 && <p style={{ fontSize: 13 }}>Kvitų dienos be kelionės: {missing.map((x) => <b key={x} style={{ marginRight: 8 }}>{x}</b>)} – įveskite, kur važiavote.</p>}
          <form action={addTrip} className="row noprint">
            {hidden}
            <label>Data<input type="date" name="date" defaultValue={missing[0] ?? ''} required /></label>
            <label>Maršrutas<input name="route" list="routes" placeholder="Vilnius – Kaunas – Vilnius" style={{ width: 280 }} required /></label>
            <datalist id="routes">{lib.map((r) => <option key={r.route} value={r.route}>{r.km} km</option>)}</datalist>
            <label>Km<input name="km" placeholder="žinomam – auto" style={{ width: 110 }} /></label>
            <label>Tikslas<input name="purpose" placeholder="pvz. susitikimas gamykloje" style={{ width: 200 }} /></label>
            <button>Pridėti</button>
          </form>
          <p className="muted" style={{ fontSize: 12 }}>Pasirinkus jau važiuotą maršrutą km įrašomi automatiškai. Rida skaičiuojama pati.</p>
          <div className="tw"><table>
            <thead><tr><th>Nr.</th><th>Data</th><th>Maršrutas</th><th>Tikslas</th><th className="r">Rida pradžioje</th><th className="r">Rida pabaigoje</th><th className="r">Km</th><th></th></tr></thead>
            <tbody>
              {d.trips.map((t, i) => (
                <tr key={t.id}><td>{i + 1}</td><td>{t.date}</td><td>{t.route}</td><td className="muted">{t.purpose ?? ''}</td><td className="r">{fh(t.odo_from)}</td><td className="r">{fh(t.odo_to)}</td><td className="r">{fh(t.km)}</td>
                  <td><form action={deleteTrip}>{hidden}<input type="hidden" name="id" value={t.id} /><button className="ghost" title="Ištrinti">✕</button></form></td></tr>))}
              {!d.trips.length && <tr><td colSpan={8} className="muted">Kelionių nėra.</td></tr>}
              {d.trips.length > 0 && <tr><td colSpan={6} className="r"><b>Iš viso</b></td><td className="r"><b>{fh(d.km)}</b></td><td></td></tr>}
            </tbody>
          </table></div>
        </div>

        <div className="card">
          <h2>3. Kuro likučiai ir rida</h2>
          <form action={saveSheet} className="row">
            {hidden}
            <label>Likutis mėn. pradžioje, l<input name="fuel_start_l" defaultValue={d.fuelStart} style={{ width: 90 }} /></label>
            <label>Likutis mėn. pabaigoje, l<input name="fuel_end_l" defaultValue={d.fuelEnd} style={{ width: 90 }} /></label>
            <label>Rida mėn. pradžioje (jei taisoma)<input name="odo_start" placeholder={String(d.odoStart ?? '')} style={{ width: 120 }} /></label>
            <button className="ghost">Išsaugoti</button>
          </form>
          <p className="muted" style={{ fontSize: 12 }}>Sunaudota: {fh(d.used)} l. Pradžios likutis imamas iš praėjusio mėnesio pabaigos.</p>
        </div>
      </>)}

      {admin && (
        <div className="card">
          <h2>Automobiliai ir prieigos</h2>
          <p className="muted" style={{ fontSize: 12 }}>Pažymėkite, kas mato ir pildo automobilį. Savininkas, ūkio administratorius ir buhalterija mato visus.</p>
          {[...vehicles, null].map((v) => (
            <form key={v?.id ?? 'new'} action={saveVehicle} className="row" style={{ borderTop: '1px solid #333', paddingTop: 8, marginTop: 8 }}>
              {hidden}{v && <input type="hidden" name="id" value={v.id} />}
              <label>Valst. nr.<input name="plate" defaultValue={v?.plate ?? ''} required style={{ width: 90 }} /></label>
              <label>Markė<input name="make" defaultValue={v?.make ?? ''} required style={{ width: 130 }} /></label>
              <label>Kuras<input name="fuel_type" defaultValue={v?.fuel_type ?? ''} placeholder="reikia nurodyti" style={{ width: 100 }} /></label>
              <label>Bakas, l<input name="tank_l" defaultValue={v?.tank_l ?? ''} style={{ width: 60 }} /></label>
              <label>Norma l/100<input name="norm_l100" defaultValue={v?.norm_l100 ?? ''} style={{ width: 60 }} /></label>
              <label>Pradinė rida<input name="odo_start" defaultValue={v?.odo_start ?? ''} style={{ width: 90 }} /></label>
              <label>Vairuotojas<input name="driver_name" defaultValue={v?.driver_name ?? ''} style={{ width: 160 }} /></label>
              <label>Aktyvus<input type="checkbox" name="active" defaultChecked={v?.active ?? true} /></label>
              <details><summary style={{ cursor: 'pointer' }}>Prieiga ({access.filter((a) => a.vehicle_id === v?.id).length})</summary>
                {users.map((u) => (<label key={u.id} style={{ display: 'block', fontSize: 13 }}><input type="checkbox" name="users" value={u.id} defaultChecked={access.some((a) => a.vehicle_id === v?.id && a.user_id === u.id)} /> {u.full_name ?? u.email}</label>))}
              </details>
              <button className="ghost">{v ? 'Išsaugoti' : 'Pridėti automobilį'}</button>
            </form>))}
        </div>
      )}
    </>
  );
}

import { requirePage } from '@/lib/session';
import { loadTasks } from '@/lib/tasks';
import { people, weekDays, weekRows, type Row } from '@/lib/timesheet';
import { norm } from '@/lib/report';
import { fh } from '@/lib/format';
import { saveWeek } from './actions';

const DN = ['Pr', 'An', 'Tr', 'Kt', 'Pn', 'Š', 'S'];
const mondayOf = (s?: string) => {
  const d = s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + 'T12:00:00Z') : new Date();
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};
const shift = (m: string, w: number) => { const d = new Date(m + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 7 * w); return d.toISOString().slice(0, 10); };

export default async function Laikas({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requirePage('/laikas');
  const sp = await searchParams;
  const sav = mondayOf(sp.sav);
  const days = weekDays(sav);
  const boss = me.role === 'owner' || me.role === 'manager';

  let ppl, data;
  try { [ppl, data] = await Promise.all([people(), loadTasks({ includeRates: false })]); }
  catch (e) { return (<><h1>Mano valandos</h1><div className="notice">Nepavyko gauti duomenų iš Monday. {(e as Error).message}</div></>); }

  const mine = ppl.find((p) => p.email.toLowerCase() === me.email.toLowerCase());
  const person = (boss && sp.zmogus ? ppl.find((p) => p.id === sp.zmogus) : undefined) ?? mine;
  if (!person) {
    return (<><h1>Mano valandos</h1><div className="notice">Jūsų el. paštas ({me.email}) nerastas tarp Monday vartotojų. Prisijunkite darbo paštu arba kreipkitės į vadovą.</div>
      {boss && <form className="row"><label>Pildyti už<select name="zmogus">{ppl.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><button type="submit">Rodyti</button></form>}</>);
  }

  const existing = await weekRows(person.id, sav);
  const extra = Math.max(2, Number(sp.eil) || 2);
  const blank = () => days.map(() => ({ ids: [] as string[], val: 0, monday: 0 }));

  const active = data.tasks.filter((t) => t.busena === 'aktyvi');
  const myTasks = active.filter((t) => t.atsakingi.some((a) => norm(a) === norm(person.name)));
  // Žmogaus aktyvios Monday užduotys automatiškai rodomos kaip eilutės – lieka įrašyti valandas.
  const have = new Set(existing.map((r) => r.taskId));
  const fromMonday: Row[] = myTasks.filter((t) => !have.has(t.id)).sort((a, b) => (a.terminas || '9').localeCompare(b.terminas || '9')).map((t) => ({ taskId: t.id, taskName: t.uzduotis, note: '', projektas: '', days: blank() }));
  const rows: Row[] = [...existing, ...fromMonday, ...Array.from({ length: extra }, () => ({ taskId: '', taskName: '', note: '', projektas: '', days: blank() }))];
  const info = new Map(data.tasks.map((t) => [t.id, t]));
  const projList = [...new Set([...data.projects.filter((p) => !/archive|finished|trash/i.test(p.grupe)).map((p) => p.pavadinimas), ...existing.map((r) => r.projektas).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'lt'));
  const nuolat = active.filter((t) => t.saltinis === 'Nuolatiniai darbai');
  const other = active.filter((t) => !myTasks.includes(t) && !nuolat.includes(t));
  const label = (t: { projektas: string; uzduotis: string }) => (t.projektas ? `${t.projektas} · ${t.uzduotis}` : t.uzduotis);
  const names: Record<string, string> = Object.fromEntries(data.tasks.map((t) => [t.id, t.uzduotis]));
  const dayTot = days.map((_, d) => existing.reduce((s, r) => s + r.days[d].val, 0));
  const total = dayTot.reduce((a, b) => a + b, 0);
  const fromM = existing.reduce((s, r) => s + r.days.reduce((x, c) => x + c.monday, 0), 0);

  const options = (sel: string, selName: string) => (
    <>
      <option value="">— pasirinkite užduotį —</option>
      {sel && !names[sel] && <option value={sel}>{selName}</option>}
      <optgroup label="Mano užduotys">{myTasks.map((t) => <option key={t.id} value={t.id}>{label(t)}</option>)}</optgroup>
      <optgroup label="Nuolatiniai darbai (susirinkimai, administravimas, pardavimai…)">{nuolat.map((t) => <option key={t.id} value={t.id}>{t.uzduotis}</option>)}</optgroup>
      <optgroup label="Kitos aktyvios užduotys">{other.sort((a, b) => label(a).localeCompare(label(b), 'lt')).map((t) => <option key={t.id} value={t.id}>{label(t)}</option>)}</optgroup>
    </>
  );

  return (
    <>
      <div>
        <h1>Mano valandos</h1>
        <p className="muted">Savaitės lentelė. Eilutė – užduotis (projektą sistema paima pati), langeliuose valandos (1,5 arba 1:30). Jūsų aktyvios Monday užduotys jau sudėtos – lieka įrašyti valandas. Ko nėra Monday (susirinkimas, kitas darbas) – tuščioje eilutėje pasirinkite Nuolatinius darbus arba tiesiog parašykite, ką darėte, ir pasirinkite projektą. Įrašoma tiesiai į Monday Timesheets.</p>
      </div>
      <p className="muted"><span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, border: '1px solid var(--ok)', background: 'rgba(0,200,117,.12)', verticalAlign: 'middle' }} /> žalias langelis – valandos jau įvestos Monday (papildomai vesti nereikia). Baltas – įvesta per portalą arba dar neįvesta.</p>
      {sp.ok && <div className="notice">Išsaugota. Pakeitimų: {sp.ok}.</div>}
      {sp.klaida && <div className="notice">Neturite teisės pildyti kito žmogaus valandų.</div>}

      <form className="row noprint">
        <a className="badge" href={`?sav=${shift(sav, -1)}&zmogus=${person.id}`}>← Ankstesnė</a>
        <b>{days[0]} – {days[6]}</b>
        <a className="badge" href={`?sav=${shift(sav, 1)}&zmogus=${person.id}`}>Kita →</a>
        <a className="badge" href={`?zmogus=${person.id}`}>Ši savaitė</a>
        {boss && <label>Darbuotojas<select name="zmogus" defaultValue={person.id}>{ppl.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
        <input type="hidden" name="sav" value={sav} />
        {boss && <button type="submit">Rodyti</button>}
      </form>

      <form action={saveWeek} className="card tw">
        <input type="hidden" name="person" value={person.id} /><input type="hidden" name="sav" value={sav} />
        <input type="hidden" name="rows" value={rows.length} /><input type="hidden" name="tasknames" value={JSON.stringify(names)} />
        <table>
          <thead><tr><th>Užduotis</th><th>Ką padarė (rezultatas)</th>{days.map((d, i) => <th key={d} className="r">{DN[i]}<br /><span className="muted">{d.slice(5)}</span></th>)}<th className="r">Iš viso</th></tr></thead>
          <tbody>
            {rows.map((r, k) => (
              <tr key={k}>
                <td style={{ minWidth: 260 }}>
                  <select name={`t${k}`} defaultValue={r.taskId} style={{ width: '100%' }}>{options(r.taskId, r.taskName)}</select>
                  <input type="hidden" name={`ot${k}`} value={r.taskId} />
                  {info.get(r.taskId) && (() => { const t = info.get(r.taskId)!; return (
                    <div className="muted" style={{ fontSize: 12, marginTop: 3 }}>
                      <span className="badge">Monday · {t.saltinis}</span> {t.statusas}{t.terminas && <> · terminas <span className={t.veluoja ? 'over' : ''}>{t.terminas}</span></>}{t.planuota ? ` · plan. ${fh(t.planuota)} val., faktas ${fh(t.faktas)}` : ''}
                    </div>); })()}
                </td>
                <td>
                  <input name={`n${k}`} defaultValue={r.note} placeholder="pvz. susitikimas su klientu dėl mazgų" style={{ width: 220 }} /><input type="hidden" name={`on${k}`} value={r.note} />
                  {!info.get(r.taskId)?.projektas && (
                    <div style={{ marginTop: 4 }}>
                      <select name={`p${k}`} defaultValue={r.projektas} style={{ width: 220, fontSize: 12 }}><option value="">Projektas (jei darbas be Monday užduoties)</option>{projList.map((p) => <option key={p}>{p}</option>)}</select>
                    </div>
                  )}
                  <input type="hidden" name={`op${k}`} value={r.projektas} />
                </td>
                {r.days.map((c, d) => (
                  <td key={d} className="r">
                    <input name={`h${k}_${d}`} defaultValue={c.val ? String(c.val).replace('.', ',') : ''} inputMode="decimal" title={c.monday ? `Įvesta Monday: ${c.monday} val. Papildomai vesti nereikia.` : undefined} style={{ width: 52, textAlign: 'right', ...(c.monday ? { borderColor: 'var(--ok)', background: 'rgba(0,200,117,.12)' } : {}) }} />
                    <input type="hidden" name={`i${k}_${d}`} value={c.ids.join(',')} /><input type="hidden" name={`o${k}_${d}`} value={c.val} />
                  </td>
                ))}
                <td className="r">{fh(r.days.reduce((s, c) => s + c.val, 0) || null)}</td>
              </tr>
            ))}
            <tr className="grp"><td colSpan={2}>Iš viso (išsaugota){total ? <span className="muted"> · iš jų įvesta Monday {fh(fromM)} val., per portalą {fh(total - fromM)} val.</span> : null}</td>{dayTot.map((v, i) => <td key={i} className={`r ${v > 10 ? 'over' : ''}`}>{fh(v || null)}</td>)}<td className="r">{fh(total)}</td></tr>
          </tbody>
        </table>
        <div className="row" style={{ marginTop: 12 }}>
          <button type="submit">Išsaugoti savaitę</button>
          <a className="badge" href={`?sav=${sav}&zmogus=${person.id}&eil=${extra + 3}`}>+ Pridėti eilučių</a>
          <span className="muted">Norėdami ištrinti įrašą, ištrinkite valandas ir išsaugokite (įrašas archyvuojamas Monday).</span>
        </div>
      </form>
    </>
  );
}

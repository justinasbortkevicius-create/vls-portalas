import Link from 'next/link';
import { cookies } from 'next/headers';
import CopyText from '@/components/CopyText';
import { requirePage } from '@/lib/session';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { PAGES, ROLE_LABEL, type Role } from '@/lib/roles';
import { people, type Person } from '@/lib/timesheet';
import { invite, passwordsForAll, resetPassword, setActive, setPages, setRole } from './actions';

type Prof = { id: string; email: string; full_name: string | null; role: Role; active: boolean };
type Row = { key: string; name: string; email: string; inMonday: boolean; prof: Prof | null; pages: string[] | null };

const FILTERS = { visi: 'Visi', nepakviesti: 'Nepakviesti', aktyvus: 'Portale', isjungti: 'Išjungti' } as const;
const SECTIONS = PAGES.filter((p) => p.href !== '/');

export default async function Admin({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requirePage('/admin');
  const sp = await searchParams;
  let inv: { email: string; name: string; text: string } | null = null;
  try { const c = (await cookies()).get('kvietimas')?.value; if (c && sp.ok) inv = JSON.parse(c); } catch { inv = null; }
  const owner = me.role === 'owner';
  const supabase = await createClient();
  const [{ data: users }, { data: log }, up, monday] = await Promise.all([
    supabase.from('profiles').select('id,email,full_name,role,active').order('email'),
    owner ? supabase.from('audit_log').select('*').order('at', { ascending: false }).limit(200) : Promise.resolve({ data: [] as never[] }),
    supabase.from('user_pages').select('user_id,pages'),
    people().catch(() => [] as Person[]),
  ]);
  const profs = (users ?? []) as Prof[];
  // Laikini slaptažodžiai (tik savininkui): saugomi vartotojo metaduomenyse, kol žmogus nepasikeičia savo.
  const pw = new Map<string, { temp: string | null; signedIn: boolean }>();
  if (owner && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const { data } = await createServiceClient().auth.admin.listUsers({ perPage: 1000 });
      data?.users.forEach((u) => pw.set(u.id, { temp: (u.user_metadata?.temp_password as string) ?? null, signedIn: !!u.last_sign_in_at }));
    } catch { /* be slaptažodžių stulpelio */ }
  }
  const pagesBy = new Map(((up.data ?? []) as { user_id: string; pages: string[] }[]).map((r) => [r.user_id, r.pages]));
  const byEmail = new Map(profs.map((p) => [p.email.toLowerCase(), p]));

  // Visi darbuotojai: Monday vartotojai + portalo vartotojai, kurių Monday nėra.
  const rows: Row[] = [];
  const seen = new Set<string>();
  monday.forEach((m) => {
    const prof = byEmail.get(m.email.toLowerCase()) ?? null;
    if (prof) seen.add(prof.id);
    rows.push({ key: `m${m.id}`, name: prof?.full_name && !prof.full_name.includes('@') ? prof.full_name : m.name, email: m.email, inMonday: true, prof, pages: prof ? pagesBy.get(prof.id) ?? null : null });
  });
  profs.filter((p) => !seen.has(p.id)).forEach((p) => rows.push({ key: p.id, name: p.full_name ?? p.email, email: p.email, inMonday: false, prof: p, pages: pagesBy.get(p.id) ?? null }));
  rows.sort((a, b) => a.name.localeCompare(b.name, 'lt'));

  const f = (sp.f && sp.f in FILTERS ? sp.f : 'visi') as keyof typeof FILTERS;
  const shown = rows.filter((r) => f === 'visi' || (f === 'nepakviesti' && !r.prof) || (f === 'aktyvus' && r.prof?.active) || (f === 'isjungti' && r.prof && !r.prof.active));
  const count = { visi: rows.length, nepakviesti: rows.filter((r) => !r.prof).length, aktyvus: rows.filter((r) => r.prof?.active).length, isjungti: rows.filter((r) => r.prof && !r.prof.active).length };
  const roles = (owner ? Object.keys(ROLE_LABEL) : ['employee']) as Role[];
  const who = (id: string | null) => profs.find((u) => u.id === id)?.email ?? '—';
  const roleSees = (role: Role) => SECTIONS.filter((p) => p.roles.includes(role)).map((p) => p.href);

  const pageBoxes = (checked: string[], role: Role) => (
    <div className="adm-pages">
      {SECTIONS.map((p) => (
        <label key={p.href} className="adm-pg">
          <input type="checkbox" name="page" value={p.href} defaultChecked={checked.includes(p.href)} />
          <span>{p.title}{!p.roles.includes(role) && <span className="muted"> · ne pagal rolę</span>}</span>
        </label>
      ))}
    </div>
  );

  return (
    <>
      <div>
        <h1>Vartotojai ir prieigos</h1>
        <p className="muted">Visi darbuotojai iš Monday ir portalo. Rolė nustato, ką žmogus mato pagal nutylėjimą; savininkas gali kiekvienam pažymėti tik konkrečias skiltis (pvz. tik „Pardavimai“).</p>
      </div>

      {sp.klaida && <div className="notice" style={{ borderLeftColor: 'var(--bad)' }}>{sp.klaida}</div>}
      {sp.ok && <div className="notice">{sp.ok}</div>}
      {inv && (
        <div className="card" style={{ borderLeft: '4px solid var(--accent)' }}>
          <h2 style={{ marginTop: 0 }}>Kvietimas: {inv.email}</h2>
          <p className="muted">Automatiškai išsiųsti nepavyko (nenustatytas Microsoft 365 paštas) – nukopijuokite ir išsiųskite iš savo pašto.</p>
          <CopyText text={inv.text} label="Kopijuoti laišką" />
        </div>
      )}
      <nav className="subnav">{Object.entries(FILTERS).map(([k, v]) => <Link key={k} href={k === 'visi' ? '/admin' : `/admin?f=${k}`} style={f === k ? { borderColor: 'var(--accent)' } : undefined}>{v} ({count[k as keyof typeof count]})</Link>)}</nav>

      {owner && (
        <form action={passwordsForAll} className="row">
          <button className="ghost">Sukurti laikinus slaptažodžius visiems, kurie dar nesijungė</button>
          <span className="muted">Laiškai nesiunčiami – slaptažodis matosi prie žmogaus, kol jis nepasikeičia savo.</span>
        </form>
      )}

      <div className="adm-list">
        {shown.map((r) => {
          const p = r.prof;
          const role = p?.role ?? 'employee';
          const custom = r.pages && r.pages.length ? r.pages : null;
          const sees = custom ?? roleSees(role);
          const status = !p ? 'Nepakviestas' : p.active ? 'Portale' : 'Išjungtas';
          return (
            <details key={r.key} className="card adm-row" open={sp.atv === r.key}>
              <summary>
                <div className="adm-who"><b>{r.name}</b><span className="muted">{r.email}{!r.inMonday && ' · nėra Monday'}</span></div>
                <span className={`badge ${p?.active ? 'live' : ''}`}>{status}</span>
                <span className="adm-role">{p ? ROLE_LABEL[role] : '—'}</span>
                {owner && p && p.id !== me.id && (() => {
                  const x = pw.get(p.id);
                  return <span className="adm-pw" style={{ fontFamily: 'monospace' }}>{x?.temp ? `🔑 ${x.temp}` : x?.signedIn ? <span className="muted">savo slaptažodis</span> : <span className="muted">be slaptažodžio</span>}</span>;
                })()}
                <span className="adm-sees muted">{!p ? '' : custom ? `Tik: ${SECTIONS.filter((s) => custom.includes(s.href)).map((s) => s.title).join(', ')}` : `Pagal rolę · ${sees.length} skiltys`}</span>
              </summary>

              <div className="adm-body">
                {owner && p && pw.get(p.id)?.temp && (
                  <div className="row" style={{ marginBottom: 10 }}>
                    <CopyText text={`SOLO Design portalas: ${process.env.PORTAL_URL || 'https://vls-portalas.solodesign.workers.dev'}\nEl. paštas: ${p.email}\nLaikinas slaptažodis: ${pw.get(p.id)!.temp}\n\nPrisijungęs pirmą kartą, susikurk savo slaptažodį.`} label="Kopijuoti prisijungimo duomenis" />
                  </div>
                )}
                {!p ? (
                  <form action={invite} className="adm-form">
                    <input type="hidden" name="email" value={r.email} /><input type="hidden" name="full_name" value={r.name} />
                    <div className="row">
                      <label>Rolė<select name="role" defaultValue="employee">{roles.map((x) => <option key={x} value={x}>{ROLE_LABEL[x]}</option>)}</select></label>
                    </div>
                    {owner && <>
                      <p className="muted">Skiltys: nieko nežymėkite – matys pagal rolę. Pažymėkite – matys tik pažymėtas.</p>
                      {pageBoxes([], 'employee')}
                    </>}
                    <button>Sukurti prieigą ir išsiųsti slaptažodį</button>
                  </form>
                ) : (
                  <>
                    {owner && p.id !== me.id && (
                      <form action={setPages} className="adm-form">
                        <input type="hidden" name="id" value={p.id} />
                        <div className="row">
                          <label className="adm-radio"><input type="radio" name="mode" value="role" defaultChecked={!custom} /> Pagal rolę ({ROLE_LABEL[role]})</label>
                          <label className="adm-radio"><input type="radio" name="mode" value="custom" defaultChecked={!!custom} /> Tik pažymėtos skiltys</label>
                        </div>
                        {pageBoxes(sees, role)}
                        <button>Išsaugoti skiltis</button>
                      </form>
                    )}
                    <div className="row">
                      {owner && p.id !== me.id && (
                        <form action={setRole} className="row"><input type="hidden" name="id" value={p.id} />
                          <label>Rolė<select name="role" defaultValue={p.role}>{(Object.keys(ROLE_LABEL) as Role[]).map((x) => <option key={x} value={x}>{ROLE_LABEL[x]}</option>)}</select></label>
                          <button className="ghost">Keisti rolę</button></form>
                      )}
                      {p.id !== me.id && (owner || p.role === 'employee') && (
                        <form action={setActive}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="active" value={String(!p.active)} />
                          <button className="ghost">{p.active ? 'Išjungti prieigą' : 'Įjungti prieigą'}</button></form>
                      )}
                      {p.id !== me.id && (owner || p.role === 'employee') && (
                        <form action={resetPassword}><input type="hidden" name="id" value={p.id} />
                          <button className="ghost">Naujas slaptažodis ir laiškas</button></form>
                      )}
                    </div>
                  </>
                )}
              </div>
            </details>
          );
        })}
        {!shown.length && <p className="muted">Nėra.</p>}
      </div>

      <details className="card">
        <summary><b>Pakviesti žmogų, kurio nėra sąraše</b></summary>
        <form action={invite} className="row" style={{ marginTop: 10 }}>
          <label>El. paštas<input type="email" name="email" required /></label>
          <label>Vardas, pavardė<input name="full_name" /></label>
          <label>Rolė<select name="role">{roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></label>
          <button>Sukurti prieigą ir išsiųsti slaptažodį</button>
        </form>
      </details>

      {owner && (
        <details className="card">
          <summary><b>Veiksmų žurnalas</b></summary>
          <div className="tw"><table>
            <thead><tr><th>Laikas</th><th>Kas</th><th>Veiksmas</th><th>Kur</th></tr></thead>
            <tbody>{(log ?? []).map((l) => <tr key={l.id}><td>{new Date(l.at).toLocaleString('lt-LT')}</td><td>{who(l.user_id)}</td><td>{l.action}</td><td>{l.object}</td></tr>)}</tbody>
          </table></div>
        </details>
      )}
    </>
  );
}

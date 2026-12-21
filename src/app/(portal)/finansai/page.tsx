import { redirect } from 'next/navigation';
import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { fe } from '@/lib/format';
import ReceiptInput from '@/components/ReceiptInput';
import { INVOICE_GROUPS } from '@/lib/invoiceCategories';
import CategoryFields from './CategoryFields';
import { approvalRule, approverList } from './approval';
import { nowDefaults, periodRange } from './period';
import { approveInvoice, fixInvoice, openFile, rejectInvoice, sendSummary, setApprovers, setPaid, unapproveInvoice, uploadInvoice } from './actions';

type Inv = {
  id: string; uploaded_by: string; supplier: string; number: string | null; amount_eur: number | null; due_date: string | null; purpose: string | null;
  file_path: string | null; status: string; comment: string | null; created_at: string; category: string | null; project: string | null;
  paid_method: string | null; paid_at: string | null; is_prepayment: boolean | null;
};
type SP = { suvestine?: string; lp?: string; sav?: string; men?: string; met?: string; kat?: string; bus?: string };

export default async function Finansai({ searchParams }: { searchParams: Promise<SP> }) {
  const me = await requirePage('/finansai');
  // Akcininkas sąskaitų nekelia – jam iškart biudžetas.
  if (me.role === 'shareholder') redirect('/finansai/biudzetas');
  const sp = await searchParams;
  const supabase = await createClient();

  let q = supabase.from('invoices').select('*').order('created_at', { ascending: false }).limit(500);
  const range = periodRange(sp), def = nowDefaults();
  if (range) q = q.gte('created_at', range.from).lt('created_at', range.to);
  if (sp.kat) q = q.eq('category', sp.kat);
  if (sp.bus === 'neapmoketa') q = q.is('paid_at', null).neq('status', 'Atmesta');
  else if (sp.bus === 'Apmokėta') q = q.not('paid_at', 'is', null);
  else if (sp.bus === 'isankstines') q = q.eq('is_prepayment', true);
  else if (sp.bus) q = q.eq('status', sp.bus);

  const [{ data: rows }, { data: people }, approvers, rule, { data: budgets }] = await Promise.all([
    q, supabase.from('profiles').select('id,full_name,email,active').order('full_name'),
    approverList(supabase), approvalRule(supabase),
    supabase.from('project_budgets').select('projektas'),
  ]);
  const list = (rows ?? []) as Inv[];
  const { data: appr } = list.length
    ? await supabase.from('invoice_approvals').select('invoice_id,user_id,approved_at').in('invoice_id', list.map((r) => r.id))
    : { data: [] as { invoice_id: string; user_id: string; approved_at: string }[] };
  const approvedBy = (id: string) => new Set((appr ?? []).filter((a) => a.invoice_id === id).map((a) => a.user_id));

  const iApprove = approvers.some((a) => a.id === me.id);
  const seesAll = iApprove || ['owner', 'manager', 'facility_admin', 'accounting'].includes(me.role);
  const canPay = iApprove || ['owner', 'facility_admin', 'accounting'].includes(me.role);
  const canEdit = (r: Inv) => iApprove || me.role === 'owner' || me.role === 'facility_admin' || (r.uploaded_by === me.id && r.status === 'Pateikta');
  const name = (id: string) => { const p = people?.find((x) => x.id === id) ?? approvers.find((x) => x.id === id); return p?.full_name?.split(' ')[0] ?? p?.email ?? '—'; };
  const projects = [...new Set([...(budgets ?? []).map((b) => b.projektas as string), ...list.map((r) => r.project).filter(Boolean) as string[]])].sort();

  const sum = (xs: Inv[]) => fe(xs.reduce((a, r) => a + Number(r.amount_eur ?? 0), 0));
  const waitingMe = list.filter((r) => r.status === 'Pateikta' && iApprove && !approvedBy(r.id).has(me.id));
  const waiting = list.filter((r) => r.status === 'Pateikta');
  const toPay = list.filter((r) => r.status === 'Patvirtinta');
  const zip = '/finansai/atsisiusti?' + new URLSearchParams(Object.entries({ lp: sp.lp ?? '', sav: sp.sav ?? '', men: sp.men ?? '', met: sp.met ?? '', kat: sp.kat ?? '', bus: sp.bus ?? '' }).filter(([, v]) => v)).toString();

  return (
    <>
      <h2 style={{ marginTop: 0 }}>Sąskaitos</h2>
      <p className="muted">Eiga: įkeli sąskaitą ir pažymi kategoriją → patvirtina {approvers.length ? approvers.map((a) => name(a.id)).join(rule === 'all' ? ' ir ' : ' arba ') : 'tvirtintojai'} → apmokama pavedimu arba kortele. Visi failai vienoje vietoje, galima atsisiųsti po vieną arba visus (ZIP).</p>

      <div className="card">
        <h2>Įkelti sąskaitą</h2>
        <p className="muted">Užtenka įkelti failą (PDF arba nuotrauką, galima kelis). Tiekėjas, numeris, suma ir terminas nuskaitomi automatiškai.</p>
        <form action={uploadInvoice} className="row">
          <ReceiptInput label="Sąskaitos (PDF arba nuotrauka)" button="Įkelti" />
          <CategoryFields projects={projects} />
          <label>Paslauga / už ką (trumpai)<input name="purpose" /></label>
          <label style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><input type="checkbox" name="is_prepayment" />Išankstinė sąskaita</label>
        </form>
      </div>

      {seesAll && (
        <div className="kpis">
          {iApprove && <div className="card kpi"><span className="muted">Laukia mano patvirtinimo</span><span className={'n' + (waitingMe.length ? ' over' : '')}>{waitingMe.length}</span><span className="muted">{sum(waitingMe)} €</span></div>}
          <div className="card kpi"><span className="muted">Laukia patvirtinimo</span><span className="n">{waiting.length}</span><span className="muted">{sum(waiting)} €</span></div>
          <div className="card kpi"><span className="muted">Patvirtinta, neapmokėta</span><span className="n">{toPay.length}</span><span className="muted">{sum(toPay)} €</span></div>
        </div>
      )}

      <form className="row" style={{ margin: '0 0 12px' }}>
        <label>Laikotarpis<select name="lp" defaultValue={sp.lp ?? ''}><option value="">Visi</option><option value="savaite">Savaitė</option><option value="menuo">Mėnuo</option><option value="metai">Metai</option></select></label>
        <label>Savaitė<input type="week" name="sav" defaultValue={sp.sav ?? def.sav} /></label>
        <label>Mėnuo<input type="month" name="men" defaultValue={sp.men ?? def.men} /></label>
        <label>Metai<input type="number" name="met" min="2020" max="2100" defaultValue={sp.met ?? def.met} style={{ width: 80 }} /></label>
        <label>Kategorija<select name="kat" defaultValue={sp.kat ?? ''}><option value="">Visos</option>
          {INVOICE_GROUPS.map((g) => <optgroup key={g.group} label={g.group}>{g.items.map((c) => <option key={c}>{c}</option>)}</optgroup>)}</select></label>
        <label>Būsena<select name="bus" defaultValue={sp.bus ?? ''}><option value="">Visos</option><option value="Pateikta">Laukia patvirtinimo</option>
          <option value="Patvirtinta">Patvirtinta, neapmokėta</option><option value="neapmoketa">Visos neapmokėtos</option><option value="Apmokėta">Apmokėta</option><option value="isankstines">Išankstinės</option><option value="Atmesta">Atmesta</option></select></label>
        <button className="ghost">Rodyti</button>
        <a href={zip} className="btn-link">Atsisiųsti rodomas (ZIP)</a>
      </form>

      <div className="card">
        <h2>{seesAll ? 'Sąskaitos' : 'Mano sąskaitos'} <span className="muted">· {range ? `${range.label} · ` : ''}{list.length} vnt., {sum(list)} €</span></h2>
        <div className="tw"><table>
          <thead><tr><th>Įkelta</th><th>Tiekėjas</th><th>Paslauga</th><th>Kategorija</th><th className="r">Suma €</th><th>Apmokėti iki</th><th>Failas</th><th>Patvirtinimas</th><th>Būsena</th></tr></thead>
          <tbody>{list.map((r) => {
            const got = approvedBy(r.id);
            return (
              <tr key={r.id}>
                <td>{r.created_at.slice(0, 10)}<div className="muted">{name(r.uploaded_by)}</div></td>
                <td>{r.supplier}{r.is_prepayment && <> <span className="badge">išankstinė</span></>}{r.number && <div className="muted">nr. {r.number}</div>}{r.comment && <div className={r.status === 'Pateikta' ? 'over' : 'muted'}>{r.comment}</div>}
                  {canEdit(r) && (
                    <details className="inl"><summary>taisyti</summary><form action={fixInvoice} className="row"><input type="hidden" name="id" value={r.id} />
                      <input name="supplier" defaultValue={r.supplier} /><input name="number" defaultValue={r.number ?? ''} placeholder="nr." style={{ width: 90 }} />
                      <input name="amount_eur" defaultValue={r.amount_eur ?? ''} placeholder="€" style={{ width: 80 }} /><input type="date" name="due_date" defaultValue={r.due_date ?? ''} />
                      <input name="purpose" defaultValue={r.purpose ?? ''} placeholder="paslauga" />
                      <CategoryFields category={r.category} project={r.project} projects={projects} />
                      <label style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><input type="checkbox" name="is_prepayment" defaultChecked={!!r.is_prepayment} />Išankstinė</label>
                      <button className="ghost">Išsaugoti</button></form></details>)}
                </td>
                <td>{r.purpose ?? '—'}</td>
                <td>{r.category ?? <span className="over">nepažymėta</span>}{r.project && <div className="muted">{r.project}</div>}</td>
                <td className="r">{fe(r.amount_eur)}</td>
                <td>{r.due_date ?? '—'}</td>
                <td>{r.file_path ? (
                  <form action={openFile} className="row"><input type="hidden" name="path" value={r.file_path} />
                    <button className="ghost" style={{ padding: '2px 8px' }}>Atidaryti</button>
                    <button className="ghost" name="dl" value="1" style={{ padding: '2px 8px' }}>Atsisiųsti</button></form>) : '—'}</td>
                <td>
                  {r.status === 'Atmesta' ? 'Atmesta' : approvers.map((a) => <div key={a.id}>{got.has(a.id) ? '✓' : '…'} {name(a.id)}</div>)}
                  {r.status === 'Pateikta' && iApprove && (got.has(me.id)
                    ? <form action={unapproveInvoice}><input type="hidden" name="id" value={r.id} /><button className="ghost" style={{ padding: '2px 8px' }}>Atšaukti mano</button></form>
                    : <form action={approveInvoice} className="row"><input type="hidden" name="id" value={r.id} /><input name="comment" placeholder="komentaras" style={{ width: 110 }} />
                        <button>Patvirtinti</button><button className="ghost" formAction={rejectInvoice}>Atmesti</button></form>)}
                </td>
                <td>
                  <div><span className={'badge' + (r.status === 'Atmesta' ? '' : r.status === 'Pateikta' ? '' : ' live')}>
                    {r.status === 'Atmesta' ? 'Atmesta' : r.status === 'Pateikta' ? `Laukia patvirtinimo ${[...got].filter((u) => approvers.some((a) => a.id === u)).length}/${approvers.length}` : 'Patvirtinta'}
                  </span></div>
                  {r.status !== 'Atmesta' && (r.paid_at
                    ? <div style={{ marginTop: 4 }}><span className="badge live">Apmokėta {r.paid_method?.toLowerCase()}</span> <span className="muted">{r.paid_at.slice(0, 10)}</span></div>
                    : <div style={{ marginTop: 4 }} className="over">Neapmokėta</div>)}
                  {canPay && r.status !== 'Atmesta' && (
                    <form action={setPaid} className="row"><input type="hidden" name="id" value={r.id} />
                      {!r.paid_at
                        ? <><button name="method" value="Pavedimu" style={{ padding: '2px 8px' }}>Apmokėta pavedimu</button><button name="method" value="Kortele" style={{ padding: '2px 8px' }}>Apmokėta kortele</button></>
                        : <button className="ghost" name="method" value="Neapmokėta" style={{ padding: '2px 8px' }}>Grąžinti į neapmokėtas</button>}
                    </form>)}
                </td>
              </tr>
            );
          })}
            {!list.length && <tr><td colSpan={9} className="muted">Sąskaitų nėra.</td></tr>}
          </tbody>
        </table></div>
      </div>

      {(iApprove || me.role === 'owner') && (
        <form action={sendSummary} className="row" style={{ margin: '0 0 14px' }}>
          <label>Mėnuo<input type="month" name="month" defaultValue={new Date().toISOString().slice(0, 7)} /></label>
          <button className="ghost">Siųsti mėnesio suvestinę buhalterijai</button>
          {sp.suvestine && <span className={sp.suvestine === 'issiusta' ? 'muted' : 'over'}>{sp.suvestine === 'issiusta' ? 'Suvestinė išsiųsta.' : 'Nepavyko išsiųsti: patikrinkite pašto nustatymus (ACCOUNTING_EMAIL).'}</span>}
        </form>
      )}

      {me.role === 'owner' && (
        <details className="card"><summary><b>Kas tvirtina sąskaitas</b></summary>
          <form action={setApprovers}>
            <div className="row" style={{ flexWrap: 'wrap', margin: '8px 0' }}>
              {(people ?? []).filter((p) => p.active).map((p) => (
                <label key={p.id} style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                  <input type="checkbox" name="approver" value={p.id} defaultChecked={approvers.some((a) => a.id === p.id)} />{p.full_name ?? p.email}</label>))}
            </div>
            <div className="row">
              <label style={{ flexDirection: 'row', gap: 6 }}><input type="radio" name="rule" value="all" defaultChecked={rule === 'all'} />Reikia visų patvirtinimų</label>
              <label style={{ flexDirection: 'row', gap: 6 }}><input type="radio" name="rule" value="any" defaultChecked={rule === 'any'} />Pakanka vieno</label>
              <button className="ghost">Išsaugoti</button>
            </div>
          </form>
        </details>
      )}
    </>
  );
}


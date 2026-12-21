import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { fe } from '@/lib/format';
import ReceiptInput from '@/components/ReceiptInput';
import { INVOICE_GROUPS } from '@/lib/invoiceCategories';
import CategoryFields from './CategoryFields';
import { approverList } from './approval';
import { PERIODS, periodRange } from './period';
import { approveInvoice, fixInvoice, openFile, rejectInvoice, setPaid, unapproveInvoice, uploadInvoice } from './actions';

type Inv = {
  id: string; uploaded_by: string; supplier: string; number: string | null; amount_eur: number | null; due_date: string | null; purpose: string | null;
  file_path: string | null; status: string; comment: string | null; created_at: string; category: string | null; project: string | null;
  paid_method: string | null; paid_at: string | null; is_prepayment: boolean | null;
};
type SP = { lp?: string; kat?: string; bus?: string };
const sm = { padding: '2px 8px', fontSize: 13 };

export default async function Finansai({ searchParams }: { searchParams: Promise<SP> }) {
  const me = await requirePage('/finansai');
  const sp = await searchParams;
  const supabase = await createClient();

  let q = supabase.from('invoices').select('*').order('created_at', { ascending: false }).limit(500);
  const range = periodRange(sp.lp);
  if (range) q = q.gte('created_at', range.from).lt('created_at', range.to);
  if (sp.kat) q = q.eq('category', sp.kat);
  if (sp.bus === 'laukia') q = q.eq('status', 'Pateikta');
  else if (sp.bus === 'neapmoketa') q = q.is('paid_at', null).neq('status', 'Atmesta');
  else if (sp.bus === 'apmoketa') q = q.not('paid_at', 'is', null);
  else if (sp.bus === 'isankstines') q = q.eq('is_prepayment', true);

  const [{ data: rows }, approvers, { data: budgets }] = await Promise.all([q, approverList(supabase), supabase.from('project_budgets').select('projektas')]);
  const list = (rows ?? []) as Inv[];
  const { data: appr } = list.length
    ? await supabase.from('invoice_approvals').select('invoice_id,user_id').in('invoice_id', list.map((r) => r.id))
    : { data: [] as { invoice_id: string; user_id: string }[] };
  const approvedBy = (id: string) => new Set((appr ?? []).filter((a) => a.invoice_id === id).map((a) => a.user_id));

  const iApprove = approvers.some((a) => a.id === me.id);
  const canPay = iApprove || ['owner', 'facility_admin', 'accounting'].includes(me.role);
  const canEdit = (r: Inv) => iApprove || me.role === 'owner' || me.role === 'facility_admin' || (r.uploaded_by === me.id && r.status === 'Pateikta');
  const first = (a: { full_name: string | null; email: string }) => (a.full_name ?? a.email).split(/[ @.]/)[0];
  const projects = [...new Set([...(budgets ?? []).map((b) => b.projektas as string), ...list.map((r) => r.project).filter(Boolean) as string[]])].sort();
  const today = new Date().toISOString().slice(0, 10);
  const total = fe(list.reduce((a, r) => a + Number(r.amount_eur ?? 0), 0));
  const zip = '/finansai/atsisiusti?' + new URLSearchParams(Object.entries({ lp: sp.lp ?? '', kat: sp.kat ?? '', bus: sp.bus ?? '' }).filter(([, v]) => v)).toString();

  return (
    <>
      <h1>Sąskaitos</h1>

      <div className="card">
        <form action={uploadInvoice} className="row">
          <ReceiptInput label="Įkelti sąskaitą (PDF / nuotrauka)" button="Įkelti" />
          <CategoryFields projects={projects} />
          <label>Paslauga<input name="purpose" placeholder="trumpai" /></label>
          <label style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><input type="checkbox" name="is_prepayment" />Išankstinė</label>
        </form>
      </div>

      <form className="row" style={{ margin: '0 0 12px' }}>
        <select name="lp" defaultValue={sp.lp ?? ''}>{PERIODS.map((p) => <option key={p.v} value={p.v}>{p.label}</option>)}</select>
        <select name="kat" defaultValue={sp.kat ?? ''}><option value="">Visos kategorijos</option>
          {INVOICE_GROUPS.map((g) => <optgroup key={g.group} label={g.group}>{g.items.map((c) => <option key={c}>{c}</option>)}</optgroup>)}</select>
        <select name="bus" defaultValue={sp.bus ?? ''}><option value="">Visos būsenos</option><option value="laukia">Laukia patvirtinimo</option>
          <option value="neapmoketa">Neapmokėtos</option><option value="apmoketa">Apmokėtos</option><option value="isankstines">Išankstinės</option></select>
        <button className="ghost">Rodyti</button>
        <a href={zip} className="btn-link">⬇ Atsisiųsti visas (ZIP)</a>
        <span className="muted" style={{ alignSelf: 'center' }}>{list.length} vnt. · {total} €</span>
      </form>

      <div className="card">
        <div className="tw"><table>
          <thead><tr><th>Data</th><th>Tiekėjas / paslauga</th><th>Kategorija</th><th className="r">Suma €</th><th>Apmokėti iki</th><th>Patvirtinimas</th><th>Apmokėjimas</th><th /></tr></thead>
          <tbody>{list.map((r) => {
            const got = approvedBy(r.id);
            return (
              <tr key={r.id} style={r.status === 'Atmesta' ? { opacity: 0.5 } : undefined}>
                <td>{r.created_at.slice(0, 10)}</td>
                <td>
                  <b>{r.supplier}</b>{r.is_prepayment && <> <span className="badge">išankstinė</span></>}
                  <div className="muted">{[r.purpose, r.number && `nr. ${r.number}`].filter(Boolean).join(' · ') || '—'}</div>
                  {r.comment && <div className="over" style={{ fontSize: 13 }}>{r.comment}</div>}
                </td>
                <td>{r.category ?? <span className="muted">—</span>}{r.project && <div className="muted">{r.project}</div>}</td>
                <td className="r">{fe(r.amount_eur)}</td>
                <td className={!r.paid_at && r.status !== 'Atmesta' && r.due_date && r.due_date < today ? 'over' : ''}>{r.due_date ?? '—'}</td>
                <td>
                  {r.status === 'Atmesta' ? 'Atmesta' : approvers.map((a) => <div key={a.id}>{got.has(a.id) ? `✓ ${first(a)}` : `Laukia: ${first(a)}`}</div>)}
                  {r.status === 'Pateikta' && iApprove && (got.has(me.id)
                    ? <form action={unapproveInvoice}><input type="hidden" name="id" value={r.id} /><button className="ghost" style={sm}>Atšaukti</button></form>
                    : <form action={approveInvoice} className="row" style={{ gap: 4 }}><input type="hidden" name="id" value={r.id} />
                        <button style={sm}>Patvirtinti</button><button className="ghost" style={sm} formAction={rejectInvoice}>Atmesti</button></form>)}
                </td>
                <td>
                  {r.status === 'Atmesta' ? '—' : r.paid_at
                    ? <><span className="badge live">Apmokėta {r.paid_method?.toLowerCase()}</span><div className="muted">{r.paid_at.slice(0, 10)}</div></>
                    : <span className="over">Neapmokėta</span>}
                  {canPay && r.status !== 'Atmesta' && (r.paid_at
                    ? <form action={setPaid}><input type="hidden" name="id" value={r.id} /><button className="ghost" style={sm} name="method" value="Neapmokėta">Atšaukti</button></form>
                    : <details className="inl"><summary>Pažymėti apmokėtą</summary>
                        <form action={setPaid} className="row" style={{ gap: 4, marginTop: 4 }}><input type="hidden" name="id" value={r.id} />
                          <button style={sm} name="method" value="Pavedimu">Pavedimu</button><button style={sm} name="method" value="Kortele">Kortele</button></form></details>)}
                </td>
                <td>
                  {r.file_path && <form action={openFile}><input type="hidden" name="path" value={r.file_path} /><button className="ghost" style={sm} name="dl" value="1" title="Atsisiųsti">⬇</button></form>}
                  {canEdit(r) && (
                    <details className="inl"><summary>taisyti</summary><form action={fixInvoice} className="row"><input type="hidden" name="id" value={r.id} />
                      <label>Tiekėjas<input name="supplier" defaultValue={r.supplier} /></label>
                      <label>Nr.<input name="number" defaultValue={r.number ?? ''} style={{ width: 100 }} /></label>
                      <label>Suma €<input name="amount_eur" defaultValue={r.amount_eur ?? ''} style={{ width: 90 }} /></label>
                      <label>Apmokėti iki<input type="date" name="due_date" defaultValue={r.due_date ?? ''} /></label>
                      <label>Paslauga<input name="purpose" defaultValue={r.purpose ?? ''} /></label>
                      <CategoryFields category={r.category} project={r.project} projects={projects} />
                      <label style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><input type="checkbox" name="is_prepayment" defaultChecked={!!r.is_prepayment} />Išankstinė</label>
                      <button className="ghost">Išsaugoti</button></form></details>)}
                </td>
              </tr>
            );
          })}
            {!list.length && <tr><td colSpan={8} className="muted">Sąskaitų nėra.</td></tr>}
          </tbody>
        </table></div>
      </div>
    </>
  );
}

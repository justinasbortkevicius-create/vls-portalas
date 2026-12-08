import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { fe } from '@/lib/format';
import { openFile, setInvoiceStatus, uploadInvoice } from './actions';

export default async function Saskaitos() {
  const me = await requirePage('/saskaitos');
  const supabase = await createClient();
  const approver = me.role === 'owner' || me.role === 'manager';
  const accounting = me.role === 'accounting' || me.role === 'owner';
  // RLS: darbuotojas mato savo; vadovai ir savininkas – visas; buhalterija – patvirtintas ir apmokėtas.
  const [{ data: rows }, { data: people }] = await Promise.all([
    supabase.from('invoices').select('*').order('created_at', { ascending: false }).limit(300),
    supabase.from('profiles').select('id,full_name,email'),
  ]);
  const who = (id: string) => { const p = people?.find((x) => x.id === id); return p?.full_name ?? p?.email ?? '—'; };
  const list = rows ?? [];
  const waiting = list.filter((r) => r.status === 'Pateikta');
  const toPay = list.filter((r) => r.status === 'Patvirtinta');

  return (
    <>
      <h1>Sąskaitos apmokėjimui</h1>
      <p className="muted">Eiga: įkeli sąskaitą → vadovas patvirtina → buhalterija gauna laišką ir apmoka → tu gauni laišką, kad apmokėta.</p>

      <div className="card">
        <h2>Įkelti sąskaitą</h2>
        <form action={uploadInvoice} className="row">
          <label>Tiekėjas<input name="supplier" required /></label>
          <label>Sąskaitos nr.<input name="number" /></label>
          <label>Suma € su PVM<input name="amount_eur" required style={{ width: 110 }} /></label>
          <label>Apmokėti iki<input type="date" name="due_date" /></label>
          <label>Už ką / projektas<input name="purpose" /></label>
          <label>Failas (PDF)<input type="file" name="file" required accept=".pdf,.jpg,.jpeg,.png" /></label>
          <button>Pateikti</button>
        </form>
      </div>

      {(approver || accounting) && (
        <div className="kpis">
          {approver && <div className="card kpi"><span className="muted">Laukia patvirtinimo</span><span className="n">{waiting.length}</span><span className="muted">{fe(waiting.reduce((a, r) => a + Number(r.amount_eur ?? 0), 0))} €</span></div>}
          <div className="card kpi"><span className="muted">Patvirtinta, neapmokėta</span><span className="n">{toPay.length}</span><span className="muted">{fe(toPay.reduce((a, r) => a + Number(r.amount_eur ?? 0), 0))} €</span></div>
        </div>
      )}

      <div className="card">
        <h2>{approver || accounting ? 'Sąskaitos' : 'Mano sąskaitos'}</h2>
        <div className="tw"><table>
          <thead><tr><th>Įkėlė</th><th>Tiekėjas</th><th>Nr.</th><th className="r">Suma €</th><th>Apmokėti iki</th><th>Už ką</th><th>Failas</th><th>Būsena</th></tr></thead>
          <tbody>{list.map((r) => (
            <tr key={r.id}><td>{who(r.uploaded_by)}</td><td>{r.supplier}</td><td>{r.number ?? '—'}</td><td className="r">{fe(r.amount_eur)}</td><td>{r.due_date ?? '—'}</td><td>{r.purpose ?? '—'}</td>
              <td>{r.file_path ? <form action={openFile}><input type="hidden" name="path" value={r.file_path} /><button className="ghost" style={{ padding: '2px 8px' }}>Atidaryti</button></form> : '—'}</td>
              <td>
                {approver && r.status === 'Pateikta' ? (
                  <form action={setInvoiceStatus} className="row"><input type="hidden" name="id" value={r.id} /><input name="comment" placeholder="komentaras" style={{ width: 120 }} />
                    <button name="status" value="Patvirtinta">Patvirtinti</button><button className="ghost" name="status" value="Atmesta">Atmesti</button></form>
                ) : accounting && r.status === 'Patvirtinta' ? (
                  <form action={setInvoiceStatus}><input type="hidden" name="id" value={r.id} /><button name="status" value="Apmokėta">Pažymėti apmokėta</button></form>
                ) : (<>{r.status}{r.comment ? <span className="muted"> · {r.comment}</span> : null}</>)}
              </td></tr>))}
            {!list.length && <tr><td colSpan={8} className="muted">Sąskaitų nėra.</td></tr>}
          </tbody>
        </table></div>
      </div>
    </>
  );
}

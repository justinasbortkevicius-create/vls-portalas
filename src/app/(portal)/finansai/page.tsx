import { redirect } from 'next/navigation';
import { requirePage } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { fe } from '@/lib/format';
import ReceiptInput from '@/components/ReceiptInput';
import { fixInvoice, openFile, sendSummary, setInvoiceStatus, uploadInvoice } from './actions';

export default async function Finansai({ searchParams }: { searchParams: Promise<{ suvestine?: string }> }) {
  const me = await requirePage('/finansai');
  // Akcininkas sąskaitų nekelia – jam iškart biudžetas.
  if (me.role === 'shareholder') redirect('/finansai/biudzetas');
  const { suvestine } = await searchParams;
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
      <h2 style={{ marginTop: 0 }}>Sąskaitos apmokėjimui</h2>
      <p className="muted">Eiga: įkeli sąskaitą → vadovas patvirtina → buhalterija gauna laišką ir apmoka → tu gauni laišką, kad apmokėta.</p>

      <div className="card">
        <h2>Įkelti sąskaitą</h2>
        <p className="muted">Užtenka įkelti failą (PDF arba nuotrauką, galima kelis). Tiekėjas, numeris, suma ir terminas nuskaitomi automatiškai, vadovas ir buhalterija gauna laišką.</p>
        <form action={uploadInvoice} className="row">
          <ReceiptInput label="Sąskaitos (PDF arba nuotrauka)" button="Įkelti" />
          <label>Už ką / projektas (nebūtina)<input name="purpose" /></label>
        </form>
      </div>

      {approver && (
        <form action={sendSummary} className="row" style={{ margin: '0 0 14px' }}>
          <label>Mėnuo<input type="month" name="month" defaultValue={new Date().toISOString().slice(0, 7)} /></label>
          <button className="ghost">Siųsti mėnesio suvestinę buhalterijai</button>
          {suvestine && <span className={suvestine === 'issiusta' ? 'muted' : 'over'}>{suvestine === 'issiusta' ? 'Suvestinė išsiųsta.' : 'Nepavyko išsiųsti: patikrinkite pašto nustatymus (ACCOUNTING_EMAIL).'}</span>}
        </form>
      )}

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
            <tr key={r.id}><td>{who(r.uploaded_by)}</td><td>{r.supplier}{r.status === 'Pateikta' && r.comment && <div className="over">{r.comment}</div>}{approver && r.status === 'Pateikta' && (
                <details className="inl"><summary>taisyti</summary><form action={fixInvoice} className="row"><input type="hidden" name="id" value={r.id} />
                  <input name="supplier" defaultValue={r.supplier} /><input name="number" defaultValue={r.number ?? ''} placeholder="nr." style={{ width: 90 }} />
                  <input name="amount_eur" defaultValue={r.amount_eur ?? ''} placeholder="€" style={{ width: 80 }} /><input type="date" name="due_date" defaultValue={r.due_date ?? ''} />
                  <input name="purpose" defaultValue={r.purpose ?? ''} placeholder="už ką" /><button className="ghost">Išsaugoti</button></form></details>)}</td><td>{r.number ?? '—'}</td><td className="r">{fe(r.amount_eur)}</td><td>{r.due_date ?? '—'}</td><td>{r.purpose ?? '—'}</td>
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

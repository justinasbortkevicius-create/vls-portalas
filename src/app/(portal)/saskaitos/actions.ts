'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getMe, logAction } from '@/lib/session';
import { sendMail } from '@/lib/notify';
import { readInvoice } from '@/lib/invoiceAI';

const s = (f: FormData, k: string) => (String(f.get(k) ?? '').trim() || null);
const n = (f: FormData, k: string) => { const v = s(f, k); return v == null ? null : Number(v.replace(',', '.')); };

const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\b(uab|ab|mb|ii|vsi)\b|[„“"'.,]/g, '').trim();

/** Įkeliami tik failai: sistema nuskaito tiekėją, nr., sumą, terminą, priskiria paslaugai ir praneša. */
export async function uploadInvoice(f: FormData) {
  const me = await getMe();
  if (!me) return;
  const supabase = await createClient();
  const names = f.getAll('fname').map(String), datas = f.getAll('fdata').map(String);
  const extra = s(f, 'purpose');
  const { data: sups } = await supabase.from('suppliers').select('name,service');
  const lines: string[] = [];
  for (let i = 0; i < datas.length; i++) {
    const m = datas[i].match(/^data:([^;]+);base64,(.*)$/);
    if (!m) continue;
    const bytes = Uint8Array.from(Buffer.from(m[2], 'base64'));
    const file_path = `saskaitos/${new Date().toISOString().slice(0, 7)}/${Date.now()}-${i}-${names[i].replace(/[^\w.\-]+/g, '_')}`;
    const up = await supabase.storage.from('files').upload(file_path, bytes, { contentType: m[1] });
    const d = await readInvoice(datas[i], names[i], bytes);
    const sup = d.supplier ? (sups ?? []).find((x) => { const a = norm(x.name), b = norm(d.supplier!); return a && (b.includes(a) || a.includes(b)); }) : undefined;
    const row = {
      supplier: sup?.name ?? d.supplier ?? `Neatpažinta (${names[i]})`, number: d.number ?? null, amount_eur: d.amount_eur ?? null, due_date: d.due_date ?? null,
      purpose: extra ?? d.purpose ?? sup?.service ?? null, file_path: up.error ? null : file_path,
      comment: d.supplier && d.amount_eur ? null : `Patikrinti: ${d.note}`,
    };
    const { data } = await supabase.from('invoices').insert(row).select('id').single();
    if (data) {
      await logAction('create', 'invoices', data.id, { ai: d.note });
      lines.push(`• ${row.supplier}, nr. ${row.number ?? '—'}, ${row.amount_eur ?? '—'} €, apmokėti iki ${row.due_date ?? '—'}${row.purpose ? `, už: ${row.purpose}` : ''}${row.comment ? ` (${row.comment})` : ''}`);
    }
  }
  if (lines.length) {
    const body = `${me.full_name ?? me.email} įkėlė ${lines.length} sąskait${lines.length === 1 ? 'ą' : 'as'}:\n${lines.join('\n')}`;
    await sendMail(process.env.APPROVER_EMAIL, `Sąskaitos tvirtinimui (${lines.length})`, body + '\n\nPatvirtinkite portale, skiltyje „Sąskaitos apmokėjimui“.');
    await sendMail(process.env.ACCOUNTING_EMAIL, `Įkeltos naujos sąskaitos (${lines.length})`, body + '\n\nFailai – portale, skiltyje „Sąskaitos apmokėjimui“. Apmokėti galima, kai vadovas patvirtina.');
  }
  revalidatePath('/saskaitos');
}

/** Pataisyti nuskaitytus duomenis (kol sąskaita nepatvirtinta). */
export async function fixInvoice(f: FormData) {
  const supabase = await createClient();
  const id = s(f, 'id')!;
  await supabase.from('invoices').update({ supplier: s(f, 'supplier'), number: s(f, 'number'), amount_eur: n(f, 'amount_eur'), due_date: s(f, 'due_date'), purpose: s(f, 'purpose'), comment: null }).eq('id', id);
  await logAction('update', 'invoices', id, { fix: true });
  revalidatePath('/saskaitos');
}

/** Mėnesio suvestinė buhalterijai: visos to mėnesio sąskaitos su būsenomis. */
export async function sendSummary(f: FormData) {
  const me = await getMe();
  if (!me) return;
  const supabase = await createClient();
  const month = s(f, 'month') ?? new Date().toISOString().slice(0, 7);
  const { data } = await supabase.from('invoices').select('supplier,number,amount_eur,due_date,purpose,status')
    .gte('created_at', `${month}-01`).lt('created_at', `${month}-31T23:59:59`).order('supplier');
  const rows = data ?? [];
  const sum = (st?: string) => rows.filter((r) => !st || r.status === st).reduce((a, r) => a + Number(r.amount_eur ?? 0), 0).toFixed(2);
  const body = `${month} mėn. sąskaitų suvestinė (${rows.length} vnt., ${sum()} €):\n\n` +
    rows.map((r) => `• ${r.supplier}, nr. ${r.number ?? '—'}, ${r.amount_eur ?? '—'} €, iki ${r.due_date ?? '—'} – ${r.status}${r.purpose ? ` (${r.purpose})` : ''}`).join('\n') +
    `\n\nPatvirtinta, neapmokėta: ${sum('Patvirtinta')} €\nApmokėta: ${sum('Apmokėta')} €\nLaukia patvirtinimo: ${sum('Pateikta')} €\n\nSiuntė: ${me.full_name ?? me.email}`;
  const ok = await sendMail(process.env.ACCOUNTING_EMAIL, `Sąskaitų suvestinė ${month}`, body);
  await logAction('send', 'invoice_summary', month, { ok, count: rows.length });
  const { redirect } = await import('next/navigation');
  redirect(`/saskaitos?suvestine=${ok ? 'issiusta' : 'nepavyko'}`);
}

export async function setInvoiceStatus(f: FormData) {
  const me = await getMe();
  if (!me) return;
  const supabase = await createClient();
  const id = s(f, 'id')!, status = s(f, 'status')!;
  const patch: Record<string, unknown> = { status, comment: s(f, 'comment') };
  if (status === 'Patvirtinta') Object.assign(patch, { approved_by: me.id, approved_at: new Date().toISOString() });
  if (status === 'Apmokėta') patch.paid_at = new Date().toISOString();
  const { data: inv } = await supabase.from('invoices').update(patch).eq('id', id).select('*').single();
  await logAction('update', 'invoices', id, { status });
  if (!inv) return revalidatePath('/saskaitos');
  const line = `${inv.supplier}, nr. ${inv.number ?? '—'}, ${inv.amount_eur ?? '—'} €, apmokėti iki ${inv.due_date ?? '—'}`;
  if (status === 'Patvirtinta') await sendMail(process.env.ACCOUNTING_EMAIL, `Sąskaita apmokėjimui: ${inv.supplier}`, `Patvirtinta apmokėti: ${line}.\nFailas – portale, skiltyje „Sąskaitos apmokėjimui“.`);
  const { data: who } = await supabase.from('profiles').select('email').eq('id', inv.uploaded_by).single();
  if (status !== 'Pateikta') await sendMail(who?.email, `Jūsų įkelta sąskaita: ${status}`, `${line}\nBūsena: ${status}.${inv.comment ? `\nKomentaras: ${inv.comment}` : ''}`);
  revalidatePath('/saskaitos');
}

export async function openFile(f: FormData) {
  const supabase = await createClient();
  const path = s(f, 'path')!;
  const { data } = await supabase.storage.from('files').createSignedUrl(path, 120);
  await logAction('view', 'invoice_file', path);
  if (data?.signedUrl) {
    const { redirect } = await import('next/navigation');
    redirect(data.signedUrl);
  }
}

'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getMe, logAction } from '@/lib/session';
import { sendMail } from '@/lib/notify';

const s = (f: FormData, k: string) => (String(f.get(k) ?? '').trim() || null);
const n = (f: FormData, k: string) => { const v = s(f, k); return v == null ? null : Number(v.replace(',', '.')); };

export async function uploadInvoice(f: FormData) {
  const me = await getMe();
  if (!me) return;
  const supabase = await createClient();
  let file_path: string | null = null;
  const file = f.get('file');
  if (file instanceof File && file.size > 0) {
    file_path = `saskaitos/${new Date().toISOString().slice(0, 7)}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`;
    const up = await supabase.storage.from('files').upload(file_path, file);
    if (up.error) file_path = null;
  }
  const { data } = await supabase.from('invoices').insert({
    supplier: s(f, 'supplier'), number: s(f, 'number'), amount_eur: n(f, 'amount_eur'), due_date: s(f, 'due_date'), purpose: s(f, 'purpose'), file_path,
  }).select('id').single();
  if (data) {
    await logAction('create', 'invoices', data.id);
    await sendMail(process.env.APPROVER_EMAIL, `Sąskaita tvirtinimui: ${s(f, 'supplier')} ${s(f, 'amount_eur') ?? ''} €`,
      `${me.full_name ?? me.email} įkėlė sąskaitą: ${s(f, 'supplier')}, nr. ${s(f, 'number') ?? '—'}, ${s(f, 'amount_eur') ?? '—'} €, apmokėti iki ${s(f, 'due_date') ?? '—'}.\nUž ką: ${s(f, 'purpose') ?? '—'}`);
  }
  revalidatePath('/saskaitos');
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

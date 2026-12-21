'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getMe, logAction } from '@/lib/session';
import { sendMail } from '@/lib/notify';
import { readInvoice } from '@/lib/invoiceAI';
import { INVOICE_CATEGORIES, PAID_METHODS } from '@/lib/invoiceCategories';
import { approvalState, approverList, canEditInvoice, isApprover } from './approval';

const s = (f: FormData, k: string) => (String(f.get(k) ?? '').trim() || null);
const n = (f: FormData, k: string) => { const v = s(f, k); return v == null ? null : Number(v.replace(',', '.')); };

const cat = (f: FormData) => { const c = s(f, 'category'); return c && INVOICE_CATEGORIES.includes(c) ? c : null; };

const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\b(uab|ab|mb|ii|vsi)\b|[„“"'.,]/g, '').trim();

/** Įkeliami tik failai: sistema nuskaito tiekėją, nr., sumą, terminą, priskiria paslaugai ir praneša. */
export async function uploadInvoice(f: FormData) {
  const me = await getMe();
  if (!me) return;
  const supabase = await createClient();
  const names = f.getAll('fname').map(String), datas = f.getAll('fdata').map(String);
  const extra = s(f, 'purpose');
  const category = cat(f), project = s(f, 'project');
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
      purpose: extra ?? d.purpose ?? sup?.service ?? null, file_path: up.error ? null : file_path, category, project, is_prepayment: f.get('is_prepayment') === 'on',
      comment: d.supplier && d.amount_eur ? null : `Patikrinti: ${d.note}`,
    };
    // Dublikatas: tas pats sąskaitos nr. jau įkeltas (ne atmestas).
    if (row.number) {
      const { data: dup } = await supabase.from('invoices').select('created_at').eq('number', row.number).neq('status', 'Atmesta').limit(1);
      if (dup?.length) row.comment = `Galimas dublikatas: nr. ${row.number} jau įkeltas ${dup[0].created_at.slice(0, 10)}`;
    }
    const { data } = await supabase.from('invoices').insert(row).select('id').single();
    if (data) {
      await logAction('create', 'invoices', data.id, { ai: d.note });
      lines.push(`• ${row.supplier}, nr. ${row.number ?? '—'}, ${row.amount_eur ?? '—'} €, apmokėti iki ${row.due_date ?? '—'}${row.purpose ? `, už: ${row.purpose}` : ''}${row.comment ? ` (${row.comment})` : ''}`);
    }
  }
  if (lines.length) {
    const body = `${me.full_name ?? me.email} įkėlė ${lines.length} sąskait${lines.length === 1 ? 'ą' : 'as'}:\n${lines.join('\n')}`;
    const approvers = await approverList(supabase);
    await sendMail(approvers.length ? approvers.map((a) => a.email) : process.env.APPROVER_EMAIL, `Sąskaitos tvirtinimui (${lines.length})`, body + '\n\nPatvirtinkite portale, skiltyje Finansai.');
    await sendMail(process.env.ACCOUNTING_EMAIL, `Įkeltos naujos sąskaitos (${lines.length})`, body + '\n\nFailai – portale, skiltyje Finansai. Apmokėti galima, kai sąskaitą patvirtina visi tvirtintojai.');
  }
  revalidatePath('/finansai');
}

/** Pataisyti duomenis, kategoriją ir projektą (savininkas, administratorius, tvirtintojas; įkėlėjas – kol nepatvirtinta). */
export async function fixInvoice(f: FormData) {
  const me = await getMe();
  if (!me) return;
  const supabase = await createClient();
  const id = s(f, 'id')!;
  const { data: inv } = await supabase.from('invoices').select('uploaded_by,status').eq('id', id).single();
  if (!inv || !(await canEditInvoice(supabase, me, inv))) return;
  await supabase.from('invoices').update({ supplier: s(f, 'supplier'), number: s(f, 'number'), amount_eur: n(f, 'amount_eur'), due_date: s(f, 'due_date'), purpose: s(f, 'purpose'), category: cat(f), project: s(f, 'project'), is_prepayment: f.get('is_prepayment') === 'on', comment: null }).eq('id', id);
  await logAction('update', 'invoices', id, { fix: true });
  revalidatePath('/finansai');
}

/** Mėnesio suvestinė buhalterijai: visos to mėnesio sąskaitos su būsenomis. */
export async function sendSummary(f: FormData) {
  const me = await getMe();
  if (!me) return;
  const supabase = await createClient();
  const month = s(f, 'month') ?? new Date().toISOString().slice(0, 7);
  const { data } = await supabase.from('invoices').select('supplier,number,amount_eur,due_date,purpose,status,category,project,paid_method')
    .gte('created_at', `${month}-01`).lt('created_at', `${month}-31T23:59:59`).order('supplier');
  const rows = data ?? [];
  const sum = (st?: string) => rows.filter((r) => !st || r.status === st).reduce((a, r) => a + Number(r.amount_eur ?? 0), 0).toFixed(2);
  const body = `${month} mėn. sąskaitų suvestinė (${rows.length} vnt., ${sum()} €):\n\n` +
    rows.map((r) => `• ${r.supplier}, nr. ${r.number ?? '—'}, ${r.amount_eur ?? '—'} €, iki ${r.due_date ?? '—'} – ${r.status}${r.paid_method ? ` (${r.paid_method.toLowerCase()})` : ''}${r.category ? `, ${r.category}${r.project ? `: ${r.project}` : ''}` : ''}${r.purpose ? ` (${r.purpose})` : ''}`).join('\n') +
    `\n\nPatvirtinta, neapmokėta: ${sum('Patvirtinta')} €\nApmokėta: ${sum('Apmokėta')} €\nLaukia patvirtinimo: ${sum('Pateikta')} €\n\nSiuntė: ${me.full_name ?? me.email}`;
  const ok = await sendMail(process.env.ACCOUNTING_EMAIL, `Sąskaitų suvestinė ${month}`, body);
  await logAction('send', 'invoice_summary', month, { ok, count: rows.length });
  const { redirect } = await import('next/navigation');
  redirect(`/finansai?suvestine=${ok ? 'issiusta' : 'nepavyko'}`);
}

const line = (inv: { supplier: string; number: string | null; amount_eur: number | null; due_date: string | null }) =>
  `${inv.supplier}, nr. ${inv.number ?? '—'}, ${inv.amount_eur ?? '—'} €, apmokėti iki ${inv.due_date ?? '—'}`;

async function tellUploader(supabase: Awaited<ReturnType<typeof createClient>>, inv: { uploaded_by: string; comment: string | null } & Parameters<typeof line>[0], status: string) {
  const { data: who } = await supabase.from('profiles').select('email').eq('id', inv.uploaded_by).single();
  await sendMail(who?.email, `Jūsų įkelta sąskaita: ${status}`, `${line(inv)}\nBūsena: ${status}.${inv.comment ? `\nKomentaras: ${inv.comment}` : ''}`);
}

/** Tvirtintojo patvirtinimas. Sąskaita tampa „Patvirtinta“, kai patvirtina visi tvirtintojai (arba vienas, jei taip nustatyta). */
export async function approveInvoice(f: FormData) {
  const me = await getMe();
  if (!me) return;
  const supabase = await createClient();
  const id = s(f, 'id')!;
  if (!(await isApprover(supabase, me.id))) return;
  await supabase.from('invoice_approvals').upsert({ invoice_id: id, user_id: me.id });
  await logAction('approve', 'invoices', id);
  const st = await approvalState(supabase, id);
  if (st.done) {
    const { data: cur } = await supabase.from('invoices').select('paid_at').eq('id', id).single();
    const { data: inv } = await supabase.from('invoices').update({ status: cur?.paid_at ? 'Apmokėta' : 'Patvirtinta', approved_by: me.id, approved_at: new Date().toISOString(), comment: s(f, 'comment') })
      .eq('id', id).eq('status', 'Pateikta').select('*').single();
    if (inv && inv.status === 'Patvirtinta') {
      await sendMail(process.env.ACCOUNTING_EMAIL, `Sąskaita apmokėjimui: ${inv.supplier}`, `Patvirtinta apmokėti: ${line(inv)}.\nFailas – portale, skiltyje Finansai.`);
      await tellUploader(supabase, inv, 'Patvirtinta');
    }
  } else if (st.waiting.length) {
    const { data: inv } = await supabase.from('invoices').select('supplier,number,amount_eur,due_date').eq('id', id).single();
    if (inv) await sendMail(st.waiting.map((w) => w.email), `Sąskaita laukia jūsų patvirtinimo: ${inv.supplier}`, `${me.full_name ?? me.email} patvirtino: ${line(inv)}.\nLaukia jūsų patvirtinimo portale, skiltyje Finansai.`);
  }
  revalidatePath('/finansai');
}

/** Atšaukti savo patvirtinimą (kol sąskaita dar nepatvirtinta galutinai). */
export async function unapproveInvoice(f: FormData) {
  const me = await getMe();
  if (!me) return;
  const supabase = await createClient();
  const id = s(f, 'id')!;
  const { data: inv } = await supabase.from('invoices').select('status').eq('id', id).single();
  if (inv?.status !== 'Pateikta') return;
  await supabase.from('invoice_approvals').delete().eq('invoice_id', id).eq('user_id', me.id);
  await logAction('unapprove', 'invoices', id);
  revalidatePath('/finansai');
}

export async function rejectInvoice(f: FormData) {
  const me = await getMe();
  if (!me) return;
  const supabase = await createClient();
  const id = s(f, 'id')!;
  if (!(await isApprover(supabase, me.id))) return;
  const { data: inv } = await supabase.from('invoices').update({ status: 'Atmesta', comment: s(f, 'comment') }).eq('id', id).select('*').single();
  await logAction('reject', 'invoices', id);
  if (inv) await tellUploader(supabase, inv, 'Atmesta');
  revalidatePath('/finansai');
}

/** Apmokėta / neapmokėta ir būdas (pavedimu ar kortele). Žymi savininkas, administratorius, buhalterija, tvirtintojai. */
export async function setPaid(f: FormData) {
  const me = await getMe();
  if (!me) return;
  const supabase = await createClient();
  const id = s(f, 'id')!, method = s(f, 'method');
  const can = ['owner', 'facility_admin', 'accounting'].includes(me.role) || (await isApprover(supabase, me.id));
  if (!can) return;
  const { data: cur } = await supabase.from('invoices').select('status').eq('id', id).single();
  if (!cur || cur.status === 'Atmesta') return;
  if (method === 'Neapmokėta') {
    await supabase.from('invoices').update({ status: cur.status === 'Apmokėta' ? 'Patvirtinta' : cur.status, paid_method: null, paid_at: null, paid_by: null }).eq('id', id);
    await logAction('unpaid', 'invoices', id);
  } else if (method && (PAID_METHODS as readonly string[]).includes(method)) {
    // Apmokėti galima ir prieš patvirtinimą (pvz. išankstinė kortele); būsena „Apmokėta“ – kai jau patvirtinta.
    const { data: inv } = await supabase.from('invoices').update({ status: cur.status === 'Pateikta' ? 'Pateikta' : 'Apmokėta', paid_method: method, paid_at: new Date().toISOString(), paid_by: me.id })
      .eq('id', id).select('*').single();
    await logAction('paid', 'invoices', id, { method });
    if (inv) await tellUploader(supabase, inv, `Apmokėta (${method.toLowerCase()})`);
  }
  revalidatePath('/finansai');
}

/** Savininkas: kas tvirtina sąskaitas ir ar reikia visų patvirtinimų. */
export async function setApprovers(f: FormData) {
  const me = await getMe();
  if (me?.role !== 'owner') return;
  const supabase = await createClient();
  const ids = f.getAll('approver').map(String);
  if (!ids.length) return; // bent vienas tvirtintojas turi likti
  await supabase.from('profiles').update({ invoice_approver: false }).not('id', 'in', `(${ids.join(',')})`).eq('invoice_approver', true);
  await supabase.from('profiles').update({ invoice_approver: true }).in('id', ids);
  const rule = s(f, 'rule') === 'any' ? 'any' : 'all';
  await supabase.from('finance_settings').update({ approval_rule: rule, updated_at: new Date().toISOString() }).eq('id', 1);
  await logAction('update', 'invoice_approvers', undefined, { ids, rule });
  revalidatePath('/finansai');
}

export async function openFile(f: FormData) {
  const supabase = await createClient();
  const path = s(f, 'path')!;
  const { data } = await supabase.storage.from('files').createSignedUrl(path, 120, s(f, 'dl') ? { download: true } : undefined);
  await logAction('view', 'invoice_file', path);
  if (data?.signedUrl) {
    const { redirect } = await import('next/navigation');
    redirect(data.signedUrl);
  }
}

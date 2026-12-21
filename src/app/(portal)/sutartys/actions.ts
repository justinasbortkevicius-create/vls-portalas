'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getMe, logAction } from '@/lib/session';
import { readContract } from '@/lib/contractAI';
import { SERVICES } from '@/lib/services';

const s = (f: FormData, k: string) => (String(f.get(k) ?? '').trim() || null);
const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\b(uab|ab|mb|vsi|ii)\b|[„“"'.,]/g, '').replace(/\s+/g, ' ').trim();

async function guard() {
  const me = await getMe();
  if (!me || !['owner', 'facility_admin'].includes(me.role)) throw new Error('Neturite teisės');
  return me;
}

/**
 * Įkelti sutartį: nuskaitoma kita šalis, dalykas, galiojimas ir tiekėjo duomenys.
 * Susiejama su pasirinktu tiekėju arba rastu pagal pavadinimą; jei nėra – tiekėjas sukuriamas.
 * Tiekėjo tušti laukai (paslauga, aprašymas, kontaktai) užpildomi iš sutarties.
 */
export async function uploadContract(f: FormData) {
  await guard();
  const files = f.getAll('file').filter((x): x is File => x instanceof File && x.size > 0).slice(0, 10);
  if (!files.length) return;
  const supabase = await createClient();
  let supplierId = s(f, 'supplier_id');
  for (const file of files) {
    const d = await readContract(file, SERVICES);
    const file_path = `sutartys/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`;
    const up = await supabase.storage.from('files').upload(file_path, file);
    const { data: sups } = await supabase.from('suppliers').select('id,name,category,service,contact_person,phone,email,contract_id');
    let sup = (sups ?? []).find((x) => x.id === supplierId);
    if (!sup && d.counterparty) { const b = norm(d.counterparty); sup = (sups ?? []).find((x) => { const a = norm(x.name); return a && (a.includes(b) || b.includes(a)); }); }
    if (!sup && d.counterparty) {
      const { data } = await supabase.from('suppliers').insert({ name: d.counterparty, category: d.category ?? null, service: d.service ?? null, contact_person: d.contact_person ?? null, phone: d.phone ?? null, email: d.email ?? null })
        .select('id,name,category,service,contact_person,phone,email,contract_id').single();
      sup = data ?? undefined;
    }
    // Visi tos pačios įkėlimo partijos failai – tam pačiam tiekėjui (sutartis + priedai).
    if (sup) supplierId = sup.id;
    const found = [d.contact_person, d.phone, d.email].some(Boolean);
    const { data: con } = await supabase.from('facility_contracts').insert({
      title: d.subject ?? file.name, counterparty: sup?.name ?? d.counterparty ?? null, category: 'Kita',
      valid_from: d.valid_from ?? null, valid_to: d.valid_to ?? null, file_path: up.error ? null : file_path,
      supplier_id: sup?.id ?? null, notes: d.counterparty || d.subject ? (found ? null : 'Kontaktų sutartyje nėra') : `Patikrinti: ${d.note}`,
    }).select('id').single();
    if (sup) {
      const patch: Record<string, string> = {};
      for (const k of ['category', 'service', 'contact_person', 'phone', 'email'] as const) if (!sup[k] && d[k]) patch[k] = d[k]!;
      if (!sup.contract_id && con) patch.contract_id = con.id;
      if (Object.keys(patch).length) await supabase.from('suppliers').update(patch).eq('id', sup.id);
    }
    await logAction('create', 'facility_contracts', con?.id, { ai: d.note, supplier: sup?.name });
  }
  revalidatePath('/sutartys');
  revalidatePath('/ukis');
  redirect('/sutartys');
}

/** Dar kartą nuskaityti jau įkeltą sutartį: užpildo tuščius sutarties ir tiekėjo laukus. */
export async function rescanContract(f: FormData) {
  await guard();
  const supabase = await createClient();
  const id = s(f, 'id')!;
  const back = s(f, 'back') === '/ukis' ? '/ukis' : '/sutartys';
  const { data: c } = await supabase.from('facility_contracts').select('*').eq('id', id).single();
  if (!c?.file_path) redirect(back);
  const { data: blob } = await supabase.storage.from('files').download(c.file_path);
  if (!blob) redirect(back);
  const name = c.file_path.split('/').pop() ?? 'sutartis.pdf';
  const d = await readContract(new File([blob], name, { type: blob.type || (name.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg') }), SERVICES);
  const found = [d.contact_person, d.phone, d.email].some(Boolean);
  await supabase.from('facility_contracts').update({
    title: c.title && !c.title.includes(' – ') ? c.title : d.subject ?? c.title,
    valid_from: c.valid_from ?? d.valid_from ?? null, valid_to: c.valid_to ?? d.valid_to ?? null,
    notes: d.counterparty || d.subject ? (found ? null : 'Kontaktų sutartyje nėra') : `Patikrinti: ${d.note}`,
  }).eq('id', id);
  if (c.supplier_id) {
    const { data: sup } = await supabase.from('suppliers').select('category,service,contact_person,phone,email').eq('id', c.supplier_id).single();
    const patch: Record<string, string> = {};
    if (sup) for (const k of ['category', 'service', 'contact_person', 'phone', 'email'] as const) if (!sup[k] && d[k]) patch[k] = d[k]!;
    if (Object.keys(patch).length) await supabase.from('suppliers').update(patch).eq('id', c.supplier_id);
  }
  await logAction('rescan', 'facility_contracts', id, { ai: d.note, found });
  revalidatePath('/sutartys');
  revalidatePath('/ukis');
  redirect(back);
}

export async function saveContract(f: FormData) {
  await guard();
  const supabase = await createClient();
  const id = s(f, 'id')!;
  const supplier_id = s(f, 'supplier_id');
  const { data: sup } = supplier_id ? await supabase.from('suppliers').select('name').eq('id', supplier_id).single() : { data: null };
  await supabase.from('facility_contracts').update({
    title: s(f, 'title'), supplier_id, counterparty: sup?.name ?? s(f, 'counterparty'), valid_to: s(f, 'valid_to'), notes: null,
  }).eq('id', id);
  await logAction('update', 'facility_contracts', id);
  revalidatePath('/sutartys');
  revalidatePath('/ukis');
  redirect('/sutartys');
}

export async function openContract(f: FormData) {
  const supabase = await createClient();
  const path = s(f, 'path')!;
  const { data } = await supabase.storage.from('files').createSignedUrl(path, 120, s(f, 'dl') ? { download: true } : undefined);
  await logAction('view', 'contract_file', path);
  if (data?.signedUrl) redirect(data.signedUrl);
}

'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { logAction } from '@/lib/session';

const s = (f: FormData, k: string) => (String(f.get(k) ?? '').trim() || null);
const n = (f: FormData, k: string) => { const v = s(f, k); return v == null ? null : Number(v.replace(',', '.')); };

export async function addOrder(f: FormData) {
  const supabase = await createClient();
  const { data, error } = await supabase.from('facility_orders').insert({ item: s(f, 'item'), quantity: s(f, 'quantity'), supplier: s(f, 'supplier') }).select('id').single();
  if (!error) await logAction('create', 'facility_orders', data.id);
  revalidatePath('/ukis');
}

export async function setOrderStatus(f: FormData) {
  const supabase = await createClient();
  const id = s(f, 'id')!;
  await supabase.from('facility_orders').update({ status: s(f, 'status'), amount_eur: n(f, 'amount_eur') }).eq('id', id);
  await logAction('update', 'facility_orders', id, { status: s(f, 'status') });
  revalidatePath('/ukis');
}

export async function addContract(f: FormData) {
  const supabase = await createClient();
  let file_path: string | null = null;
  const file = f.get('file');
  if (file instanceof File && file.size > 0) {
    file_path = `sutartys/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`;
    const up = await supabase.storage.from('files').upload(file_path, file);
    if (up.error) file_path = null;
  }
  const { data } = await supabase.from('facility_contracts').insert({
    title: s(f, 'title'), counterparty: s(f, 'counterparty'), category: s(f, 'category'),
    valid_from: s(f, 'valid_from'), valid_to: s(f, 'valid_to'), monthly_eur: n(f, 'monthly_eur'), file_path,
  }).select('id').single();
  if (data) await logAction('create', 'facility_contracts', data.id);
  revalidatePath('/ukis');
}

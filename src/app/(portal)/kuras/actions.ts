'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { logAction } from '@/lib/session';

const s = (f: FormData, k: string) => (String(f.get(k) ?? '').trim() || null);
const n = (f: FormData, k: string) => { const v = s(f, k); return v == null ? null : Number(v.replace(',', '.')); };

export async function addFuel(f: FormData) {
  const supabase = await createClient();
  let file_path: string | null = null;
  const file = f.get('file');
  if (file instanceof File && file.size > 0) {
    file_path = `kuras/${s(f, 'period')}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`;
    const up = await supabase.storage.from('files').upload(file_path, file);
    if (up.error) file_path = null;
  }
  const { data } = await supabase.from('fuel_reports').insert({
    period: s(f, 'period'), vehicle: s(f, 'vehicle'), driver: s(f, 'driver'),
    liters: n(f, 'liters'), amount_eur: n(f, 'amount_eur'), km: n(f, 'km'), file_path,
  }).select('id').single();
  if (data) await logAction('create', 'fuel_reports', data.id);
  revalidatePath('/kuras');
}

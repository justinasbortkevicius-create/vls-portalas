'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { logAction } from '@/lib/session';

const n = (f: FormData, k: string) => { const v = String(f.get(k) ?? '').trim().replace(/\s/g, '').replace(',', '.'); return v === '' ? null : Number(v); };

export async function saveBudget(f: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const row = { monday_id: String(f.get('id')), projektas: String(f.get('projektas')), biudzetas_val: n(f, 'val'), biudzetas_eur: n(f, 'eur'), updated_at: new Date().toISOString(), updated_by: user?.id ?? null };
  const { error } = await supabase.from('project_budgets').upsert(row);
  if (!error) await logAction('update', 'project_budgets', row.monday_id, { val: row.biudzetas_val, eur: row.biudzetas_eur });
  revalidatePath('/projektai');
}

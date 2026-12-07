'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { logAction } from '@/lib/session';

const s = (f: FormData, k: string) => (String(f.get(k) ?? '').trim() || null);

export async function requestLeave(f: FormData) {
  const supabase = await createClient();
  const { data } = await supabase.from('hr_leave_requests').insert({ type: s(f, 'type'), date_from: s(f, 'date_from'), date_to: s(f, 'date_to'), comment: s(f, 'comment') }).select('id').single();
  if (data) await logAction('create', 'hr_leave_requests', data.id);
  revalidatePath('/hr');
}

export async function decideLeave(f: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const id = s(f, 'id')!;
  await supabase.from('hr_leave_requests').update({ status: s(f, 'status'), decided_by: user?.id }).eq('id', id);
  await logAction('update', 'hr_leave_requests', id, { status: s(f, 'status') });
  revalidatePath('/hr');
}

export async function addEmployee(f: FormData) {
  const supabase = await createClient();
  const level = s(f, 'level');
  const { data } = await supabase.from('hr_employees').insert({ full_name: s(f, 'full_name'), position: s(f, 'position'), level: level ? Number(level) : null, start_date: s(f, 'start_date'), email: s(f, 'email'), phone: s(f, 'phone') }).select('id').single();
  if (data) await logAction('create', 'hr_employees', data.id);
  revalidatePath('/hr');
}

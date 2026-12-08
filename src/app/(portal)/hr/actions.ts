'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getMe, logAction } from '@/lib/session';
import { sendMail } from '@/lib/notify';

const s = (f: FormData, k: string) => (String(f.get(k) ?? '').trim() || null);

export async function requestLeave(f: FormData) {
  const me = await getMe();
  const supabase = await createClient();
  const { data } = await supabase.from('hr_leave_requests').insert({ type: s(f, 'type'), date_from: s(f, 'date_from'), date_to: s(f, 'date_to'), comment: s(f, 'comment') }).select('id').single();
  if (data) {
    await logAction('create', 'hr_leave_requests', data.id);
    await sendMail(process.env.APPROVER_EMAIL, `Naujas atostogų prašymas: ${me?.full_name ?? me?.email}`,
      `${me?.full_name ?? me?.email} prašo: ${s(f, 'type')}, ${s(f, 'date_from')} – ${s(f, 'date_to')}.\nKomentaras: ${s(f, 'comment') ?? '—'}\nPatvirtinti galima portale, skiltyje „HR ir atostogos“.`);
  }
  revalidatePath('/hr');
}

export async function decideLeave(f: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const id = s(f, 'id')!, status = s(f, 'status');
  const { data: req } = await supabase.from('hr_leave_requests').update({ status, decided_by: user?.id }).eq('id', id).select('*').single();
  await logAction('update', 'hr_leave_requests', id, { status });
  if (req) {
    const { data: who } = await supabase.from('profiles').select('email,full_name').eq('id', req.user_id).single();
    const line = `${who?.full_name ?? who?.email}: ${req.type}, ${req.date_from} – ${req.date_to}`;
    await sendMail(who?.email, `Jūsų prašymas: ${status}`, `${line}\nBūsena: ${status}.`);
    // Patvirtintos atostogos – buhalterijai (darbo užmokesčio skaičiavimui).
    if (status === 'Patvirtinta') await sendMail(process.env.ACCOUNTING_EMAIL, `Patvirtintos atostogos: ${who?.full_name ?? who?.email}`, `${line}\nPatvirtinta portale.`);
  }
  revalidatePath('/hr');
}

export async function addEmployee(f: FormData) {
  const supabase = await createClient();
  const level = s(f, 'level');
  const { data } = await supabase.from('hr_employees').insert({ full_name: s(f, 'full_name'), position: s(f, 'position'), level: level ? Number(level) : null, start_date: s(f, 'start_date'), email: s(f, 'email'), phone: s(f, 'phone') }).select('id').single();
  if (data) await logAction('create', 'hr_employees', data.id);
  revalidatePath('/hr');
}

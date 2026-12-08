'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getMe, logAction } from '@/lib/session';
import { sendMail } from '@/lib/notify';

const s = (f: FormData, k: string) => (String(f.get(k) ?? '').trim() || null);

export async function savePlan(f: FormData) {
  const me = await getMe(); if (!me) return;
  const supabase = await createClient();
  const emp = s(f, 'emp')!, sub = s(f, 'sub'), y = s(f, 'y');
  const admin = ['owner', 'hr', 'manager'].includes(me.role);
  const errs: string[] = [];
  for (const k of [1, 2, 3]) {
    const id = s(f, `id${k}`), a = s(f, `nuo${k}`), b = s(f, `iki${k}`);
    if (a && b && b < a) { errs.push(`${k} dalis: „Iki“ ankstesnė nei „Nuo“`); continue; }
    if (!a || !b) { if (id) await supabase.from('leave_plan').delete().eq('id', id); continue; }
    const row = { employee_id: emp, part: k, date_from: a, date_to: b, substitute_id: sub, status: 'Pateikta', updated_at: new Date().toISOString() };
    const r = id ? await supabase.from('leave_plan').update(row).eq('id', id) : await supabase.from('leave_plan').insert(row);
    if (r.error) errs.push(`${k} dalis: ${r.error.message}`);
  }
  await logAction('update', 'leave_plan', emp);
  if (!admin && !errs.length) await sendMail(process.env.APPROVER_EMAIL, `Atostogų planas: ${me.full_name ?? me.email}`, `${me.full_name ?? me.email} pateikė / pakeitė atostogų planą. Peržiūrėti ir patvirtinti – portale, „Atostogų planas“.`);
  revalidatePath('/atostogos');
  redirect(`/atostogos?y=${y}&emp=${emp}${errs.length ? `&klaida=${encodeURIComponent(errs.join('; '))}` : '&ok=1'}`);
}

export async function decidePlan(f: FormData) {
  const supabase = await createClient();
  const emp = s(f, 'emp')!, status = s(f, 'status')!;
  await supabase.from('leave_plan').update({ status, updated_at: new Date().toISOString() }).eq('employee_id', emp).neq('status', status);
  await logAction('update', 'leave_plan', emp, { status });
  revalidatePath('/atostogos');
  redirect(`/atostogos?y=${s(f, 'y')}`);
}

export async function saveGroups(f: FormData) {
  const supabase = await createClient();
  for (const name of f.getAll('g').map(String)) await supabase.from('leave_groups').update({ min_working: Number(f.get(`min_${name}`) ?? 0) }).eq('name', name);
  if (s(f, 'min_main_days')) await supabase.from('leave_settings').upsert({ key: 'min_main_days', value: s(f, 'min_main_days') });
  if (s(f, 'deadline')) await supabase.from('leave_settings').upsert({ key: 'deadline', value: s(f, 'deadline') });
  await logAction('update', 'leave_settings');
  revalidatePath('/atostogos');
  redirect(`/atostogos?y=${s(f, 'y')}`);
}

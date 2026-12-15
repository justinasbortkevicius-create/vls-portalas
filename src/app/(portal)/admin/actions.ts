'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { cookies, headers } from 'next/headers';
import { createServiceClient } from '@/lib/supabase/server';
import { getMe, logAction } from '@/lib/session';
import { PAGES, type Role } from '@/lib/roles';

const ALL: Role[] = ['owner', 'facility_admin', 'manager', 'hr', 'employee', 'shareholder', 'accounting'];
// Ūkio administratorius gali kviesti tik darbuotojus ir negali keisti rolių.
const allowedRoles = (me: Role): Role[] => (me === 'owner' ? ALL : me === 'facility_admin' ? ['employee'] : []);

export async function invite(f: FormData) {
  const me = await getMe();
  const role = String(f.get('role')) as Role;
  const email = String(f.get('email') ?? '').trim().toLowerCase();
  if (!me || !allowedRoles(me.role).includes(role) || !email) redirect(`/admin?klaida=${encodeURIComponent('Neleidžiama kviesti su šia role')}`);
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) redirect(`/admin?klaida=${encodeURIComponent('Cloudflare nenustatytas SUPABASE_SERVICE_ROLE_KEY – kvietimų siųsti negalima')}`);
  const admin = createServiceClient();
  const full_name = String(f.get('full_name') ?? '').trim() || email;
  // Laiško Supabase nesiunčia (nemokamas paštas siunčia tik komandai) – sugeneruojame nuorodą, ją išsiunčia kviečiantysis.
  let { data, error } = await admin.auth.admin.generateLink({ type: 'invite', email, options: { data: { full_name } } });
  let kind: 'invite' | 'magiclink' = 'invite';
  if (error && /already|registered|exists/i.test(error.message)) {
    ({ data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email }));
    kind = 'magiclink';
  }
  if (error || !data?.user || !data.properties?.hashed_token) redirect(`/admin?klaida=${encodeURIComponent(`Kvietimas nesukurtas (${email}): ${error?.message ?? 'nežinoma klaida'}`)}`);
  const h = await headers();
  const origin = process.env.PORTAL_URL || `https://${h.get('host')}`;
  const link = `${origin}/auth/confirm?token_hash=${encodeURIComponent(data.properties.hashed_token)}&type=${kind}`;
  (await cookies()).set('kvietimas', JSON.stringify({ email, name: full_name, link }), { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 900, path: '/admin' });
  await admin.from('profiles').update({ role }).eq('id', data.user.id);
  const pages = f.getAll('page').map(String).filter((h) => PAGES.some((p) => p.href === h));
  if (me.role === 'owner' && pages.length) await admin.from('user_pages').upsert({ user_id: data.user.id, pages, updated_by: me.id });
  await logAction('invite', 'profiles', data.user.id, { email, role, pages });
  revalidatePath('/admin');
  redirect(`/admin?ok=${encodeURIComponent(`Kvietimas paruoštas: ${email} – nukopijuokite tekstą žemiau ir išsiųskite`)}`);
}

export async function setRole(f: FormData) {
  const me = await getMe();
  if (me?.role !== 'owner') throw new Error('Roles keičia tik savininkas');
  const id = String(f.get('id')), role = String(f.get('role')) as Role;
  if (!ALL.includes(role)) throw new Error('Bloga rolė');
  await createServiceClient().from('profiles').update({ role }).eq('id', id);
  await logAction('role_change', 'profiles', id, { role });
  revalidatePath('/admin');
}

export async function setActive(f: FormData) {
  const me = await getMe();
  const id = String(f.get('id')), active = f.get('active') === 'true';
  const admin = createServiceClient();
  const { data: target } = await admin.from('profiles').select('role').eq('id', id).single();
  if (!me || id === me.id) throw new Error('Neleidžiama');
  if (me.role !== 'owner' && !(me.role === 'facility_admin' && target?.role === 'employee')) throw new Error('Neleidžiama');
  await admin.from('profiles').update({ active }).eq('id', id);
  await logAction(active ? 'activate' : 'deactivate', 'profiles', id);
  revalidatePath('/admin');
}

/** Savininkas nustato, kurias skiltis žmogus mato. „Pagal rolę“ arba tuščias sąrašas – įrašas pašalinamas. */
export async function setPages(f: FormData) {
  const me = await getMe();
  if (me?.role !== 'owner') throw new Error('Skiltis nustato tik savininkas');
  const id = String(f.get('id'));
  const pages = f.getAll('page').map(String).filter((h) => PAGES.some((p) => p.href === h));
  const admin = createServiceClient();
  if (f.get('mode') === 'role' || !pages.length) await admin.from('user_pages').delete().eq('user_id', id);
  else {
    const { error } = await admin.from('user_pages').upsert({ user_id: id, pages, updated_by: me.id, updated_at: new Date().toISOString() });
    if (error) redirect(`/admin?klaida=${encodeURIComponent(`Skiltys neišsaugotos: ${error.message}. Ar paleista migracija 0008_pardavimai.sql?`)}`);
  }
  await logAction('update', 'user_pages', id, { pages: f.get('mode') === 'role' ? 'pagal rolę' : pages });
  revalidatePath('/admin');
}

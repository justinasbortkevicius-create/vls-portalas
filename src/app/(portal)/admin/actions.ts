'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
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
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { full_name: String(f.get('full_name') ?? '').trim() || email },
  });
  // Klaida rodoma puslapyje (ne bendras „server error“), kad būtų aišku, ką taisyti.
  if (error || !data?.user) redirect(`/admin?klaida=${encodeURIComponent(`Kvietimas neišsiųstas (${email}): ${error?.message ?? 'nežinoma klaida'}`)}`);
  await admin.from('profiles').update({ role }).eq('id', data.user.id);
  const pages = f.getAll('page').map(String).filter((h) => PAGES.some((p) => p.href === h));
  if (me.role === 'owner' && pages.length) await admin.from('user_pages').upsert({ user_id: data.user.id, pages, updated_by: me.id });
  await logAction('invite', 'profiles', data.user.id, { email, role, pages });
  revalidatePath('/admin');
  redirect(`/admin?ok=${encodeURIComponent(`Kvietimas išsiųstas: ${email}`)}`);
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

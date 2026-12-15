'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { cookies, headers } from 'next/headers';
import { createClient, createServiceClient } from '@/lib/supabase/server';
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

type DB = Awaited<ReturnType<typeof createClient>>;
const fail = (msg: string): never => redirect(`/admin?klaida=${encodeURIComponent(msg)}`);

/**
 * Pakeitimą bando su serverio raktu, o jei jo nėra arba jam trūksta teisių – su prisijungusio
 * savininko sesija (RLS leidžia savininkui keisti profiles ir user_pages). Grąžina klaidą arba null.
 */
async function write(run: (db: DB) => PromiseLike<{ error: { message: string } | null; data?: unknown }>): Promise<string | null> {
  const errors: string[] = [];
  const clients: (() => Promise<DB>)[] = [];
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) clients.push(async () => createServiceClient() as unknown as DB);
  clients.push(createClient);
  for (const make of clients) {
    try {
      const { error, data } = await run(await make());
      if (error) { errors.push(error.message); continue; }
      if (Array.isArray(data) && data.length === 0) { errors.push('įrašas nepakeistas (nėra teisių arba vartotojas nerastas)'); continue; }
      return null;
    } catch (e) { errors.push(e instanceof Error ? e.message : String(e)); }
  }
  return errors.join('; ') || 'nežinoma klaida';
}

export async function setRole(f: FormData) {
  const me = await getMe();
  if (me?.role !== 'owner') fail('Roles keičia tik savininkas');
  const id = String(f.get('id')), role = String(f.get('role')) as Role;
  if (!ALL.includes(role)) fail('Bloga rolė');
  const err = await write((db) => db.from('profiles').update({ role }).eq('id', id).select('id'));
  if (err) fail(`Rolė nepakeista: ${err}`);
  await logAction('role_change', 'profiles', id, { role });
  revalidatePath('/admin');
  redirect(`/admin?ok=${encodeURIComponent('Rolė pakeista')}`);
}

export async function setActive(f: FormData) {
  const me = await getMe();
  const id = String(f.get('id')), active = f.get('active') === 'true';
  if (!me || id === me.id) fail('Savo prieigos keisti negalima');
  if (me!.role !== 'owner') {
    // Ūkio administratorius gali įjungti / išjungti tik darbuotojus.
    const { data: target } = await (await createClient()).from('profiles').select('role').eq('id', id).single();
    if (!(me!.role === 'facility_admin' && target?.role === 'employee')) fail('Neleidžiama keisti šio vartotojo prieigos');
  }
  const err = await write((db) => db.from('profiles').update({ active }).eq('id', id).select('id'));
  if (err) fail(`Prieiga nepakeista: ${err}`);
  await logAction(active ? 'activate' : 'deactivate', 'profiles', id);
  revalidatePath('/admin');
  redirect(`/admin?ok=${encodeURIComponent(active ? 'Prieiga įjungta' : 'Prieiga išjungta')}`);
}

/** Savininkas nustato, kurias skiltis žmogus mato. „Pagal rolę“ arba tuščias sąrašas – įrašas pašalinamas. */
export async function setPages(f: FormData) {
  const me = await getMe();
  if (me?.role !== 'owner') fail('Skiltis nustato tik savininkas');
  const id = String(f.get('id'));
  const pages = f.getAll('page').map(String).filter((h) => PAGES.some((p) => p.href === h));
  let byRole = f.get('mode') === 'role' || !pages.length;
  if (byRole && pages.length) {
    // Pažymėjo varneles, bet paliko „Pagal rolę“: jei žymėjimas skiriasi nuo rolės ir individualių skilčių dar nėra – saugome pažymėtas.
    const db = await createClient();
    const [{ data: prof }, { data: cur }] = await Promise.all([
      db.from('profiles').select('role').eq('id', id).single(),
      db.from('user_pages').select('pages').eq('user_id', id).maybeSingle(),
    ]);
    const roleSet = PAGES.filter((p) => p.href !== '/' && prof && p.roles.includes(prof.role as Role)).map((p) => p.href).sort().join();
    if (!cur?.pages?.length && roleSet !== [...pages].sort().join()) byRole = false;
  }
  const err = byRole
    ? await write((db) => db.from('user_pages').delete().eq('user_id', id))
    : await write((db) => db.from('user_pages').upsert({ user_id: id, pages, updated_by: me!.id, updated_at: new Date().toISOString() }).select('user_id'));
  if (err) fail(`Skiltys neišsaugotos: ${err}`);
  await logAction('update', 'user_pages', id, { pages: byRole ? 'pagal rolę' : pages });
  revalidatePath('/admin');
  redirect(`/admin?ok=${encodeURIComponent(byRole ? 'Skiltys: pagal rolę' : 'Skiltys išsaugotos')}`);
}

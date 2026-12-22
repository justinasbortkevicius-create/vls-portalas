'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { cookies, headers } from 'next/headers';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { getMe, logAction } from '@/lib/session';
import { PAGES, type Role } from '@/lib/roles';
import { sendMail } from '@/lib/notify';

const ALL: Role[] = ['owner', 'facility_admin', 'manager', 'hr', 'employee', 'shareholder', 'accounting'];
// Ūkio administratorius gali kviesti tik darbuotojus ir negali keisti rolių.
const allowedRoles = (me: Role): Role[] => (me === 'owner' ? ALL : me === 'facility_admin' ? ['employee'] : []);

/** Laikinas slaptažodis: be painių simbolių (0/O, 1/l). */
function tempPassword() {
  const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(b, (x) => abc[x % abc.length]).join('');
}

async function portalUrl() {
  const h = await headers();
  return process.env.PORTAL_URL || `https://${h.get('host')}`;
}

function loginText(name: string, email: string, password: string, url: string) {
  const first = name.includes('@') ? '' : ` ${name.split(' ')[0]}`;
  return `Labas${first},

sukūriau tau prieigą prie SOLO Design portalo.

Adresas: ${url}
El. paštas: ${email}
Laikinas slaptažodis: ${password}

Prisijungęs pirmą kartą, susikurk savo slaptažodį (portalas pasiūlys tai padaryti iš karto).

Justinas`;
}

/**
 * Nustato laikiną slaptažodį, pažymi, kad jį reikia pasikeisti, ir išsiunčia laišką.
 * Jei laiško išsiųsti nepavyksta – tekstą su slaptažodžiu parodo savininkui nukopijuoti.
 */
async function issuePassword(userId: string, email: string, name: string) {
  const admin = createServiceClient();
  const password = tempPassword();
  const { data: u } = await admin.auth.admin.getUserById(userId);
  const { error } = await admin.auth.admin.updateUserById(userId, {
    password, email_confirm: true,
    user_metadata: { ...(u?.user?.user_metadata ?? {}), must_change_password: true, temp_password: password },
  });
  if (error) return { error: error.message };
  const url = await portalUrl();
  const text = loginText(name, email, password, url);
  const sent = await sendMail(email, 'Prieiga prie SOLO Design portalo', text);
  if (!sent) (await cookies()).set('kvietimas', JSON.stringify({ email, name, text }), { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 900, path: '/admin' });
  return { sent };
}

export async function invite(f: FormData) {
  const me = await getMe();
  const role = String(f.get('role')) as Role;
  const email = String(f.get('email') ?? '').trim().toLowerCase();
  if (!me || !allowedRoles(me.role).includes(role) || !email) fail('Neleidžiama kviesti su šia role');
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) fail('Cloudflare nenustatytas SUPABASE_SERVICE_ROLE_KEY – vartotojų kurti negalima');
  const admin = createServiceClient();
  const full_name = String(f.get('full_name') ?? '').trim() || email;
  // Vartotojas sukuriamas iš karto patvirtintu el. paštu; jei jau yra – naudojamas esamas.
  let userId: string | null = null;
  const created = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { full_name } });
  if (created.data?.user) userId = created.data.user.id;
  else {
    const { data: prof } = await admin.from('profiles').select('id').ilike('email', email).maybeSingle();
    userId = prof?.id ?? null;
    if (!userId) fail(`Vartotojas nesukurtas (${email}): ${created.error?.message ?? 'nežinoma klaida'}`);
  }
  await admin.from('profiles').update({ role, active: true }).eq('id', userId!);
  const pages = f.getAll('page').map(String).filter((h) => PAGES.some((p) => p.href === h));
  if (me!.role === 'owner' && pages.length) await admin.from('user_pages').upsert({ user_id: userId!, pages, updated_by: me!.id });
  const res = await issuePassword(userId!, email, full_name);
  if ('error' in res) fail(`Slaptažodis nenustatytas (${email}): ${res.error}`);
  await logAction('invite', 'profiles', userId!, { email, role, pages, sent: 'sent' in res ? res.sent : false });
  revalidatePath('/admin');
  redirect(`/admin?ok=${encodeURIComponent('sent' in res && res.sent ? `Prieiga sukurta, laiškas su slaptažodžiu išsiųstas: ${email}` : `Prieiga sukurta: ${email} – laiško išsiųsti nepavyko, nukopijuokite tekstą žemiau`)}`);
}

/** Naujas laikinas slaptažodis esamam vartotojui (pamiršo arba dar nebuvo prisijungęs). */
export async function resetPassword(f: FormData) {
  const me = await getMe();
  const id = String(f.get('id'));
  if (!me || id === me.id) fail('Neleidžiama');
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) fail('Cloudflare nenustatytas SUPABASE_SERVICE_ROLE_KEY');
  const admin = createServiceClient();
  const { data: p } = await admin.from('profiles').select('email,full_name,role,active').eq('id', id).single();
  if (!p) fail('Vartotojas nerastas');
  if (me!.role !== 'owner' && !(me!.role === 'facility_admin' && p!.role === 'employee')) fail('Neleidžiama');
  if (!p!.active) await write((db) => db.from('profiles').update({ active: true }).eq('id', id).select('id'));
  const res = await issuePassword(id, p!.email, p!.full_name ?? p!.email);
  if ('error' in res) fail(`Slaptažodis nenustatytas: ${res.error}`);
  await logAction('password_reset', 'profiles', id);
  revalidatePath('/admin');
  redirect(`/admin?ok=${encodeURIComponent('sent' in res && res.sent ? `Laiškas su slaptažodžiu išsiųstas: ${p!.email}` : `Slaptažodis nustatytas: ${p!.email} – laiško išsiųsti nepavyko, nukopijuokite tekstą žemiau`)}`);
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
  // Įjungus žmogų, kuris dar nė karto nesijungė, – iš karto sukuriamas slaptažodis ir išsiunčiamas laiškas.
  let note = '';
  if (active && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const admin = createServiceClient();
    const { data: u } = await admin.auth.admin.getUserById(id);
    if (u?.user && !u.user.last_sign_in_at) {
      const { data: p } = await admin.from('profiles').select('email,full_name').eq('id', id).single();
      const res = p ? await issuePassword(id, p.email, p.full_name ?? p.email) : { error: 'profilis nerastas' };
      note = 'error' in res ? ` (slaptažodis nenustatytas: ${res.error})` : res.sent ? ', laiškas su slaptažodžiu išsiųstas' : ' – laiško išsiųsti nepavyko, nukopijuokite tekstą žemiau';
    }
  }
  revalidatePath('/admin');
  redirect(`/admin?ok=${encodeURIComponent((active ? 'Prieiga įjungta' : 'Prieiga išjungta') + note)}`);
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

/** Savininkas: laikinus slaptažodžius sukuria visiems, kurie dar nė karto nesijungė (laiškai nesiunčiami). */
export async function passwordsForAll() {
  const me = await getMe();
  if (me?.role !== 'owner') fail('Tik savininkas');
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) fail('Cloudflare nenustatytas SUPABASE_SERVICE_ROLE_KEY');
  const admin = createServiceClient();
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) fail(`Vartotojų sąrašas negautas: ${error.message}`);
  let n = 0;
  for (const u of data!.users) {
    if (u.id === me!.id || u.last_sign_in_at || u.user_metadata?.temp_password) continue;
    const password = tempPassword();
    const r = await admin.auth.admin.updateUserById(u.id, { password, email_confirm: true, user_metadata: { ...(u.user_metadata ?? {}), must_change_password: true, temp_password: password } });
    if (!r.error) n++;
  }
  await logAction('password_bulk', 'profiles', undefined, { count: n });
  revalidatePath('/admin');
  redirect(`/admin?ok=${encodeURIComponent(`Laikini slaptažodžiai sukurti: ${n}. Matosi prie kiekvieno vartotojo.`)}`);
}

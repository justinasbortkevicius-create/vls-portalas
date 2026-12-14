import { redirect } from 'next/navigation';
import { createClient } from './supabase/server';
import type { Role } from './roles';
import { allowed, firstAllowed, pageOverride } from './access';

export type Me = { id: string; email: string; full_name: string | null; role: Role };

export async function getMe(): Promise<Me | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from('profiles').select('id,email,full_name,role,active').eq('id', user.id).single();
  if (!data || !data.active) return null;
  return data as Me;
}

/** Puslapio sargas: be prisijungimo – į /login, be teisės – į apžvalgą. Peržiūra įrašoma į žurnalą. */
export async function requirePage(href: string): Promise<Me> {
  const me = await getMe();
  if (!me) redirect('/login');
  // Savininkas gali kiekvienam žmogui nustatyti skiltis (user_pages); kitaip – pagal rolę.
  const ov = me.role === 'owner' ? null : await pageOverride(me.id);
  if (!allowed(me.role, ov, href)) {
    const first = firstAllowed(me.role, ov);
    redirect(href === '/' && first !== '/' ? first : (first === href ? '/login' : `${first}?be-teisiu=1`));
  }
  await logAction('view', href);
  return me;
}

export async function logAction(action: string, object: string, objectId?: string, details?: Record<string, unknown>) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  await supabase.from('audit_log').insert({ user_id: user.id, action, object, object_id: objectId ?? null, details: details ?? null });
}

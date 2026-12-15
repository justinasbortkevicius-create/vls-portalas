'use server';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}

/** Prisijungęs žmogus nustato arba keičia savo slaptažodį. */
export async function setPassword(f: FormData) {
  const p1 = String(f.get('password') ?? '');
  const p2 = String(f.get('password2') ?? '');
  if (p1.length < 8) redirect(`/slaptazodis?klaida=${encodeURIComponent('Slaptažodis per trumpas (bent 8 simboliai)')}`);
  if (p1 !== p2) redirect(`/slaptazodis?klaida=${encodeURIComponent('Slaptažodžiai nesutampa')}`);
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: p1, data: { must_change_password: false, temp_password: null } });
  if (error) redirect(`/slaptazodis?klaida=${encodeURIComponent(error.message)}`);
  redirect('/slaptazodis?ok=1');
}

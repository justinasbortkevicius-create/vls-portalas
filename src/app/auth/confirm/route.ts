import { NextResponse } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

/** Kvietimo / slaptažodžio atkūrimo nuoroda iš laiško: {{ .SiteURL }}/auth/confirm?token_hash=...&type=invite */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const token_hash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type') as EmailOtpType | null;
  const fail = (m: string) => NextResponse.redirect(new URL(`/login?klaida=${encodeURIComponent(m)}`, url.origin));
  if (!token_hash || !type) return fail('Nuoroda nepilna');
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type, token_hash });
  if (error) return fail(`${error.message} (nuoroda galioja vieną kartą ir ribotą laiką – paprašykite naujo kvietimo)`);
  // Ši nuoroda naudojama kvietimams – po jos žmogus susikuria slaptažodį.
  const next = '/slaptazodis?naujas=1';
  return NextResponse.redirect(new URL(next, url.origin));
}

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const fail = (m: string) => NextResponse.redirect(new URL(`/login?klaida=${encodeURIComponent(m)}`, url.origin));
  const err = url.searchParams.get('error_description');
  if (err) return fail(err);
  if (!code) return fail('Nuorodoje nėra prisijungimo kodo');
  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return fail(`${error.message} (atidarykite nuorodą toje pačioje naršyklėje, kurioje jos prašėte)`);
  return NextResponse.redirect(new URL('/', url.origin));
}

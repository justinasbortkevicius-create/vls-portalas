import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/session';
import { setPassword } from '../actions';
import { createClient } from '@/lib/supabase/server';

export default async function Slaptazodis({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await getMe();
  if (!me) redirect('/login');
  const sp = await searchParams;
  const { data: { user } } = await (await createClient()).auth.getUser();
  const must = !!user?.user_metadata?.must_change_password;
  return (
    <>
      <h1>{sp.naujas || must ? 'Sveiki prisijungę' : 'Slaptažodis'}</h1>
      <p className="muted">
        {must
          ? 'Jungiatės su laikinu slaptažodžiu – susikurkite savo. Kitą kartą jungsitės el. paštu ir šiuo slaptažodžiu.'
          : sp.naujas
          ? 'Susikurkite slaptažodį – kitą kartą jungsitės el. paštu ir slaptažodžiu.'
          : 'Čia galite nustatyti arba pakeisti savo slaptažodį.'}
      </p>
      {sp.ok && <div className="notice">Slaptažodis išsaugotas.</div>}
      {sp.klaida && <div className="notice">Klaida: {sp.klaida}</div>}
      <form action={setPassword} className="card" style={{ maxWidth: 380, display: 'grid', gap: 12 }}>
        <p className="muted">{me.email}</p>
        <label>Naujas slaptažodis (bent 8 simboliai)<input type="password" name="password" minLength={8} required autoComplete="new-password" /></label>
        <label>Pakartokite<input type="password" name="password2" minLength={8} required autoComplete="new-password" /></label>
        <button type="submit">Išsaugoti slaptažodį</button>
        {sp.naujas && !must && <Link href="/" className="muted">Praleisti</Link>}
      </form>
    </>
  );
}

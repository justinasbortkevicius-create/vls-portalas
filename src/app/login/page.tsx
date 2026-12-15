'use client';
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const supabase = createClient();
  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get('klaida');
    if (k) setMsg(`Nepavyko: ${k}`); // eslint-disable-line react-hooks/set-state-in-effect
  }, []);
  const redirectTo = typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : undefined;

  const microsoft = () => supabase.auth.signInWithOAuth({ provider: 'azure', options: { scopes: 'email', redirectTo } });
  const link = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return setMsg(`Neprisijungta: ${error.message}`);
      const { data: u } = await supabase.auth.getUser();
      const { data: prof, error: pe } = await supabase.from('profiles').select('role,active').eq('id', u.user?.id ?? '').maybeSingle();
      if (pe) return setMsg(`Slaptažodis teisingas, bet profilio klaida: ${pe.message}`);
      if (!prof) return setMsg('Slaptažodis teisingas, bet profilis nerastas (reikia paleisti setup.sql arba sukurti vartotoją iš naujo).');
      if (!prof.active) return setMsg('Slaptažodis teisingas, bet vartotojas išjungtas.');
      setMsg(`Prisijungta (rolė: ${prof.role}). Kraunama...`);
      window.location.href = u.user?.user_metadata?.must_change_password ? '/slaptazodis?naujas=1' : '/';
      return;
    }
    // shouldCreateUser: false – prisijungti gali tik pakviesti žmonės.
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo, shouldCreateUser: false } });
    setMsg(error ? `Nepavyko: ${error.message}` : 'Patikrinkite paštą: išsiuntėme prisijungimo nuorodą.');
  };

  return (
    <main style={{ maxWidth: 380, margin: '12vh auto', padding: 20 }} className="card">
      <h1 style={{ marginBottom: 6 }}>SOLO Design portalas</h1>
      <p className="muted" style={{ marginBottom: 20 }}>Prisijungimas tik pakviestiems vartotojams.</p>
      <button style={{ width: '100%' }} onClick={microsoft}>Prisijungti su Microsoft 365</button>
      <p className="muted" style={{ textAlign: 'center', margin: '16px 0' }}>arba</p>
      <form onSubmit={link} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <label>El. paštas<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Slaptažodis (jei turite)<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <button className="ghost" type="submit">{password ? 'Prisijungti' : 'Gauti prisijungimo nuorodą'}</button>
      </form>
      {msg && <p className="muted" style={{ marginTop: 12 }}>{msg}</p>}
    </main>
  );
}

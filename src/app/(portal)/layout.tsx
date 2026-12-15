import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { PAGES, ROLE_LABEL } from '@/lib/roles';
import { signOut } from './actions';
import { allowed, pageOverride } from '@/lib/access';

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  if (!me) redirect('/login');
  // Kuras rodomas tik tiems, kam priskirtas automobilis (savininkui, ūkio admin ir buhalterijai – visada).
  const fleetAll = ['owner', 'facility_admin', 'accounting'].includes(me.role);
  const hasCar = fleetAll || !!(await (await createClient()).from('vehicle_users').select('vehicle_id', { count: 'exact', head: true }).eq('user_id', me.id)).count;
  // Skiltys: savininko nustatytos žmogui (user_pages), kitaip – pagal rolę.
  const ov = me.role === 'owner' ? null : await pageOverride(me.id);
  const pages = PAGES.filter((p) => allowed(me.role, ov, p.href) && (ov || p.href !== '/kuras' || hasCar));
  return (
    <div className="shell">
      <nav className="side">
        <div className="brand">SOLO Design portalas</div>
        {pages.map((p) => (
          <Link key={p.href} href={p.href}>{p.title}{!p.ready && <span className="muted"> · kuriama</span>}</Link>
        ))}
        <div className="me">
          {me.full_name ?? me.email}<br />{ROLE_LABEL[me.role]}
          <br /><Link href="/slaptazodis">Keisti slaptažodį</Link>
          <form action={signOut}><button className="ghost" style={{ marginTop: 8, padding: '3px 10px' }}>Atsijungti</button></form>
        </div>
      </nav>
      <main className="main">{children}</main>
    </div>
  );
}

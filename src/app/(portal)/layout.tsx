import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/session';
import { PAGES, ROLE_LABEL } from '@/lib/roles';
import { signOut } from './actions';

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  if (!me) redirect('/login');
  const pages = PAGES.filter((p) => p.roles.includes(me.role));
  return (
    <div className="shell">
      <nav className="side">
        <div className="brand">VLS valdymo portalas</div>
        {pages.map((p) => (
          <Link key={p.href} href={p.href}>{p.title}{!p.ready && <span className="muted"> · kuriama</span>}</Link>
        ))}
        <div className="me">
          {me.full_name ?? me.email}<br />{ROLE_LABEL[me.role]}
          <form action={signOut}><button className="ghost" style={{ marginTop: 8, padding: '3px 10px' }}>Atsijungti</button></form>
        </div>
      </nav>
      <main className="main">{children}</main>
    </div>
  );
}

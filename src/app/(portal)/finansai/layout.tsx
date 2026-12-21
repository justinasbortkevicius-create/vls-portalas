import Link from 'next/link';
import { getMe } from '@/lib/session';
import { BUDGET_ROLES } from './tabs';

export default async function FinansaiLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  const tabs = [
    ...(me?.role !== 'shareholder' ? [{ href: '/finansai', title: 'Sąskaitos apmokėjimui' }] : []),
    ...(me && BUDGET_ROLES.includes(me.role) ? [{ href: '/finansai/biudzetas', title: 'Biudžetas' }] : []),
  ];
  return (
    <>
      <h1>Finansai</h1>
      {tabs.length > 1 && <nav className="subnav">{tabs.map((x) => <Link key={x.href} href={x.href}>{x.title}</Link>)}</nav>}
      {children}
    </>
  );
}

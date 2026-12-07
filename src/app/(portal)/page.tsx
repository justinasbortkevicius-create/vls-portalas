import Link from 'next/link';
import { requirePage } from '@/lib/session';
import { PAGES } from '@/lib/roles';

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requirePage('/');
  const sp = await searchParams;
  const pages = PAGES.filter((p) => p.href !== '/' && p.roles.includes(me.role));
  return (
    <>
      <h1>Apžvalga</h1>
      {sp['be-teisiu'] && <div className="notice">Šis polapis jūsų rolei neprieinamas.</div>}
      <div className="grid">
        {pages.map((p) => (
          <Link key={p.href} href={p.href} className="card" style={{ textDecoration: 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className={p.ready ? 'badge live' : 'badge'}>{p.ready ? 'Veikia' : 'Kuriama'}</span>
            <b>{p.title}</b>
            <span className="muted">{p.description}</span>
          </Link>
        ))}
      </div>
    </>
  );
}

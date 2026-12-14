import Link from 'next/link';

const SUB = [
  { href: '/administravimas', title: 'Mano darbai' },
  { href: '/administravimas/prasymai', title: 'Prašymai' },
  { href: '/administravimas/inventorius', title: 'Inventorius' },
  { href: '/administravimas/tiekejai', title: 'Tiekėjai ir kontaktai' },
  { href: '/ukis', title: 'Sutartys ir užsakymai' },
  { href: '/saskaitos', title: 'Sąskaitos' },
  { href: '/administravimas/pastas', title: 'Paštas ir siuntos' },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <nav className="subnav">{SUB.map((x) => <Link key={x.href} href={x.href}>{x.title}</Link>)}</nav>
      {children}
    </>
  );
}

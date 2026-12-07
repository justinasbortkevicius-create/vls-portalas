import { requirePage } from '@/lib/session';

export default async function Page() {
  await requirePage('/pardavimai');
  return (
    <>
      <h1>Pardavimai</h1>
      <div className="notice">Kuriama. Siūlomas turinys: Leads ir Deals lentos, piltuvas, pasiūlymų būsena.</div>
    </>
  );
}

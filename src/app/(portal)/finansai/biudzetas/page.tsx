import { redirect } from 'next/navigation';
import { requirePage } from '@/lib/session';
import { BUDGET_ROLES } from '../tabs';

export default async function Page() {
  const me = await requirePage('/finansai');
  if (!BUDGET_ROLES.includes(me.role)) redirect('/finansai');
  return (
    <>
      <h2 style={{ marginTop: 0 }}>Biudžetas</h2>
      <div className="notice">Kuriama. Siūlomas turinys: biudžetas prieš faktą. Reikia nurodyti duomenų šaltinį (apskaitos sistema ar biudžeto failas).</div>
    </>
  );
}

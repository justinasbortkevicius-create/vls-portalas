import { requirePage } from '@/lib/session';

export default async function Page() {
  await requirePage('/finansai');
  return (
    <>
      <h1>Finansai ir biudžetas</h1>
      <div className="notice">Kuriama. Siūlomas turinys: Biudžetas prieš faktą. Reikia nurodyti duomenų šaltinį (apskaitos sistema ar biudžeto failas).</div>
    </>
  );
}

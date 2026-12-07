import { requirePage } from '@/lib/session';

export default async function Page() {
  await requirePage('/uzduotys');
  return (
    <>
      <h1>Užduotys ir terminai</h1>
      <div className="notice">Kuriama. Siūlomas turinys: Vėluojančios ir šią savaitę baigtinos užduotys visose Monday lentose, pagal atsakingą.</div>
    </>
  );
}

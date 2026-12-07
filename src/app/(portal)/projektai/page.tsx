import { requirePage } from '@/lib/session';

export default async function Page() {
  await requirePage('/projektai');
  return (
    <>
      <h1>Projektai</h1>
      <div className="notice">Kuriama. Siūlomas turinys: Aktyvūs projektai iš Prefab Projects ir All Projects Registry, būsena, terminai, faktinės valandos ir vertė pagal projektą.</div>
    </>
  );
}

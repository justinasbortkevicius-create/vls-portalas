import { requirePage } from '@/lib/session';
import { ClaimsView } from '../ClaimsView';

/** Atskiras polapis: nukrypimai nuo SAGAX informacijos, kainos įtaka ir ką teikti kaip Nachtrag (change order). */
export default async function GcapNachtrag({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requirePage('/gcap');
  const sp = await searchParams;
  return (
    <>
      <div>
        <h1>G-CAP Inland</h1>
        <p className="muted">Nukrypimai nuo SAGAX informacijos, kainos įtaka ir ką teikti kaip Nachtrag.</p>
      </div>
      <div className="row gc-filter gc-tabs">
        <a href="/gcap">SAGAX būklė</a>
        <a href="/gcap?view=planas">Darbų planas ir grafikas</a>
        <a className="on" href="/gcap/nachtrag">Nukrypimai ir Nachtrag</a>
      </div>
      <ClaimsView isOwner={me.role === 'owner'} sp={sp} />
    </>
  );
}

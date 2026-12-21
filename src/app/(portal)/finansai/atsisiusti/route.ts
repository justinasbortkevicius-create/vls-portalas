import { zipSync } from 'fflate';
import { getMe, logAction } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { allowed, pageOverride } from '@/lib/access';
import { periodRange } from '../period';

/** Rodomų sąskaitų failai vienu ZIP (tie patys filtrai: mėnuo, kategorija, būsena). Matomumą riboja RLS. */
export async function GET(req: Request) {
  const me = await getMe();
  if (!me) return new Response('Neprisijungta', { status: 401 });
  const ov = me.role === 'owner' ? null : await pageOverride(me.id);
  if (!allowed(me.role, ov, '/finansai')) return new Response('Neleidžiama', { status: 403 });

  const sp = new URL(req.url).searchParams;
  const kat = sp.get('kat'), bus = sp.get('bus');
  const range = periodRange({ lp: sp.get('lp'), sav: sp.get('sav'), men: sp.get('men'), met: sp.get('met') });
  const supabase = await createClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- filtrų grandinė per gili TS tipams
  let q: any = supabase.from('invoices').select('supplier,number,created_at,file_path,category').not('file_path', 'is', null).order('created_at').limit(200);
  if (range) q = q.gte('created_at', range.from).lt('created_at', range.to);
  if (kat) q = q.eq('category', kat);
  if (bus === 'neapmoketa') q = q.is('paid_at', null).neq('status', 'Atmesta');
  else if (bus === 'Apmokėta') q = q.not('paid_at', 'is', null);
  else if (bus === 'isankstines') q = q.eq('is_prepayment', true);
  else if (bus) q = q.eq('status', bus);
  const { data: rows } = (await q) as { data: { supplier: string; number: string | null; created_at: string; file_path: string | null; category: string | null }[] | null };

  const files: Record<string, [Uint8Array, { level: 0 }]> = {};
  const safe = (x: string) => x.replace(/[\\/:*?"<>|]+/g, '_').trim().slice(0, 60);
  for (const r of rows ?? []) {
    const { data } = await supabase.storage.from('files').download(r.file_path!);
    if (!data) continue;
    const ext = r.file_path!.split('.').pop() ?? 'pdf';
    let n = `${r.created_at.slice(0, 10)} ${safe(r.supplier)}${r.number ? ` ${safe(r.number)}` : ''}.${ext}`;
    if (r.category) n = `${safe(r.category)}/${n}`;
    while (files[n]) n = n.replace(/(\.\w+)$/, '_1$1');
    files[n] = [new Uint8Array(await data.arrayBuffer()), { level: 0 }]; // PDF jau suspausti – tik sudedame
  }
  await logAction('download', 'invoice_zip', range?.label ?? 'visos', { count: Object.keys(files).length, kat, bus });
  if (!Object.keys(files).length) return new Response('Pagal pasirinktus filtrus failų nėra.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  const zip = zipSync(files);
  return new Response(zip as BodyInit, {
    headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="saskaitos-${range ? range.from : 'visos'}.zip"` },
  });
}

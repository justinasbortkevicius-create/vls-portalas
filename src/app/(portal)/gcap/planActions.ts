'use server';
import { redirect } from 'next/navigation';
import { getMe, logAction } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';

/** Savininkas įkelia / pakeičia darbų plano HTML (failu arba įklijuotu tekstu). */
export async function uploadPlan(f: FormData) {
  const me = await getMe();
  if (!me) redirect('/login');
  if (me.role !== 'owner') redirect('/gcap?view=planas&klaida=teises');
  const file = f.get('file');
  let html = String(f.get('html') ?? '').trim();
  if (file && typeof file === 'object' && 'text' in file && file.size > 0) html = (await file.text()).trim();
  if (!html.toLowerCase().includes('<html')) redirect('/gcap?view=planas&klaida=' + encodeURIComponent('Reikia HTML failo'));
  const row = {
    id: String(f.get('id') || 'ALT-NIEN'),
    title: String(f.get('title') || 'G-CAP projektavimo planas'),
    source: String(f.get('source') || '') || null,
    revision: String(f.get('revision') || '') || null,
    html,
    updated_at: new Date().toISOString(),
    updated_by: me.id,
  };
  const sb = await createClient();
  const { error } = await sb.from('gcap_plan').upsert(row);
  if (error) redirect('/gcap?view=planas&klaida=' + encodeURIComponent(error.message));
  await logAction('update', 'gcap_plan', undefined, { id: row.id, revision: row.revision });
  redirect('/gcap?view=planas&ikelta=1');
}

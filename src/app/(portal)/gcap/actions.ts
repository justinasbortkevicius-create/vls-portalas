'use server';
import { redirect } from 'next/navigation';
import { getMe, logAction } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';

type Upload = { project: string; folder: string; uploaded_at: string; uploader?: string; files?: number; examples?: string; summary?: string; audience?: string; category?: string; assignee?: string; due?: string; status?: string };
type FileRow = { project: string; path: string; name: string; modified?: string; uploader?: string; version?: string };
type Payload = { state?: Record<string, unknown>; uploads?: Upload[]; files?: FileRow[]; check?: { new_items?: number; summary?: string; ok?: boolean } };

/**
 * Savininko įkėlimas: SAGAX tikrinimo rezultatas (JSON).
 * { state?: {...visa skilties būklė}, uploads?: [{project, folder, uploaded_at, ...}], files?: [{project, path, name, modified, uploader}], check?: {new_items, summary, ok} }
 * files – SAGAX failų rodyklė pokalbio asistentui (upsert pagal project+path+name).
 */
export async function ingest(f: FormData) {
  const me = await getMe();
  if (!me) redirect('/login');
  if (me.role !== 'owner') redirect('/gcap?klaida=teises');
  let p: Payload;
  try {
    p = JSON.parse(String(f.get('json') ?? ''));
  } catch {
    redirect('/gcap?klaida=json');
  }
  const sb = await createClient();
  if (p.state) {
    const { error } = await sb.from('gcap_state').upsert({ id: 1, data: p.state, updated_at: new Date().toISOString(), updated_by: me.id });
    if (error) redirect(`/gcap?klaida=${encodeURIComponent(error.message)}`);
  }
  if (p.uploads?.length) {
    const rows = p.uploads.map((u) => ({ ...u, files: u.files ?? 1 }));
    const { error } = await sb.from('gcap_uploads').upsert(rows, { onConflict: 'project,folder,uploaded_at' });
    if (error) redirect(`/gcap?klaida=${encodeURIComponent(error.message)}`);
  }
  if (p.files?.length) {
    const rows = p.files.filter((x) => x.project && x.path && x.name).map((x) => ({ ...x, seen_at: new Date().toISOString() }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await sb.from('gcap_files').upsert(rows.slice(i, i + 500), { onConflict: 'project,path,name' });
      if (error) redirect(`/gcap?klaida=${encodeURIComponent(error.message)}`);
    }
  }
  if (p.check) {
    const { error } = await sb.from('gcap_checks').insert({ new_items: p.check.new_items ?? 0, summary: p.check.summary ?? null, ok: p.check.ok ?? true });
    if (error) redirect(`/gcap?klaida=${encodeURIComponent(error.message)}`);
  }
  await logAction('update', 'gcap', undefined, { uploads: p.uploads?.length ?? 0, files: p.files?.length ?? 0, state: !!p.state });
  redirect('/gcap?ikelta=1');
}

'use server';
import { redirect } from 'next/navigation';
import { getMe, logAction } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';

const STATUS = ['laukia', 'perziureta', 'veiksmas', 'info'];

/** Atsakingas pažymi įkėlimą: priskirtas žmogus, terminas, būsena (CHECK) ir išvada. */
export async function reviewUpload(f: FormData) {
  const me = await getMe();
  if (!me) redirect('/login');
  const id = Number(f.get('id'));
  const back = String(f.get('back') || '/gcap#ikelimai');
  const assignee = String(f.get('assignee') || '') || null;
  const status = STATUS.includes(String(f.get('status'))) ? String(f.get('status')) : 'laukia';
  const due = String(f.get('due') || '') || null;
  const note = String(f.get('review_note') || '').trim() || null;
  const done = status !== 'laukia';
  const sb = await createClient();
  const { error } = await sb.from('gcap_uploads').update({
    assignee, status, due, review_note: note,
    reviewed_at: done ? new Date().toISOString() : null,
    reviewer: done ? (me.full_name || me.email) : null,
  }).eq('id', id);
  if (error) redirect(`/gcap?klaida=${encodeURIComponent(error.message)}#ikelimai`);
  await logAction('update', 'gcap_review', String(id), { assignee, status });
  redirect(back);
}

'use server';
import { redirect } from 'next/navigation';
import { getMe, logAction } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { salesAccess, setTaskDone } from '@/lib/sales';

const back = (f: FormData) => String(f.get('back') || '/pardavimai');

/** Užduoties varnelė: įrašoma tiesiai į Monday (Status = Done / Working on it). */
export async function toggleTask(f: FormData) {
  const me = await getMe();
  if (!me) redirect('/login');
  const acc = await salesAccess(me);
  if (!acc.edit) redirect('/pardavimai?klaida=teises');
  const id = String(f.get('id'));
  const done = f.get('done') === '1';
  await setTaskDone(id, done);
  await logAction('update', 'monday_deal_task', id, { done });
  redirect(back(f));
}

/** Savininkas suteikia / atima Pardavimų prieigą (vadybininkams, kurie portale yra „Darbuotojas“). */
export async function setSalesMember(f: FormData) {
  const me = await getMe();
  if (!me || me.role !== 'owner') redirect('/pardavimai?klaida=teises');
  const userId = String(f.get('user'));
  const sb = await createClient();
  if (f.get('remove') === '1') await sb.from('sales_members').delete().eq('user_id', userId);
  else await sb.from('sales_members').insert({ user_id: userId });
  await logAction('update', 'sales_members', userId, { remove: f.get('remove') === '1' });
  redirect('/pardavimai?prieiga=1');
}

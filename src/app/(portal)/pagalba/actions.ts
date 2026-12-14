'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getMe, logAction } from '@/lib/session';
import { sendMail } from '@/lib/notify';

const s = (f: FormData, k: string) => (String(f.get(k) ?? '').trim() || null);

export async function addRequest(f: FormData) {
  const me = await getMe();
  if (!me) return;
  const supabase = await createClient();
  const row = {
    category: s(f, 'category') ?? 'Kita', title: s(f, 'title'), description: s(f, 'description'), location: s(f, 'location'),
    urgent: f.get('urgent') === 'on', item_id: s(f, 'item_id'), created_by: me.id, created_by_name: me.full_name ?? me.email,
  };
  const { data, error } = await supabase.from('service_requests').insert(row).select('id').single();
  if (!error && data) {
    await logAction('create', 'service_requests', data.id);
    await sendMail(process.env.FACILITY_EMAIL, `${row.urgent ? 'SKUBU: ' : ''}Naujas prašymas: ${row.title}`,
      `${row.created_by_name}: ${row.title}\nKategorija: ${row.category}${row.location ? `\nVieta: ${row.location}` : ''}${row.description ? `\n\n${row.description}` : ''}\n\nPortale: Administravimas → Prašymai.`);
  }
  revalidatePath('/pagalba');
  revalidatePath('/administravimas/prasymai');
}

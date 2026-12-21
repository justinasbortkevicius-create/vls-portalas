'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getMe, logAction } from '@/lib/session';
import { sendMail } from '@/lib/notify';
import { readContract, type ContractData } from '@/lib/contractAI';
import { SERVICES } from '@/lib/services';

const s = (f: FormData, k: string) => (String(f.get(k) ?? '').trim() || null);
const n = (f: FormData, k: string) => { const v = s(f, k); return v == null ? null : Number(v.replace(',', '.')); };
const R = '/administravimas';

async function guard() {
  const me = await getMe();
  if (!me || !['owner', 'facility_admin'].includes(me.role)) throw new Error('Neturite teisės');
  return me;
}

/* Darbai */
export async function markDone(f: FormData) {
  await guard();
  const supabase = await createClient();
  const task_id = s(f, 'task_id')!, period = s(f, 'period')!;
  if (f.get('undo') === '1') await supabase.from('admin_task_done').delete().eq('task_id', task_id).eq('period', period);
  else await supabase.from('admin_task_done').upsert({ task_id, period, comment: s(f, 'comment') }, { onConflict: 'task_id,period' });
  await logAction(f.get('undo') === '1' ? 'undo' : 'done', 'admin_tasks', task_id, { period });
  revalidatePath(R);
}

export async function saveTask(f: FormData) {
  await guard();
  const supabase = await createClient();
  const id = s(f, 'id');
  const row = { title: s(f, 'title'), area: s(f, 'area') ?? 'Kita', frequency: s(f, 'frequency') ?? 'Pagal poreikį', due_day: n(f, 'due_day'), minutes: n(f, 'minutes'), instructions: s(f, 'instructions'), owner_note: s(f, 'owner_note'), active: f.get('active') !== 'off' };
  if (id) await supabase.from('admin_tasks').update(row).eq('id', id);
  else await supabase.from('admin_tasks').insert(row);
  await logAction(id ? 'update' : 'create', 'admin_tasks', id ?? undefined);
  revalidatePath(R);
}

/* Prašymai */
export async function routeRequest(f: FormData) {
  await guard();
  const supabase = await createClient();
  const id = s(f, 'id')!, status = s(f, 'status')!;
  const closed = status === 'Atlikta' || status === 'Atmesta';
  const { data: r } = await supabase.from('service_requests')
    .update({ status, routed_to: s(f, 'routed_to'), admin_note: s(f, 'admin_note'), closed_at: closed ? new Date().toISOString() : null })
    .eq('id', id).select('title,status,created_by,admin_note').single();
  await logAction('update', 'service_requests', id, { status });
  if (r && closed) {
    const { data: who } = await supabase.from('profiles').select('email').eq('id', r.created_by).single();
    await sendMail(who?.email, `Jūsų prašymas: ${r.status}`, `${r.title}\nBūsena: ${r.status}${r.admin_note ? `\nKomentaras: ${r.admin_note}` : ''}`);
  }
  revalidatePath(R + '/prasymai');
  revalidatePath('/pagalba');
}

/* Inventorius */
export async function saveItem(f: FormData) {
  await guard();
  const supabase = await createClient();
  const id = s(f, 'id');
  const row = {
    type: s(f, 'type') ?? 'Kita', name: s(f, 'name'), serial_no: s(f, 'serial_no'), inventory_no: s(f, 'inventory_no'), purchase_date: s(f, 'purchase_date'),
    price_eur: n(f, 'price_eur'), warranty_to: s(f, 'warranty_to'), supplier: s(f, 'supplier'), location: s(f, 'location'), notes: s(f, 'notes'),
  };
  if (id) await supabase.from('inventory_items').update(row).eq('id', id);
  else await supabase.from('inventory_items').insert({ ...row, status: 'Sandėlyje' });
  await logAction(id ? 'update' : 'create', 'inventory_items', id ?? undefined);
  revalidatePath(R + '/inventorius');
}

/** Priskirti žmogui, grąžinti, į remontą, nurašyti – su istorija. */
export async function moveItem(f: FormData) {
  await guard();
  const supabase = await createClient();
  const id = s(f, 'id')!, action = s(f, 'action')!;
  const user = s(f, 'assigned_user'), name = s(f, 'assigned_name');
  let person = name;
  if (user) person = (await supabase.from('profiles').select('full_name,email').eq('id', user).single()).data?.full_name ?? person;
  const today = new Date().toISOString().slice(0, 10);
  const patch =
    action === 'Priskirta' ? { status: 'Naudojamas', assigned_user: user, assigned_name: user ? null : name, assigned_at: today }
    : action === 'Grąžinta' ? { status: 'Sandėlyje', assigned_user: null, assigned_name: null, assigned_at: null }
    : action === 'Remontas' ? { status: 'Remonte' }
    : action === 'Nurašyta' ? { status: 'Nurašytas', assigned_user: null, assigned_name: null, assigned_at: null }
    : {};
  if (action === 'Priskirta' && !user && !name) return;
  await supabase.from('inventory_items').update(patch).eq('id', id);
  await supabase.from('inventory_history').insert({ item_id: id, action, person, note: s(f, 'note') });
  await logAction('update', 'inventory_items', id, { action, person });
  revalidatePath(R + '/inventorius');
}

/* Paslaugos ir sutartys: tiekėjas + jo sutartis viena forma */
export async function saveService(f: FormData) {
  await guard();
  const supabase = await createClient();
  const id = s(f, 'id');
  let contract_id = s(f, 'contract_id');
  let file_path: string | null = null;
  const file = f.get('file');
  const hasFile = file instanceof File && file.size > 0;
  // Įkėlus sutartį – nuskaitomi duomenys; jais užpildomi tik tušti laukai.
  const d: ContractData = hasFile ? await readContract(file, SERVICES) : { note: '' };
  if (hasFile) {
    file_path = `sutartys/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`;
    if ((await supabase.storage.from('files').upload(file_path, file)).error) file_path = null;
  }
  const fill = (k: keyof ContractData) => s(f, k) ?? (d[k] as string | undefined) ?? null;
  const name = s(f, 'name') ?? d.supplier ?? (hasFile ? `Neatpažinta (${file.name})` : null);
  if (!name) return;
  for (const k of ['category', 'service', 'contact_person', 'phone', 'email', 'valid_to'] as const) if (f.has(k) && !s(f, k) && d[k]) f.set(k, String(d[k]));
  // Laukai atnaujinami tik jei jie yra formoje (paprasta forma neturi kainos ir pradžios datos).
  const has = (k: string) => f.has(k);
  const c = {
    title: `${name} – ${s(f, 'category') ?? s(f, 'service') ?? 'sutartis'}`, counterparty: name,
    ...(has('valid_from') ? { valid_from: s(f, 'valid_from') } : {}), ...(has('valid_to') ? { valid_to: s(f, 'valid_to') } : {}),
    ...(has('monthly_eur') ? { monthly_eur: n(f, 'monthly_eur') } : {}), ...(file_path ? { file_path } : {}),
  };
  const hasContract = s(f, 'valid_from') || s(f, 'valid_to') || s(f, 'monthly_eur') || file_path;
  if (contract_id) await supabase.from('facility_contracts').update(c).eq('id', contract_id);
  else if (hasContract) contract_id = (await supabase.from('facility_contracts').insert({ ...c, category: 'Kita' }).select('id').single()).data?.id ?? null;
  const row = {
    name, service: fill('service'), contact_person: fill('contact_person'), phone: fill('phone'), email: fill('email'), contract_id,
    ...(has('category') ? { category: s(f, 'category') } : {}), ...(has('notes') ? { notes: s(f, 'notes') } : {}), active: f.get('active') !== 'off',
  };
  if (id) await supabase.from('suppliers').update(row).eq('id', id);
  else await supabase.from('suppliers').insert(row);
  await logAction(id ? 'update' : 'create', 'suppliers', id ?? undefined);
  revalidatePath(R + '/tiekejai');
  revalidatePath('/ukis');
  const { redirect } = await import('next/navigation');
  redirect('/ukis');
}

export async function openContractFile(f: FormData) {
  await guard();
  const supabase = await createClient();
  const path = s(f, 'path')!;
  const { data } = await supabase.storage.from('files').createSignedUrl(path, 120);
  await logAction('view', 'contract_file', path);
  if (data?.signedUrl) { const { redirect } = await import('next/navigation'); redirect(data.signedUrl); }
}

/* Paštas */
export async function addMail(f: FormData) {
  await guard();
  const supabase = await createClient();
  let file_path: string | null = null;
  const file = f.get('file');
  if (file instanceof File && file.size > 0) {
    file_path = `pastas/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`;
    if ((await supabase.storage.from('files').upload(file_path, file)).error) file_path = null;
  }
  const { data } = await supabase.from('mail_log').insert({
    date: s(f, 'date') ?? undefined, direction: s(f, 'direction'), kind: s(f, 'kind') ?? 'Laiškas', counterparty: s(f, 'counterparty'),
    subject: s(f, 'subject'), tracking: s(f, 'tracking'), handed_to: s(f, 'handed_to'), file_path,
  }).select('id').single();
  if (data) await logAction('create', 'mail_log', data.id);
  revalidatePath(R + '/pastas');
}

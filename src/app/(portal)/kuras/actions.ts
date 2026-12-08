'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getMe, logAction } from '@/lib/session';
import { readReceipt } from '@/lib/receiptAI';
import { routeLibrary } from '@/lib/fleet';

const s = (f: FormData, k: string) => (String(f.get(k) ?? '').trim() || null);
const n = (f: FormData, k: string) => { const v = s(f, k); if (v == null) return null; const x = Number(v.replace(',', '.').replace(/\s/g, '')); return Number.isFinite(x) ? x : null; };
const back = (f: FormData, extra = '') => redirect(`/kuras?v=${s(f, 'v') ?? ''}&m=${s(f, 'm') ?? ''}${extra}`);

export async function uploadReceipts(f: FormData) {
  const me = await getMe(); if (!me) return;
  const supabase = await createClient();
  const vid = s(f, 'v')!;
  const names = f.getAll('fname').map(String), datas = f.getAll('fdata').map(String);
  let ok = 0;
  for (let i = 0; i < datas.length; i++) {
    const m = datas[i].match(/^data:([^;]+);base64,(.*)$/);
    if (!m) continue;
    const bytes = Uint8Array.from(Buffer.from(m[2], 'base64'));
    const isImg = m[1].startsWith('image/');
    const path = `kvitai/${vid}/${Date.now()}-${i}-${names[i].replace(/[^\w.\-]+/g, '_').replace(/\.(heic|png|jpe?g|webp)$/i, '')}${isImg ? '.jpg' : ''}`;
    const up = await supabase.storage.from('files').upload(path, bytes, { contentType: m[1] });
    const d = await readReceipt(datas[i], names[i], bytes);
    const { data } = await supabase.from('fuel_receipts').insert({
      vehicle_id: vid, date: d.date ?? null, doc_no: d.doc_no ?? null, fuel_type: d.fuel_type ?? null, liters: d.liters ?? null,
      amount_eur: d.amount_eur ?? null, station: d.station ?? null, file_path: up.error ? null : path, ai_note: d.note,
    }).select('id').single();
    if (data) { ok++; await logAction('create', 'fuel_receipts', data.id); }
  }
  revalidatePath('/kuras');
  back(f, `&ikelta=${ok}`);
}

export async function saveReceipt(f: FormData) {
  const supabase = await createClient();
  const id = s(f, 'id')!;
  if (s(f, 'del')) { await supabase.from('fuel_receipts').delete().eq('id', id); await logAction('delete', 'fuel_receipts', id); }
  else {
    await supabase.from('fuel_receipts').update({ date: s(f, 'date'), doc_no: s(f, 'doc_no'), fuel_type: s(f, 'fuel_type'), liters: n(f, 'liters'), amount_eur: n(f, 'amount_eur'), checked: true }).eq('id', id);
    await logAction('update', 'fuel_receipts', id);
  }
  revalidatePath('/kuras'); back(f);
}

export async function addTrip(f: FormData) {
  const supabase = await createClient();
  const vid = s(f, 'v')!, route = s(f, 'route');
  let km = n(f, 'km');
  if (km == null && route) km = (await routeLibrary(vid)).find((r) => r.route.toLowerCase() === route.toLowerCase())?.km ?? (await routeLibrary()).find((r) => r.route.toLowerCase() === route.toLowerCase())?.km ?? null;
  if (!route || !s(f, 'date') || km == null) return back(f, '&klaida=Nurodykite datą, maršrutą ir km (naujam maršrutui km reikia įvesti vieną kartą)');
  const { data } = await supabase.from('trips').insert({ vehicle_id: vid, date: s(f, 'date'), route, purpose: s(f, 'purpose'), km }).select('id').single();
  if (data) await logAction('create', 'trips', data.id);
  revalidatePath('/kuras'); back(f);
}

export async function deleteTrip(f: FormData) {
  const supabase = await createClient();
  await supabase.from('trips').delete().eq('id', s(f, 'id')!);
  await logAction('delete', 'trips', s(f, 'id')!);
  revalidatePath('/kuras'); back(f);
}

export async function saveSheet(f: FormData) {
  const supabase = await createClient();
  await supabase.from('trip_sheets').upsert({ vehicle_id: s(f, 'v')!, period: s(f, 'm')!, fuel_start_l: n(f, 'fuel_start_l'), fuel_end_l: n(f, 'fuel_end_l'), odo_start: n(f, 'odo_start'), updated_at: new Date().toISOString() });
  await logAction('update', 'trip_sheets', `${s(f, 'v')}/${s(f, 'm')}`);
  revalidatePath('/kuras'); back(f);
}

export async function saveVehicle(f: FormData) {
  const supabase = await createClient();
  const id = s(f, 'id');
  const row = { plate: s(f, 'plate'), make: s(f, 'make'), fuel_type: s(f, 'fuel_type'), tank_l: n(f, 'tank_l'), norm_l100: n(f, 'norm_l100'), odo_start: n(f, 'odo_start'), driver_name: s(f, 'driver_name'), active: f.get('active') === 'on' };
  const { data } = id ? await supabase.from('vehicles').update(row).eq('id', id).select('id').single() : await supabase.from('vehicles').insert(row).select('id').single();
  if (data) {
    const users = f.getAll('users').map(String);
    await supabase.from('vehicle_users').delete().eq('vehicle_id', data.id);
    if (users.length) await supabase.from('vehicle_users').insert(users.map((u) => ({ vehicle_id: data.id, user_id: u })));
    await logAction(id ? 'update' : 'create', 'vehicles', data.id, { users: users.length });
  }
  revalidatePath('/kuras'); back(f);
}

export async function openReceipt(f: FormData) {
  const supabase = await createClient();
  const { data } = await supabase.storage.from('files').createSignedUrl(s(f, 'path')!, 120);
  if (data?.signedUrl) redirect(data.signedUrl);
}

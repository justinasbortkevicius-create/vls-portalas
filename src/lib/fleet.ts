import 'server-only';
import { createClient } from './supabase/server';

export type Vehicle = { id: string; plate: string; make: string; fuel_type: string | null; tank_l: number | null; norm_l100: number | null; odo_start: number | null; driver_name: string | null; active: boolean };
export type Receipt = { id: string; date: string | null; doc_no: string | null; fuel_type: string | null; liters: number | null; amount_eur: number | null; station: string | null; file_path: string | null; checked: boolean; ai_note: string | null };
export type Trip = { id: string; date: string; route: string; purpose: string | null; km: number; odo_from: number | null; odo_to: number | null };

export const COMPANY = process.env.COMPANY_LINE ?? 'UAB „SOLO Design“, į. k. 305683072';
export const APPROVER = process.env.TRIP_APPROVER ?? 'Justinas Bortkevičius, direktorius';

export const monthRange = (m: string) => {
  const [y, mo] = m.split('-').map(Number);
  const next = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
  return { from: `${m}-01`, to: `${next}-01` };
};
export const prevMonth = (m: string) => { const [y, mo] = m.split('-').map(Number); return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`; };
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Vieno automobilio mėnesio duomenys: kvitai, kelionės su rida, kuro balansas. */
export async function loadMonth(vehicleId: string, month: string) {
  const supabase = await createClient();
  const { from, to } = monthRange(month);
  const [{ data: v }, { data: rc }, { data: allTrips }, { data: sheets }] = await Promise.all([
    supabase.from('vehicles').select('*').eq('id', vehicleId).single(),
    supabase.from('fuel_receipts').select('*').eq('vehicle_id', vehicleId).gte('date', from).lt('date', to).order('date'),
    supabase.from('trips').select('id,date,route,purpose,km,created_at').eq('vehicle_id', vehicleId).lt('date', to).order('date').order('created_at'),
    supabase.from('trip_sheets').select('*').eq('vehicle_id', vehicleId).in('period', [month, prevMonth(month)]),
  ]);
  const vehicle = v as Vehicle | null;
  const sheet = sheets?.find((s) => s.period === month) ?? null;
  const prev = sheets?.find((s) => s.period === prevMonth(month)) ?? null;
  const before = (allTrips ?? []).filter((t) => t.date < from).reduce((s, t) => s + Number(t.km), 0);
  const odoStart = sheet?.odo_start != null ? Number(sheet.odo_start) : vehicle?.odo_start != null ? r2(Number(vehicle.odo_start) + before) : null;
  let odo = odoStart;
  const trips: Trip[] = (allTrips ?? []).filter((t) => t.date >= from).map((t) => {
    const km = Number(t.km); const a = odo; odo = odo == null ? null : r2(odo + km);
    return { id: t.id, date: t.date, route: t.route, purpose: t.purpose, km, odo_from: a, odo_to: odo };
  });
  const receipts = (rc ?? []) as Receipt[];
  const km = r2(trips.reduce((s, t) => s + t.km, 0));
  const bought = r2(receipts.reduce((s, r) => s + Number(r.liters ?? 0), 0));
  const eur = r2(receipts.reduce((s, r) => s + Number(r.amount_eur ?? 0), 0));
  const fuelStart = sheet?.fuel_start_l != null ? Number(sheet.fuel_start_l) : prev?.fuel_end_l != null ? Number(prev.fuel_end_l) : 0;
  const fuelEnd = sheet?.fuel_end_l != null ? Number(sheet.fuel_end_l) : 0;
  const used = r2(fuelStart + bought - fuelEnd);
  const norm = vehicle?.norm_l100 ?? null;
  return {
    vehicle, receipts, trips, km, bought, eur, fuelStart, fuelEnd, used,
    actual: km ? r2((used / km) * 100) : null,
    // Kiek km atitinka sunaudotas kuras pagal patvirtintą normą – tik patikrai.
    kmByNorm: norm ? Math.round((used / Number(norm)) * 100) : null,
    odoStart, odoEnd: odo,
  };
}

/** Anksčiau važiuoti maršrutai su km – pasirinkimui. */
export async function routeLibrary(vehicleId?: string) {
  const supabase = await createClient();
  let q = supabase.from('trips').select('route,km,date').order('date', { ascending: false }).limit(500);
  if (vehicleId) q = q.eq('vehicle_id', vehicleId);
  const { data } = await q;
  const m = new Map<string, number>();
  (data ?? []).forEach((t) => { if (!m.has(t.route)) m.set(t.route, Number(t.km)); });
  return [...m.entries()].map(([route, km]) => ({ route, km }));
}

const MEN = ['sausis', 'vasaris', 'kovas', 'balandis', 'gegužė', 'birželis', 'liepa', 'rugpjūtis', 'rugsėjis', 'spalis', 'lapkritis', 'gruodis'];
/** Mėnesių sąrašas pasirinkimui: nuo šio mėnesio 24 mėn. atgal. */
export function monthOptions(now: string) {
  const out: { value: string; label: string }[] = [];
  let m = now;
  for (let i = 0; i < 24; i++) { const [y, mo] = m.split('-').map(Number); out.push({ value: m, label: `${y} ${MEN[mo - 1]}` }); m = prevMonth(m); }
  return out;
}

import 'server-only';
import { createClient } from './supabase/server';

export type Person = { id: string; full_name: string; grupe: string | null; pareigybe: string | null; eil: number | null; user_id: string | null; email: string | null };
export type Plan = { id: string; employee_id: string; part: number; date_from: string; date_to: string; substitute_id: string | null; status: string; comment: string | null };
export const PARTS: Record<number, string> = { 1: 'Pagrindinės (privaloma)', 2: 'Kitos', 3: 'Dar vienos' };

const day = 86_400_000;
export const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
export const ts = (d: string) => Date.parse(`${d}T00:00:00Z`);

export function workdays(from: string, to: string, hol: Set<string>) {
  let n = 0;
  for (let t = ts(from); t <= ts(to); t += day) { const wd = new Date(t).getUTCDay(); if (wd && wd !== 6 && !hol.has(iso(t))) n++; }
  return n;
}

export async function loadLeave(year: number) {
  const supabase = await createClient();
  const from = `${year - 1}-12-01`, to = `${year}-12-31`;
  const [{ data: ppl }, { data: plans }, { data: groups }, { data: hols }, { data: sets }] = await Promise.all([
    supabase.rpc('leave_people'),
    supabase.from('leave_plan').select('*').lte('date_from', to).gte('date_to', from).order('part'),
    supabase.from('leave_groups').select('*').order('eil'),
    supabase.from('holidays').select('*').gte('date', from).lte('date', to).order('date'),
    supabase.from('leave_settings').select('*'),
  ]);
  const people = (ppl ?? []) as Person[];
  const hol = new Set((hols ?? []).map((h) => h.date as string));
  const setting = (k: string) => sets?.find((s) => s.key === k)?.value ?? null;
  const minMain = Number(setting('min_main_days') ?? 10);
  const P = (plans ?? []) as Plan[];

  // Kiekvieno žmogaus būsena.
  const rows = people.map((p) => {
    const mine = P.filter((x) => x.employee_id === p.id && x.status !== 'Atmesta');
    const parts = [1, 2, 3].map((k) => { const x = mine.find((m) => m.part === k); return x ? { ...x, wd: workdays(x.date_from, x.date_to, hol) } : null; });
    const total = parts.reduce((s, x) => s + (x?.wd ?? 0), 0);
    const sub = mine.find((m) => m.substitute_id)?.substitute_id ?? null;
    const issues: string[] = [];
    if (mine.length && !parts.some((x) => x && x.wd >= minMain)) issues.push(`nėra atostogų dalies ≥${minMain} d.d.`);
    if (mine.length && !sub) issues.push('nenurodytas pavaduojantis');
    // Pavaduojantis tuo pačiu metu atostogauja.
    if (sub) for (const x of mine) for (const y of P.filter((q) => q.employee_id === sub && q.status !== 'Atmesta'))
      if (x.date_from <= y.date_to && y.date_from <= x.date_to) issues.push(`pavaduojantis atostogauja ${y.date_from > x.date_from ? y.date_from : x.date_from}–${y.date_to < x.date_to ? y.date_to : x.date_to}`);
    const approved = mine.length > 0 && mine.every((m) => m.status === 'Patvirtinta');
    const status = !mine.length ? '⏳ Neįrašyta' : issues.length ? `⚠ ${issues.join('; ')}` : approved ? '✔ Patvirtinta' : '✔ Gerai (laukia patvirtinimo)';
    return { p, parts, total, sub, issues, status, approved };
  });

  // Grupių minimumo patikra kiekvienai darbo dienai.
  const gaps: { grupe: string; date: string; working: number; min: number }[] = [];
  for (const g of groups ?? []) {
    const members = people.filter((p) => p.grupe === g.name);
    if (!g.min_working || !members.length) continue;
    for (let t = ts(from); t <= ts(to); t += day) {
      const d = iso(t), wd = new Date(t).getUTCDay();
      if (!wd || wd === 6 || hol.has(d)) continue;
      const off = members.filter((m) => P.some((x) => x.employee_id === m.id && x.status !== 'Atmesta' && x.date_from <= d && d <= x.date_to)).length;
      if (members.length - off < g.min_working) gaps.push({ grupe: g.name, date: d, working: members.length - off, min: g.min_working });
    }
  }
  return { people, rows, plans: P, groups: groups ?? [], hol, holidays: hols ?? [], minMain, deadline: setting('deadline'), from, to, gaps };
}

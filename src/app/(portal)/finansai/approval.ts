import 'server-only';
import type { createClient } from '@/lib/supabase/server';
import type { Me } from '@/lib/session';

type DB = Awaited<ReturnType<typeof createClient>>;
export type Approver = { id: string; full_name: string | null; email: string };

/** Aktyvūs sąskaitų tvirtintojai (pažymi savininkas). */
export async function approverList(db: DB): Promise<Approver[]> {
  const { data } = await db.from('profiles').select('id,full_name,email').eq('invoice_approver', true).eq('active', true);
  return (data ?? []) as Approver[];
}

export async function isApprover(db: DB, userId: string) {
  const { data } = await db.from('profiles').select('invoice_approver').eq('id', userId).single();
  return !!data?.invoice_approver;
}

export async function approvalRule(db: DB): Promise<'all' | 'any'> {
  const { data } = await db.from('finance_settings').select('approval_rule').eq('id', 1).maybeSingle();
  return data?.approval_rule === 'any' ? 'any' : 'all';
}

/** Ar sąskaita jau patvirtinta pagal taisyklę ir kieno patvirtinimo dar laukiama. */
export async function approvalState(db: DB, invoiceId: string) {
  const [approvers, rule, { data }] = await Promise.all([
    approverList(db), approvalRule(db),
    db.from('invoice_approvals').select('user_id').eq('invoice_id', invoiceId),
  ]);
  const got = new Set((data ?? []).map((x) => x.user_id as string));
  const waiting = approvers.filter((a) => !got.has(a.id));
  const done = rule === 'any' ? got.size > 0 : approvers.length > 0 && waiting.length === 0;
  return { done, waiting };
}

/** Kas gali taisyti sąskaitos duomenis ir kategoriją. */
export async function canEditInvoice(db: DB, me: Me, inv: { uploaded_by: string; status: string }) {
  if (me.role === 'owner' || me.role === 'facility_admin') return true;
  if (await isApprover(db, me.id)) return true;
  return inv.uploaded_by === me.id && inv.status === 'Pateikta';
}

'use server';
import { redirect } from 'next/navigation';
import { getMe, logAction } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';

const OK = ['claim', 'priced', 'absorb', 'reject', 'feps', 'check'];

/** Savininkas keičia sprendimą (claim / prisiimti / atmesti ...) vienam vertinimo punktui. */
export async function setClaimDecision(f: FormData) {
  const me = await getMe();
  if (!me) redirect('/login');
  if (me.role !== 'owner') redirect('/gcap?view=nachtrag&klaida=teises');
  const nr = Number(f.get('nr'));
  const decision = String(f.get('decision') ?? '');
  if (!Number.isFinite(nr) || !OK.includes(decision)) redirect('/gcap?view=nachtrag&klaida=duomenys');
  const sb = await createClient();
  const { data: st, error } = await sb.from('gcap_state').select('data').eq('id', 1).maybeSingle();
  if (error || !st) redirect('/gcap?view=nachtrag&klaida=busena');
  const data = st.data as { claims?: { nr: number; decision: string }[] };
  const claims = (data.claims ?? []).map((c) => (c.nr === nr ? { ...c, decision } : c));
  const { error: ue } = await sb.from('gcap_state').update({ data: { ...data, claims }, updated_at: new Date().toISOString(), updated_by: me.id }).eq('id', 1);
  if (ue) redirect(`/gcap?view=nachtrag&klaida=${encodeURIComponent(ue.message)}`);
  await logAction('update', 'gcap_claim', String(nr), { decision });
  redirect('/gcap?view=nachtrag&ikelta=1');
}

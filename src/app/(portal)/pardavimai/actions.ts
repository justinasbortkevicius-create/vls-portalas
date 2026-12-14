'use server';
import { redirect } from 'next/navigation';
import { getMe, logAction } from '@/lib/session';
import { addDealNote, createDealTask, updateDealTask, setTaskStatus, TASK_STATUS, salesAccess, setTaskDone, WEEKLY_PREFIX } from '@/lib/sales';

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

async function editor() {
  const me = await getMe();
  if (!me) redirect('/login');
  if (!(await salesAccess(me)).edit) redirect('/pardavimai?klaida=teises');
  return me;
}

/** Pastaba arba savaitės ataskaita apie objektą → Monday update. */
export async function addNote(f: FormData) {
  const me = await editor();
  const id = String(f.get('id'));
  const raw = String(f.get('text') ?? '').trim();
  if (raw) {
    const weekly = f.get('kind') === 'savaites';
    const text = weekly ? `${WEEKLY_PREFIX} (${String(f.get('sav') ?? '')}): ${raw}` : raw;
    await addDealNote(id, me.full_name ?? me.email, text);
    await logAction('create', 'monday_deal_update', id, { weekly });
  }
  redirect(back(f));
}

/** Nauja SMART užduotis objektui (pirmadienio planavimas) → Monday subitem. */
export async function addTask(f: FormData) {
  await editor();
  const id = String(f.get('id'));
  const name = String(f.get('name') ?? '').trim();
  if (name) {
    await createDealTask(id, {
      name, due: String(f.get('due') ?? ''), ownerId: String(f.get('owner') ?? ''),
      doneWhen: String(f.get('doneWhen') ?? '').trim(), risk: String(f.get('risk') ?? '').trim(),
    });
    await logAction('create', 'monday_deal_task', id, { name });
  }
  redirect(back(f));
}

/** Užduoties patikslinimas pagal SMART → Monday. */
export async function editTask(f: FormData) {
  await editor();
  const id = String(f.get('id'));
  const name = String(f.get('name') ?? '').trim();
  if (name) {
    await updateDealTask(id, {
      name, due: String(f.get('due') ?? ''), ownerId: String(f.get('owner') ?? ''),
      doneWhen: String(f.get('doneWhen') ?? '').trim(), risk: String(f.get('risk') ?? '').trim(),
    });
    await logAction('update', 'monday_deal_task', id, { edit: true });
  }
  redirect(back(f));
}

/** Užduoties komentaras ir (ar) būsenos keitimas → Monday (update prie užduoties + Status). */
export async function commentTask(f: FormData) {
  const me = await editor();
  const id = String(f.get('id'));
  const text = String(f.get('text') ?? '').trim();
  const status = String(f.get('status') ?? 'keep');
  const changed = status !== 'keep' && status in TASK_STATUS;
  if (changed) await setTaskStatus(id, status);
  if (text || changed) {
    const prefix = changed ? `[${TASK_STATUS[status]}] ` : '';
    await addDealNote(id, me.full_name ?? me.email, prefix + (text || 'Būsena pakeista'));
  }
  await logAction('update', 'monday_deal_task', id, { status: changed ? status : undefined, comment: !!text });
  redirect(back(f));
}

/** Viena forma užduočiai: būsena, terminas, komentaras ir (nebūtina) tekstas / rezultatas / atsakingas → Monday. */
export async function updateTaskAll(f: FormData) {
  const me = await editor();
  const id = String(f.get('id'));
  const g = (k: string) => String(f.get(k) ?? '').trim();
  const fields = { name: g('name') || g('o_name'), doneWhen: f.has('doneWhen') ? g('doneWhen') : g('o_doneWhen'), due: g('due'), ownerId: f.has('owner') ? g('owner') : g('o_owner'), risk: f.has('risk') ? g('risk') : g('o_risk') };
  const changedFields = fields.name !== g('o_name') || fields.doneWhen !== g('o_doneWhen') || fields.due !== g('o_due') || fields.ownerId !== g('o_owner') || fields.risk !== g('o_risk');
  if (changedFields) await updateDealTask(id, fields);
  const status = g('status'), statusChanged = status !== g('o_status') && status in TASK_STATUS;
  if (statusChanged) await setTaskStatus(id, status);
  const comment = g('comment');
  if (comment || statusChanged) await addDealNote(id, me.full_name ?? me.email, (statusChanged ? `[${TASK_STATUS[status]}] ` : '') + (comment || 'Būsena pakeista'));
  await logAction('update', 'monday_deal_task', id, { fields: changedFields, status: statusChanged ? status : undefined, comment: !!comment });
  redirect(back(f));
}

'use server';
import { redirect } from 'next/navigation';
import { getMe, logAction } from '@/lib/session';
import { applyOps, groupFor, parseHours, people, weekDays, type Op } from '@/lib/timesheet';

export async function saveWeek(f: FormData) {
  const me = await getMe();
  if (!me) redirect('/login');
  const personId = String(f.get('person'));
  const monday = String(f.get('sav'));
  const ppl = await people();
  const person = ppl.find((p) => p.id === personId);
  const mine = ppl.find((p) => p.email.toLowerCase() === me.email.toLowerCase());
  // Darbuotojas gali pildyti tik save; vadovas ir savininkas – bet kurį.
  if (!person || (!['owner', 'manager'].includes(me.role) && mine?.id !== personId)) redirect('/laikas?klaida=teises');

  const days = weekDays(monday);
  const rows = Number(f.get('rows')) || 0;
  const taskNames = JSON.parse(String(f.get('tasknames') || '{}')) as Record<string, string>;
  const ops: Op[] = [];
  for (let r = 0; r < rows; r++) {
    const taskId = String(f.get(`t${r}`) ?? '');
    const note = String(f.get(`n${r}`) ?? '').trim();
    const projektas = String(f.get(`p${r}`) ?? '');
    const oldTask = String(f.get(`ot${r}`) ?? ''), oldNote = String(f.get(`on${r}`) ?? ''), oldProj = String(f.get(`op${r}`) ?? '');
    days.forEach((date, d) => {
      const raw = String(f.get(`h${r}_${d}`) ?? '');
      const hours = parseHours(raw);
      const ids = String(f.get(`i${r}_${d}`) ?? '').split(',').filter(Boolean);
      const old = Number(f.get(`o${r}_${d}`) ?? 0);
      const changed = Math.abs(hours - old) > 0.001 || taskId !== oldTask || note !== oldNote || projektas !== oldProj;
      if (!ids.length) {
        if (hours > 0 && (taskId || note || projektas)) ops.push({ kind: 'create', personId, date, hours, taskId, name: note || taskNames[taskId] || 'Darbas', note, projektas });
        return;
      }
      if (!changed) return;
      if (hours > 0) {
        ops.push({ kind: 'update', id: ids[0], hours, taskId, note, projektas });
        ids.slice(1).forEach((id) => ops.push({ kind: 'archive', id }));
      } else ids.forEach((id) => ops.push({ kind: 'archive', id }));
    });
  }
  if (ops.length) {
    await applyOps(ops, await groupFor(person.name));
    await logAction('update', 'timesheets', personId, { sav: monday, veiksmai: ops.length });
  }
  redirect(`/laikas?sav=${monday}&zmogus=${personId}&ok=${ops.length}`);
}

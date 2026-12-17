'use server';
import { getMe, logAction } from '@/lib/session';
import { allowed, pageOverride } from '@/lib/access';
import { createClient } from '@/lib/supabase/server';

export type ChatMsg = { role: 'user' | 'assistant'; content: string };

const MODEL = process.env.GCAP_CHAT_MODEL || 'claude-sonnet-5-5';
const API = 'https://api.anthropic.com/v1/messages';

const SYSTEM = `Tu esi VMG Lignum Systems (VLS) G-CAP Inland projekto asistentas portale. Atsakai lietuviškai, trumpai ir dalykiškai.
Tavo šaltiniai – TIK portalo duomenys, kuriuos gauni žemiau ir per įrankius:
- „Būklė“ – objektų (Volkach VOLK, Altengrabow ALT, Nienburg NIEN, Basisplanung BASIS) fazės, Design Freeze matrica, kas įkelta, ko trūksta, poveikis darbų planui;
- „Įkėlimai“ – SAGAX įkėlimų žurnalas (aplankas, laikas, failų pavyzdžiai, santrauka, atsakingas, būsena);
- įrankis search_files – SAGAX failų rodyklė (pavadinimai ir aplankai) ir įkėlimų žurnalas.
Taisyklės:
- Klausiant „ar yra dokumentas X“ – VISADA pirmiausia naudok search_files (kelis kartus su skirtingais vokiškais / angliškais terminais, pvz. Fensterliste, Türliste, Fenster, Tür, Durchbruch, TGA, HLS, ELT, Brandschutz, BSK, Statik, TWP, Prüfbericht, DIN 4109, Schallschutz).
- Atsakyme nurodyk objektą, aplanką, pilną failo pavadinimą ir datą.
- Aiškiai atskirk FAKTAS (rasta duomenyse), PRIELAIDA, NEŽINOMA. Nieko neišgalvok: jei nerasta – sakyk „portalo duomenyse nerasta“ ir pridėk, kad portalas mato tik tai, kas surinkta per SAGAX tikrinimus (paskutinio tikrinimo laikas pateiktas žemiau). Tai nėra įrodymas, kad SAGAX'e dokumento nėra.
- Design Freeze kriterijai (Annex „Design Handover“ 2026-10-19, §2): 1) gaisrinė sauga – BSK, atsparumas ugniai kiekvienam sienos/perdangos/stogo tipui, prasiskverbimai ir sklendės; 2) garsas ir šiluma – DIN 4109 oro/smūgio garsas kiekvienam elemento tipui, išorės triukšmas, U reikšmės; 3) architektūra – galutiniai planai, pjūviai, fasadai, aukštų aukščiai, visos angos su matmenimis, langų ir durų žiniaraščiai; 4) konstrukcijos – Prüfingenieur patikrintas skaičiavimas, rangovo patvirtintas modelis, galutiniai sluoksniai, pagrindiniai mazgai; 5) MEP – IFC LOD 300, suderintas su ARC ir TWP, be kolizijų, su visomis angomis. Design Freeze (§3.5): rangovo patvirtinimas + užsakovo patvirtinimas + raštiškas Release.
- Neprisiimk įsipareigojimų dėl kainos, termino ar atsakomybės.`;

const TOOLS = [{
  name: 'search_files',
  description: 'Ieško SAGAX failų rodyklėje (failo pavadinimas ir aplanko kelias) ir įkėlimų žurnale. Visi žodžiai turi sutapti (be didžiųjų raidžių skirtumo). Grąžina iki 60 failų ir iki 20 įkėlimų.',
  input_schema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Vienas ar keli žodžiai, pvz. "Fensterliste" arba "TGA ifc" arba "Prüfbericht"' },
      project: { type: 'string', enum: ['VOLK', 'ALT', 'NIEN', 'BASIS'], description: 'Neprivaloma: tik vienas objektas' },
    },
    required: ['query'],
  },
}];

type Sb = Awaited<ReturnType<typeof createClient>>;
const esc = (s: string) => s.replace(/[%_,()]/g, ' ').trim();

async function searchFiles(sb: Sb, query: string, project?: string) {
  const words = query.split(/\s+/).map(esc).filter((w) => w.length >= 2).slice(0, 5);
  if (!words.length) return 'Tuščia užklausa.';
  let fq = sb.from('gcap_files').select('project,path,name,modified,uploader').order('modified', { ascending: false }).limit(60);
  let uq = sb.from('gcap_uploads').select('project,folder,uploaded_at,files,examples,summary,assignee,status').order('uploaded_at', { ascending: false }).limit(20);
  for (const w of words) {
    fq = fq.or(`name.ilike.%${w}%,path.ilike.%${w}%`);
    uq = uq.or(`folder.ilike.%${w}%,examples.ilike.%${w}%,summary.ilike.%${w}%`);
  }
  if (project) { fq = fq.eq('project', project); uq = uq.eq('project', project); }
  const [f, u] = await Promise.all([fq, uq]);
  const files = f.error ? `Failų rodyklė nepasiekiama (${f.error.message}).` : (f.data ?? []).length
    ? (f.data ?? []).map((r) => `${r.project} | ${r.path} | ${r.name} | ${r.modified?.slice(0, 16).replace('T', ' ') ?? ''} | ${r.uploader ?? ''}`).join('\n')
    : 'Failų rodyklėje nerasta.';
  const ups = u.error ? `Įkėlimų žurnalas nepasiekiamas (${u.error.message}).` : (u.data ?? []).length
    ? (u.data ?? []).map((r) => `${r.project} | ${r.folder} | ${r.uploaded_at.slice(0, 16).replace('T', ' ')} | ${r.files} f. | ${(r.examples ?? '').slice(0, 400)} | ${r.summary ?? ''} | ${r.assignee ?? ''} ${r.status ?? ''}`).join('\n')
    : 'Įkėlimų žurnale nerasta.';
  return `FAILAI (projektas | aplankas | failas | modifikuota | įkėlė):\n${files}\n\nĮKĖLIMAI:\n${ups}`;
}

async function context(sb: Sb) {
  const [st, up, ch, fc] = await Promise.all([
    sb.from('gcap_state').select('data,updated_at').eq('id', 1).maybeSingle(),
    sb.from('gcap_uploads').select('project,folder,uploaded_at,uploader,files,summary,category,assignee,due,status,review_note').order('uploaded_at', { ascending: false }).limit(400),
    sb.from('gcap_checks').select('checked_at,new_items,summary,ok').order('checked_at', { ascending: false }).limit(5),
    sb.from('gcap_files').select('id', { count: 'exact', head: true }),
  ]);
  const uploads = (up.data ?? []).map((r) => [r.project, r.uploaded_at.slice(0, 16).replace('T', ' '), r.folder, `${r.files} f.`, r.uploader, r.summary, r.assignee, r.status, r.due, r.review_note].filter(Boolean).join(' | ')).join('\n');
  const checks = (ch.data ?? []).map((c) => `${c.checked_at.slice(0, 16).replace('T', ' ')} UTC · ${c.ok ? `${c.new_items} nauj.` : 'nepavyko'} · ${c.summary ?? ''}`).join('\n');
  const idx = fc.error ? 'Failų rodyklė dar nesukurta.' : `Failų rodyklėje įrašų: ${fc.count ?? 0}.`;
  return `PASKUTINIAI SAGAX TIKRINIMAI:\n${checks}\n${idx}\n\nBŪKLĖ (JSON, atnaujinta ${st.data?.updated_at ?? '?'}):\n${JSON.stringify(st.data?.data ?? {})}\n\nĮKĖLIMAI (objektas | laikas | aplankas | failų | įkėlė | santrauka | atsakingas | būsena | terminas | išvada):\n${uploads}`;
}

type Block = { type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: { query?: string; project?: string } };

export async function askGcap(history: ChatMsg[]): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const me = await getMe();
  if (!me) return { ok: false, error: 'Reikia prisijungti.' };
  const ov = me.role === 'owner' ? null : await pageOverride(me.id);
  if (!allowed(me.role, ov, '/gcap')) return { ok: false, error: 'Nėra teisės į G-CAP skiltį.' };
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return { ok: false, error: 'Pokalbis neįjungtas: Cloudflare nenustatytas ANTHROPIC_API_KEY.' };

  const msgs = history.filter((m) => m.content.trim()).slice(-12).map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return { ok: false, error: 'Tuščias klausimas.' };

  const sb = await createClient();
  const system = [
    { type: 'text', text: SYSTEM },
    { type: 'text', text: await context(sb), cache_control: { type: 'ephemeral' } },
  ];
  const convo: { role: string; content: unknown }[] = [...msgs];

  for (let i = 0; i < 6; i++) {
    const res = await fetch(API, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: 1500, system, tools: TOOLS, messages: convo }),
    });
    if (!res.ok) return { ok: false, error: `Claude API klaida ${res.status}: ${(await res.text()).slice(0, 300)}` };
    const j = (await res.json()) as { content: Block[]; stop_reason: string };
    if (j.stop_reason !== 'tool_use') {
      const text = j.content.filter((b): b is Extract<Block, { type: 'text' }> => b.type === 'text').map((b) => b.text).join('\n').trim();
      await logAction('ask', 'gcap_chat', undefined, { q: msgs[msgs.length - 1].content.slice(0, 300) });
      return { ok: true, text: text || '(tuščias atsakymas)' };
    }
    convo.push({ role: 'assistant', content: j.content });
    const results = await Promise.all(j.content.filter((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use').map(async (b) => ({
      type: 'tool_result', tool_use_id: b.id, content: b.name === 'search_files' ? await searchFiles(sb, String(b.input.query ?? ''), b.input.project) : 'Nežinomas įrankis.',
    })));
    convo.push({ role: 'user', content: results });
  }
  return { ok: false, error: 'Per daug paieškos žingsnių – patikslinkite klausimą.' };
}

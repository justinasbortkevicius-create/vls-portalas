import 'server-only';
import { ai, run, TEXT, VISION } from './receiptAI';

export type ContractData = { counterparty?: string; subject?: string; valid_from?: string; valid_to?: string; category?: string; service?: string; contact_person?: string; phone?: string; email?: string; note: string };

const prompt = (cats: string[]) => `Tai sutartis arba jos priedas / papildomas susitarimas (Lietuva). Mūsų įmonė – SOLO Design arba VMG Lignum Systems (LISY); kita šalis – ne mes. Grąžink TIK JSON be paaiškinimų:
{"counterparty":"kitos šalies įmonės pavadinimas","subject":"kas tai per sutartis, vienu trumpu sakiniu (jei papildomas susitarimas – prie kokios sutarties ir ką keičia)","valid_from":"YYYY-MM-DD","valid_to":"YYYY-MM-DD","category":"paslaugos rūšis, vienas iš: ${cats.join(', ')}","service":"ką tiekėjas teikia, vienu sakiniu","contact_person":"tiekėjo kontaktinis asmuo","phone":"tiekėjo telefonas","email":"tiekėjo el. paštas"}
Jei neterminuota arba duomens nėra – null.`;

const str = (v: unknown, max: number) => (v && String(v) !== 'null' ? String(v).trim().slice(0, max) : undefined);
const date = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : undefined);

function parse(raw: unknown, note: string, cats: string[]): ContractData {
  // Workers AI kartais grąžina jau išparsintą objektą, ne tekstą.
  const text = typeof raw === 'string' ? raw : JSON.stringify(raw ?? '');
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return { note: 'Nepavyko nuskaityti – užpildyk ranka' };
  try {
    const j = JSON.parse(m[0]);
    const cat = str(j.category, 60);
    return {
      counterparty: str(j.counterparty, 120), subject: str(j.subject, 200), valid_from: date(j.valid_from), valid_to: date(j.valid_to),
      category: cat && cats.includes(cat) ? cat : undefined, service: str(j.service, 160), contact_person: str(j.contact_person, 80),
      phone: str(j.phone, 40), email: /@/.test(String(j.email)) ? str(j.email, 120) : undefined, note,
    };
  } catch { return { note: 'Nepavyko nuskaityti – užpildyk ranka' }; }
}

/** Skenuotam PDF (be teksto) – Claude skaito PDF kaip dokumentą, su vaizdais. Reikia ANTHROPIC_API_KEY. */
async function readWithClaude(bytes: Uint8Array, mediaType: string, PROMPT: string, cats: string[]): Promise<ContractData | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  const isPdf = mediaType === 'application/pdf';
  const data = Buffer.from(bytes).toString('base64');
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: process.env.CONTRACT_AI_MODEL || 'claude-haiku-5-5', max_tokens: 500,
      messages: [{ role: 'user', content: [
        isPdf ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } } : { type: 'image', source: { type: 'base64', media_type: mediaType, data } },
        { type: 'text', text: PROMPT },
      ] }],
    }),
  });
  if (!res.ok) return { note: `Claude klaida ${res.status}` };
  const j = (await res.json()) as { content?: { type: string; text?: string }[] };
  return parse((j.content ?? []).map((c) => c.text ?? '').join(''), 'nuskaityta (Claude)', cats);
}

/** Nuskaito sutartį (PDF arba nuotrauką): kita šalis, dalykas, galiojimas. Jei AI nepasiekiamas – tuščia su pastaba. */
export async function readContract(file: File, cats: string[]): Promise<ContractData> {
  const a = await ai();
  if (!a) return { note: 'Automatinis nuskaitymas neprieinamas' };
  const PROMPT = prompt(cats);
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (file.type.startsWith('image/')) {
      const dataUrl = `data:${file.type};base64,${Buffer.from(bytes).toString('base64')}`;
      const r = await run(a, VISION, { messages: [{ role: 'user', content: PROMPT }], image: dataUrl, max_tokens: 300 });
      return parse(r.response ?? '', 'nuskaityta iš nuotraukos', cats);
    }
    if (a.toMarkdown) {
      const [md] = await a.toMarkdown([{ name: file.name, blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }) }]);
      const text = (md?.data ?? '').slice(0, 12000);
      // Skenuotas PDF (beveik be teksto) – skaito Claude, jei įjungtas.
      if (text.trim().length < 800) {
        const c = await readWithClaude(bytes, 'application/pdf', PROMPT, cats);
        if (c) return c;
        if (!text.trim()) return { note: 'PDF skenuotas – užpildyk ranka (arba įjunk ANTHROPIC_API_KEY)' };
      }
      const r = await run(a, TEXT, { messages: [{ role: 'system', content: PROMPT }, { role: 'user', content: text }], max_tokens: 400 });
      const out = parse(r.response ?? '', 'nuskaityta iš PDF', cats);
      // Diagnostikai: jei nieko nerasta – kiek teksto ir ką grąžino modelis.
      if (!out.counterparty && !out.subject) out.note = `PDF tekstas ${text.length} simb.; atsakymas: ${(typeof r.response === 'string' ? r.response : JSON.stringify(r.response ?? '')).replace(/\s+/g, ' ').slice(0, 160)}`;
      return out;
    }
  } catch (e) { return { note: `Nepavyko nuskaityti: ${String(e).slice(0, 80)}` }; }
  return { note: 'Formatas nepalaikomas' };
}

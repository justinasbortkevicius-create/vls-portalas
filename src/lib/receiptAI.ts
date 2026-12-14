import 'server-only';
import { getCloudflareContext } from '@opennextjs/cloudflare';

export type ReceiptData = { date?: string; doc_no?: string; fuel_type?: string; liters?: number; amount_eur?: number; station?: string; note: string };

const PROMPT = `Tai degalinės kvitas (Lietuva). Grąžink TIK JSON be paaiškinimų:
{"date":"YYYY-MM-DD","doc_no":"kvito/čekio numeris","fuel_type":"Benzinas arba Dyzelinas arba Dujos arba Elektra","liters":0.00,"amount_eur":0.00,"station":"degalinė ir vieta"}
Jei reikšmės nematai – null. liters – įpiltas degalų kiekis litrais, amount_eur – bendra suma su PVM.`;

export const VISION = '@cf/meta/llama-3.2-11b-vision-instruct';
export const TEXT = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

export type AI = { run: (m: string, i: unknown) => Promise<{ response?: string }>; toMarkdown?: (d: { name: string; blob: Blob }[]) => Promise<{ data?: string }[]> };

export async function ai(): Promise<AI | null> {
  try { return ((await getCloudflareContext({ async: true })).env as unknown as { AI?: AI }).AI ?? null; } catch { return null; }
}

export async function run(a: AI, model: string, input: Record<string, unknown>) {
  try { return await a.run(model, input); }
  catch (e) {
    // Meta modeliams pirmą kartą reikia sutikti su licencija.
    if (/agree/i.test(String(e))) { await a.run(model, { prompt: 'agree' }); return await a.run(model, input); }
    throw e;
  }
}

const numOrU = (v: unknown) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : undefined; };

function parse(text: string, note: string): ReceiptData {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return { note: `Nepavyko nuskaityti (${note})` };
  try {
    const j = JSON.parse(m[0]);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(j.date)) ? String(j.date) : undefined;
    return { date, doc_no: j.doc_no ? String(j.doc_no).slice(0, 40) : undefined, fuel_type: j.fuel_type ? String(j.fuel_type) : undefined, liters: numOrU(j.liters), amount_eur: numOrU(j.amount_eur), station: j.station ? String(j.station).slice(0, 120) : undefined, note };
  } catch { return { note: `Nepavyko nuskaityti (${note})` }; }
}

/** Nuskaito kvitą (nuotrauką arba PDF). Jei AI nepasiekiamas – grąžina tuščią, žmogus įveda ranka. */
export async function readReceipt(dataUrl: string, name: string, bytes: Uint8Array): Promise<ReceiptData> {
  const a = await ai();
  if (!a) return { note: 'Automatinis nuskaitymas neprieinamas – įveskite ranka' };
  try {
    if (dataUrl.startsWith('data:image/')) {
      const r = await run(a, VISION, { messages: [{ role: 'user', content: PROMPT }], image: dataUrl, max_tokens: 300 });
      return parse(r.response ?? '', 'nuskaityta iš nuotraukos');
    }
    if (a.toMarkdown) {
      const [md] = await a.toMarkdown([{ name, blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }) }]);
      const text = (md?.data ?? '').slice(0, 6000);
      if (!text.trim()) return { note: 'PDF be teksto – įveskite ranka' };
      const r = await run(a, TEXT, { messages: [{ role: 'system', content: PROMPT }, { role: 'user', content: text }], max_tokens: 300 });
      return parse(r.response ?? '', 'nuskaityta iš PDF');
    }
  } catch (e) { return { note: `Nepavyko nuskaityti: ${String(e).slice(0, 80)}` }; }
  return { note: 'Formatas nepalaikomas – įveskite ranka' };
}

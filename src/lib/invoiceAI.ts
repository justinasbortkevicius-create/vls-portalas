import 'server-only';
import { ai, run, TEXT, VISION } from './receiptAI';

export type InvoiceData = { supplier?: string; number?: string; date?: string; amount_eur?: number; due_date?: string; purpose?: string; note: string };

const PROMPT = `Tai tiekėjo PVM sąskaita faktūra (Lietuva). Grąžink TIK JSON be paaiškinimų:
{"supplier":"pardavėjo (tiekėjo) įmonės pavadinimas","number":"sąskaitos serija ir numeris","date":"YYYY-MM-DD","amount_eur":0.00,"due_date":"YYYY-MM-DD","purpose":"trumpai už ką, iki 8 žodžių"}
Pirkėjas yra SOLO Design arba VMG Lignum Systems – tai NE tiekėjas. amount_eur – mokėtina suma su PVM. due_date – apmokėti iki. Jei nematai – null.`;

const date = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : undefined);
const num = (v: unknown) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : undefined; };
const str = (v: unknown, max: number) => (v && String(v) !== 'null' ? String(v).slice(0, max) : undefined);

function parse(text: string, note: string): InvoiceData {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return { note: 'Nepavyko nuskaityti' };
  try {
    const j = JSON.parse(m[0]);
    return { supplier: str(j.supplier, 120), number: str(j.number, 40), date: date(j.date), amount_eur: num(j.amount_eur), due_date: date(j.due_date), purpose: str(j.purpose, 120), note };
  } catch { return { note: 'Nepavyko nuskaityti' }; }
}

/** Nuskaito sąskaitą (PDF arba nuotrauką). Jei AI nepasiekiamas – grąžina tuščią. */
export async function readInvoice(dataUrl: string, name: string, bytes: Uint8Array): Promise<InvoiceData> {
  const a = await ai();
  if (!a) return { note: 'Automatinis nuskaitymas neprieinamas' };
  try {
    if (dataUrl.startsWith('data:image/')) {
      const r = await run(a, VISION, { messages: [{ role: 'user', content: PROMPT }], image: dataUrl, max_tokens: 300 });
      return parse(r.response ?? '', 'nuskaityta iš nuotraukos');
    }
    if (a.toMarkdown) {
      const [md] = await a.toMarkdown([{ name, blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }) }]);
      const text = (md?.data ?? '').slice(0, 8000);
      if (!text.trim()) return { note: 'PDF be teksto (skenuotas)' };
      const r = await run(a, TEXT, { messages: [{ role: 'system', content: PROMPT }, { role: 'user', content: text }], max_tokens: 300 });
      return parse(r.response ?? '', 'nuskaityta iš PDF');
    }
  } catch (e) { return { note: `Nepavyko nuskaityti: ${String(e).slice(0, 80)}` }; }
  return { note: 'Formatas nepalaikomas' };
}

'use client';
import { useState } from 'react';

/** Kvitų pasirinkimas: nuotraukos sumažinamos naršyklėje (greičiau ir pigiau), PDF siunčiami kaip yra. */
async function toDataUrl(file: File): Promise<string> {
  if (file.type.startsWith('image/')) {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 1400 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  }
  return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(file); });
}

export default function ReceiptInput({ label = 'Kvitai (nuotraukos arba PDF, galima kelis)', button = 'Įkelti ir nuskaityti' }: { label?: string; button?: string }) {
  const [files, setFiles] = useState<{ name: string; data: string }[]>([]);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <label>{label}
        <input type="file" multiple accept="image/*,application/pdf" onChange={async (e) => {
          setBusy(true);
          const list = [...(e.target.files ?? [])].filter((f) => f.size < 8_000_000).slice(0, 10);
          setFiles(await Promise.all(list.map(async (f) => ({ name: f.name, data: await toDataUrl(f) }))));
          setBusy(false);
        }} />
      </label>
      {files.map((f, i) => (<span key={i}><input type="hidden" name="fname" value={f.name} /><input type="hidden" name="fdata" value={f.data} /></span>))}
      <button disabled={busy || !files.length}>{busy ? 'Ruošiama…' : `${button}${files.length ? ` (${files.length})` : ''}`}</button>
    </>
  );
}

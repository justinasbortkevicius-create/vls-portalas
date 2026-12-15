'use client';
import { useState } from 'react';

/** Paruoštas tekstas su mygtuku „Kopijuoti“. */
export default function CopyText({ text, label = 'Kopijuoti' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2000); } catch { setDone(false); }
  };
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <textarea readOnly value={text} rows={Math.min(14, text.split('\n').length + 1)} style={{ width: '100%', boxSizing: 'border-box', font: '13px/1.45 inherit' }} onFocus={(e) => e.currentTarget.select()} />
      <div><button type="button" onClick={copy}>{done ? 'Nukopijuota' : label}</button></div>
    </div>
  );
}

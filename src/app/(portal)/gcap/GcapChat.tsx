'use client';
import { useRef, useState, useTransition } from 'react';
import { askGcap, type ChatMsg } from './chatActions';

const EXAMPLES = ['Ar yra Altengrabow langų žiniaraštis?', 'Kokia MEP / TGA dalis įkelta Nienburg?', 'Ko trūksta Altengrabow iki Design Freeze?'];

/** G-CAP pokalbis: klausimai apie SAGAX dokumentus ir būklę (atsako Claude iš portalo duomenų). */
export function GcapChat() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const [pending, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);

  const send = (text: string) => {
    const t = text.trim();
    if (!t || pending) return;
    const next: ChatMsg[] = [...msgs, { role: 'user', content: t }];
    setMsgs(next); setQ(''); setErr('');
    start(async () => {
      const r = await askGcap(next);
      if (r.ok) setMsgs([...next, { role: 'assistant', content: r.text }]);
      else setErr(r.error);
      setTimeout(() => end.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    });
  };

  if (!open) return <button className="gc-chat-fab noprint" onClick={() => setOpen(true)}>💬 Klausti apie G-CAP</button>;
  return (
    <div className="gc-chat card noprint">
      <div className="gc-chat-head">
        <b>G-CAP asistentas</b>
        <span className="gc-small">Atsako iš portalo duomenų (SAGAX tikrinimai), ne tiesiai iš SAGAX.</span>
        <button className="ghost" onClick={() => setOpen(false)} aria-label="Uždaryti">✕</button>
      </div>
      <div className="gc-chat-body">
        {!msgs.length && (
          <div className="gc-chat-ex">
            {EXAMPLES.map((e) => <button key={e} className="ghost" onClick={() => send(e)}>{e}</button>)}
          </div>
        )}
        {msgs.map((m, i) => <div key={i} className={`gc-msg ${m.role}`}>{m.content}</div>)}
        {pending && <div className="gc-msg assistant muted">Ieškoma…</div>}
        {err && <div className="gc-msg err">{err}</div>}
        <div ref={end} />
      </div>
      <form className="gc-chat-form" onSubmit={(e) => { e.preventDefault(); send(q); }}>
        <textarea rows={2} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pvz.: ar yra Volkach TGA kolizijų ataskaita?"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(q); } }} />
        <button type="submit" disabled={pending || !q.trim()}>Siųsti</button>
      </form>
      {msgs.length > 0 && <button className="ghost gc-chat-new" onClick={() => { setMsgs([]); setErr(''); }}>Naujas pokalbis</button>}
    </div>
  );
}

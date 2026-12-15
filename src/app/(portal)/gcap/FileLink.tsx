'use client';

/** Failo pavadinimas – nuoroda į SAGAX objekto Documents; paspaudus pavadinimas nukopijuojamas paieškai SAGAX'e. */
export function FileLink({ name, href }: { name: string; href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      title="Atidaro SAGAX objektą; pavadinimas nukopijuojamas – įklijuokite į paiešką (Filter folder → Enter)"
      onClick={() => { void navigator.clipboard?.writeText(name).catch(() => {}); }}
    >
      {name} ↗
    </a>
  );
}

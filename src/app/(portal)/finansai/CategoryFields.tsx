import { INVOICE_GROUPS } from '@/lib/invoiceCategories';

/** Kategorijos pasirinkimas ir projektas (projektas pildomas, kai kategorija – Projektas). */
export default function CategoryFields({ category, project, projects }: { category?: string | null; project?: string | null; projects: string[] }) {
  return (
    <>
      <label>Kategorija
        <select name="category" defaultValue={category ?? ''}>
          <option value="">— pasirinkti —</option>
          {INVOICE_GROUPS.map((g) => <optgroup key={g.group} label={g.group}>{g.items.map((c) => <option key={c}>{c}</option>)}</optgroup>)}
        </select>
      </label>
      <label>Projektas (jei projekto)<input name="project" list="inv-projects" defaultValue={project ?? ''} style={{ width: 170 }} /></label>
      <datalist id="inv-projects">{projects.map((p) => <option key={p} value={p} />)}</datalist>
    </>
  );
}

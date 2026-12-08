'use client';
/** Išskleidžiamas sąrašas, kuris pasirinkus iškart pateikia formą. */
export default function AutoSelect({ name, value, options }: { name: string; value?: string; options: { value: string; label: string }[] }) {
  return (
    <select name={name} defaultValue={value} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

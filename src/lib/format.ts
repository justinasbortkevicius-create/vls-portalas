const h = new Intl.NumberFormat('lt-LT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const e = new Intl.NumberFormat('lt-LT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fh = (v: number | null | undefined) => (v == null ? '—' : h.format(v));
export const fe = (v: number | null | undefined) => (v == null ? '—' : e.format(v));

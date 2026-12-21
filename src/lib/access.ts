import 'server-only';
import { createClient } from './supabase/server';
import { PAGES, type Role } from './roles';

const LEGACY: Record<string, string> = { '/saskaitos': '/finansai' };

/** Savininko nustatytos skiltys žmogui. null – įrašo nėra (mato pagal rolę) arba lentelė dar nesukurta. */
export async function pageOverride(userId: string): Promise<string[] | null> {
  const { data, error } = await (await createClient()).from('user_pages').select('pages').eq('user_id', userId).maybeSingle();
  if (error || !data) return null;
  // Senos skiltys, sujungtos į kitas (pvz. Sąskaitos + Finansai → Finansai).
  const pages = [...new Set(((data as { pages: string[] }).pages ?? []).map((p) => LEGACY[p] ?? p))];
  return pages.length ? pages : null; // tuščias sąrašas = pagal rolę
}

/** Ar žmogus gali atidaryti skiltį. Savininkas – visada pagal rolę (viską). */
export function allowed(role: Role, override: string[] | null, href: string): boolean {
  if (role !== 'owner' && override) return override.includes(href);
  const p = PAGES.find((x) => x.href === href);
  return !!p && p.roles.includes(role);
}

/** Pirma leidžiama skiltis (kur nukreipti, jei žmogus atidaro neleidžiamą). */
export const firstAllowed = (role: Role, override: string[] | null) =>
  PAGES.find((p) => allowed(role, override, p.href))?.href ?? '/';

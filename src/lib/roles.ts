export type Role = 'owner' | 'facility_admin' | 'manager' | 'hr' | 'employee' | 'shareholder' | 'accounting';

export const ROLE_LABEL: Record<Role, string> = {
  owner: 'Savininkas',
  facility_admin: 'Ūkio administratorius',
  manager: 'Vadovas',
  hr: 'HR',
  employee: 'Darbuotojas',
  shareholder: 'Akcininkas',
  accounting: 'Buhalterija',
};

export type PageDef = { href: string; title: string; roles: Role[]; ready: boolean; description: string };

/** Kas kurį polapį mato. Duomenų lygmeniu tą patį dar kartą užtikrina Supabase RLS taisyklės. */
export const PAGES: PageDef[] = [
  { href: '/', title: 'Apžvalga', roles: ['owner', 'facility_admin', 'manager', 'hr', 'employee', 'shareholder'], ready: true, description: 'Pagrindiniai rodikliai ir nuorodos.' },
  { href: '/veikla', title: 'Veiklos ataskaita', roles: ['owner', 'manager', 'shareholder'], ready: true, description: 'Struktūra, kas ką daro, valandos, naudos gavėjai, planas prieš faktą.' },
  { href: '/laikas', title: 'Mano valandos', roles: ['owner', 'manager', 'hr', 'employee', 'facility_admin'], ready: true, description: 'Savaitės valandų pildymas (kaip My Hours), įrašoma į Monday.' },
  { href: '/projektai', title: 'Projektai ir biudžetai', roles: ['owner', 'manager', 'shareholder'], ready: true, description: 'Projektai, užduotys, biudžetas prieš faktą (val. ir EUR).' },
  { href: '/uzduotys', title: 'Užduotys ir terminai', roles: ['owner', 'manager'], ready: true, description: 'Visos Monday užduotys: terminai, būsenos, valandos, bet kokiu pjūviu.' },
  { href: '/gcap', title: 'G-CAP Inland', roles: ['owner', 'manager'], ready: true, description: 'G-CAP objektai: SAGAX įkėlimai, LPH būklė, ko trūksta iki Design Freeze, kas ką vertina.' },
  { href: '/pardavimai', title: 'Pardavimai', roles: ['owner', 'manager', 'shareholder'], ready: true, description: 'Savaitės užduotys pagal objektus (nauja statyba ir renovacija), progresas, CRM iš Monday.' },
  { href: '/scenarijai', title: 'Scenarijai', roles: ['owner', 'shareholder'], ready: true, description: 'Trys SOLO Design ir SOLO Prefab veiklos scenarijai: kas ką daro, žmonės ir pinigai.' },
  { href: '/ukis', title: 'Biuras', roles: ['owner', 'facility_admin', 'manager', 'accounting'], ready: true, description: 'Perkamos paslaugos: tiekėjai, sutartys, kontaktai.' },
  { href: '/sutartys', title: 'Sutartys', roles: ['owner', 'facility_admin', 'manager'], ready: true, description: 'Tiekėjų ir kitos sutartys: failai, galiojimas, automatinis nuskaitymas.' },
  { href: '/kuras', title: 'Kuras ir kelionės', roles: ['owner', 'facility_admin', 'accounting', 'manager', 'hr', 'employee'], ready: true, description: 'Kuro kvitai, maršrutai, mėnesio kelionės lapas. Mato tik tie, kam priskirtas automobilis.' },
  { href: '/atostogos', title: 'Atostogų planas', roles: ['owner', 'hr', 'manager', 'employee', 'accounting', 'facility_admin'], ready: true, description: 'Metinis atostogų planas: kiekvienas pildo savo, pavaduojantis, suvestinė ir konfliktai.' },
  { href: '/hr', title: 'HR ir atostogos', roles: ['owner', 'hr', 'manager', 'employee', 'accounting'], ready: true, description: 'Atostogų prašymai, darbuotojai.' },
  { href: '/finansai', title: 'Finansai', roles: ['owner', 'manager', 'hr', 'employee', 'accounting', 'facility_admin'], ready: true, description: 'Sąskaitos: įkelk, patvirtinama, apmokama, atsisiunčiama.' },
  { href: '/pagalba', title: 'Pranešti apie bėdą', roles: ['owner', 'facility_admin', 'manager', 'hr', 'employee', 'accounting'], ready: true, description: 'Ko trūksta ar kas sugedo: kava, baldai, kompiuteris, patalpos. Administratorius nukreipia ir praneša.' },
  { href: '/administravimas', title: 'Administravimas', roles: ['owner', 'facility_admin'], ready: true, description: 'Administratoriaus darbai, prašymai, inventorius, tiekėjai ir kontaktai, paštas.' },
  { href: '/admin', title: 'Vartotojai ir prieigos', roles: ['owner', 'facility_admin'], ready: true, description: 'Kvietimai, rolės, veiksmų žurnalas.' },
];

export const canSee = (role: Role | null | undefined, href: string) => {
  const p = PAGES.find((x) => x.href === href);
  return !!(role && p && p.roles.includes(role));
};

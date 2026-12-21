/** Sąskaitų kategorijos, sugrupuotos. „Projektas“ – kai išlaidos tenka konkrečiam projektui (nurodomas projektas). */
export const INVOICE_GROUPS: { group: string; items: string[] }[] = [
  { group: 'Projektai', items: ['Projektas'] },
  { group: 'Biuras ir ūkis', items: ['Ofiso nuoma ir komunalinės', 'Ofiso prekės (kava, maistas, kanceliarija, higiena)', 'Valymas, remontas, apsauga'] },
  { group: 'IT ir ryšys', items: ['IT: programos ir licencijos', 'IT: technika ir priežiūra', 'Telefonai ir internetas'] },
  { group: 'Transportas ir kelionės', items: ['Automobiliai ir kuras', 'Komandiruotės ir kelionės'] },
  { group: 'Paslaugos', items: ['Buhalterija, teisinės, konsultacijos', 'Subrangovai ir projektavimas (ne projektui)'] },
  { group: 'Darbuotojai', items: ['Mokymai, sveikata, renginiai'] },
  { group: 'Kita', items: ['Rinkodara ir reprezentacija', 'Mokesčiai, draudimas, bankas', 'Kita'] },
];
export const INVOICE_CATEGORIES = INVOICE_GROUPS.flatMap((g) => g.items);
export const PAID_METHODS = ['Pavedimu', 'Kortele'] as const;

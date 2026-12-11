// SOLO Design veiklos scenarijai 2027 m.
// Šaltinis: Solos Systems biudžetas 2027 (2026-11-11). Bendrosios išlaidos keliauja kartu su žmonėmis pagal FTE.
// 3 scenarijuje marketingo biudžetas (Socium, 40 k€) lieka SOLO Design.

export type Who = 'SD' | 'SP' | 'SD+SP' | '';
export type Scenario = {
  id: string; title: string; note: string;
  sdFte: number; spFte: number; sdK: number; spK: number; monthK: number; handoff: string;
  steps: Who[]; // 8 žingsniai: kas atsako
  sd: string[]; sp: string[]; plus: string[]; risks: string[];
};

export const STEPS = ['Užklausa', 'Sąmata, KP', 'Sutartis', 'Projektas', 'GP paketas', 'Gamyba', 'Montavimas', 'Garantija'];
export const GROUP_COST_K = 1462;

export const SCENARIOS: Scenario[] = [
  {
    id: 'S1', title: '1. SD daro viską iki gamybos', note: 'Siūlomas variantas',
    sdFte: 26.5, spFte: 0, sdK: 1462, spK: 0, monthK: 122, handoff: 'GP paketas',
    steps: ['SD', 'SD', 'SD', 'SD', 'SD', 'SP', 'SD', 'SD'],
    sd: ['Pardavimai, sąmatos, KP', 'Projektavimas ir GP paketas', 'Projektų valdymas iki perdavimo', 'Produktas, R&D, NTĮ / ETA, marketingas'],
    sp: ['Gamyba ir KK tik pagal GP paketą', 'Logistika'],
    plus: ['Vienas atsakingas klientui', 'Greita kaina ir terminas', 'SD turi savo pajamas'],
    risks: ['Didžiausios SD sąnaudos', 'Pajamos priklauso nuo projektavimo apkrovos'],
  },
  {
    id: 'S2', title: '2. Projektavimas – Prefab', note: 'SD parduoda ir valdo projektą',
    sdFte: 12.5, spFte: 14, sdK: 833, spK: 629, monthK: 69, handoff: 'Sutartis + techninė užduotis',
    steps: ['SD', 'SD', 'SD', 'SP', 'SP', 'SP', 'SD', 'SP'],
    sd: ['Pardavimai, sąmatos, KP', 'Projektų valdymas', 'Produktas, R&D, NTĮ / ETA, marketingas'],
    sp: ['Projektavimas ir GP paketas', 'Gamyba, KK, logistika'],
    plus: ['Prefab kontroliuoja gamybos parengimą', 'Mažesnė SD'],
    risks: ['Klientui atsako dvi įmonės', 'Sąmata ir terminas priklauso nuo Prefab prioritetų', 'SD pajamos – tik mokesčiai iš vieno mokėtojo'],
  },
  {
    id: 'S3', title: '3. SD – produktas, R&D, marketingas', note: 'Visą kliento kelią valdo Prefab',
    sdFte: 5, spFte: 21.5, sdK: 400, spK: 1062, monthK: 33, handoff: 'Nėra – klientą valdo Prefab',
    steps: ['SD+SP', 'SD+SP', 'SP', 'SP', 'SP', 'SP', 'SP', 'SP'],
    sd: ['Produkto vystymas, R&D, NTĮ / ETA, ES projektai', 'Renovacijos įvedimas į rinką', 'Marketingo koordinavimas, pristatymai (sales support)'],
    sp: ['Pardavimai, sąmatos, projektavimas, PV', 'Gamyba, KK, montavimas, garantija'],
    plus: ['Mažiausia SD', 'Vienas marketingo balsas visai grupei'],
    risks: ['SD neturi pajamų iš rinkos', 'Prefab gauna 21,5 naujo žmogaus ir visą kliento valdymą', 'R&D finansavimas priklauso nuo Prefab ir ES'],
  },
];

// 1 scenarijus: sąnaudos ir galimos pajamos pagal bloką, k€ per metus.
export const S1_BLOCKS = [
  { blokas: 'Projektavimas ir GP paketas', fte: 14, kainaK: 751, pajMin: 1478, pajMax: 1508, kasMoka: 'G-CAP (FEPS) 1 428 k€, jei sutartis pasirašyta; renovacijos GP 50–80 k€ (Prefab, 10 €/m²)', beGcap: 'Be G-CAP: −670…−700 k€' },
  { blokas: 'Projektų valdymas ir sąmatos', fte: 7.5, kainaK: 469, pajMin: 600, pajMax: 600, kasMoka: 'Rietuva / SOLO Prefab: 2 sutartys, 50 k€ per mėn. (2026 m. tempas)', beGcap: '' },
  { blokas: 'Produktas, R&D, NTĮ / ETA', fte: 3, kainaK: 242, pajMin: 35, pajMax: 56, kasMoka: 'Renovacijos licencija 7 €/m²; ES – reikia nurodyti; trūksta ~190 k€ platformos mokesčio', beGcap: '' },
];

export const ASSUMPTIONS = [
  'Sąnaudos: Solos Systems biudžetas 2027 (2026-11-11). Bendrosios išlaidos (nuoma, IT, automobiliai ir kt.) keliauja kartu su žmonėmis pagal FTE.',
  '3 scenarijuje marketingo biudžetas (Socium, 40 k€) lieka SOLO Design.',
  'G-CAP: 2026-08 projektavimo komandų modelis, 2 adaptacijos per mėn. × 59,5 k€. Tik jei sutartis pasirašyta.',
  'Rietuvos 50 k€ per mėn. priskirta projektų valdymui – prielaida.',
  'Renovacija: strategijos 2026–2030 bazinis scenarijus, 5–8 tūkst. m² per metus; GP 10 €/m², licencija 7 €/m².',
];

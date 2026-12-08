# VLS valdymo portalas

Vidinis įmonės valdymo portalas: veiklos ataskaita iš Monday, ūkis ir biuras, kuro ataskaitos, HR, vartotojai ir prieigos.

Stekas: Next.js (Vercel) + Supabase (ES regionas: duomenų bazė, prisijungimai, failai). Monday duomenys skaitomi serveryje per Monday API.

## Rolės

| Rolė | Mato |
|---|---|
| Savininkas | Viską, keičia roles, mato veiksmų žurnalą |
| Ūkio administratorius (išorinis) | Ūkis ir biuras, kuro ataskaitos, kviečia / išjungia darbuotojus. Nemato HR kortelių, finansų, veiklos ataskaitos |
| Vadovas | Veiklos ataskaita (be EUR ir įkainių), projektai, užduotys, ūkis (skaito), kuras (skaito), atostogų kalendorius |
| HR | HR: darbuotojų kortelės, atostogų tvirtinimas |
| Darbuotojas | Savo atostogų prašymai, užsakymai biurui |
| Akcininkas | Veiklos ataskaita su EUR, finansai, projektai, pardavimai (tik skaito) |
| Buhalterija | Patvirtintos atostogos, patvirtintos sąskaitos apmokėjimui (pažymi apmokėtas), biuro užsakymai |

Visi darbuotojai gali: pateikti atostogų prašymą, įkelti sąskaitą apmokėjimui, užsakyti biurui (pvz. kavą).

## Pranešimai el. paštu

Siunčiami per įmonės Microsoft 365 (Graph API, `src/lib/notify.ts`): atostogų prašymas → tvirtintojui; patvirtintos atostogos → darbuotojui ir buhalterijai; sąskaita → tvirtintojui; patvirtinta sąskaita → buhalterijai; apmokėta → įkėlėjui. Kol M365 nenustatytas, portalas veikia be laiškų.

Teisės tikrinamos dviem lygiais: puslapyje (`src/lib/roles.ts`) ir duomenų bazėje (Supabase RLS, `supabase/migrations/0001_init.sql`).
Prisijungti gali tik pakviesti žmonės. Kiekviena peržiūra ir pakeitimas įrašomi į `audit_log`.

## Paleidimas (vieną kartą)

1. **Supabase**: sukurti projektą (regionas *Frankfurt, eu-central-1*). SQL Editor → paeiliui, kiekvieną atskirai, paleisti `supabase/migrations/` failus: `0001_init.sql`, `0002a_role_accounting.sql`, `0002b_buhalterija_saskaitos.sql`.
2. **Supabase → Authentication → URL configuration**: Site URL = portalo adresas; Redirect URLs = `https://<adresas>/auth/callback`.
3. **Microsoft 365 prisijungimas** (nebūtina): Supabase → Authentication → Providers → Azure; reikia Entra ID programos (Client ID, Secret, Tenant URL).
4. **Vercel**: Add New → Project → importuoti šią GitHub repozitoriją. Environment Variables – pagal `.env.example`. Regionas: Frankfurt (fra1).
5. Pirmasis savininkas: Supabase → Authentication → Users → *Invite user*, tada SQL: `update profiles set role = 'owner' where email = '...';`

## Kūrimas

```
npm install
cp .env.example .env.local   # užpildyti
npm run dev
```

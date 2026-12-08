// Supabase projekto adresas ir viešas (publishable) raktas. Jie nėra slapti – naršyklė juos vis tiek mato.
// Aplinkos kintamieji, jei nustatyti, turi pirmenybę.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://vsooiailgvztvbqabodp.supabase.co';
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_ebh1_WQVur1ktmZ_wExiuw_v7uN79MO';

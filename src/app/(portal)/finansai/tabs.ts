import type { Role } from '@/lib/roles';

/** Biudžetą mato tik savininkas ir akcininkas; sąskaitas – visi, kam atidaryta skiltis Finansai. */
export const BUDGET_ROLES: Role[] = ['owner', 'shareholder'];

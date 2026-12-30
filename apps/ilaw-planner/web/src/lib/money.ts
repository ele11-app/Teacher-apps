// Admin: what ILAW earned, what Gemini cost, and how much to reload.
import { rpc } from './account';
import { PESO_PER_USD } from './speed';

export interface Money {
    sold_month: number;
    sold_total: number;
    usd_month: number;
    usd_total: number;
    unused: number;
    recent_usd: number;
    recent_credits: number;
    left_usd: number | null;
    rate: number | null;
    reloads: { id: number; at: string; kind: 'reload' | 'balance'; usd: number; pesos: number | null }[];
    teachers: { id: string; full_name: string; email: string; credits: number; paid: number; usd: number }[];
}
export const adminMoney = () => rpc<Money>('ilaw_admin_money');
export const adminMoneyAdd = (p_kind: 'reload' | 'balance', p_usd: number, p_pesos: number | null) => rpc<Money>('ilaw_admin_money_add', { p_kind, p_usd, p_pesos });
export const adminMoneyRemove = (p_id: number) => rpc<Money>('ilaw_admin_money_remove', { p_id });

/** Until enough credits were used to know: the cost of one credit at the 2027 price (US$). */
const USD_PER_CREDIT = 0.051;
const ALLOWANCE = 1.15;
export const MIN_RELOAD = 5;

export function moneyPlan(m: Money) {
    const rate = Number(m.rate) || PESO_PER_USD;
    const known = m.recent_credits >= 20 && m.recent_usd > 0;
    const perCredit = known ? m.recent_usd / m.recent_credits : USD_PER_CREDIT;
    const keepUsd = m.unused * perCredit * ALLOWANCE;
    const left = m.left_usd === null ? null : Math.max(0, Number(m.left_usd));
    const short = keepUsd - (left || 0);
    // Every dollar already at Google is paid for, so only what is missing is taken from the profit.
    const reloadUsd = left === null ? null : short > 0.005 || left < 2 ? Math.max(MIN_RELOAD, Math.ceil(short)) : 0;
    return {
        rate,
        known,
        perCredit: perCredit * rate,
        keep: keepUsd * rate,
        keepUsd,
        left,
        reloadUsd,
        profitMonth: m.sold_month - m.usd_month * rate,
        profitTotal: m.sold_total - m.usd_total * rate,
        safe: m.sold_total - m.usd_total * rate - keepUsd * rate,
    };
}

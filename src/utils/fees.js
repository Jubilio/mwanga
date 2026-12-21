import { normalizeCategory } from './categories';
import { getMonthKey } from './calculations';

/** Category for M-Pesa, e-Mola and bank fees, kept apart so the month shows what they cost. */
export const FEE_CATEGORY = 'fees';

/**
 * The fee as a separate expense, next to the movement it came with.
 * Returns null when there is no fee to record.
 */
export function feeTransaction({ fee, service, date, accountId = null, note = '' }) {
  const amount = Number(fee);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const payload = {
    date,
    type: 'despesa',
    amount: Math.round(amount * 100) / 100,
    category: FEE_CATEGORY,
    description: `Taxa ${service || 'Mobile Money'}`.trim(),
    note,
  };
  if (accountId) payload.account_id = Number(accountId);
  return payload;
}

/** Fees paid in a calendar month (YYYY-MM): total and how many movements. */
export function monthlyFees(transacoes = [], monthKey = getMonthKey()) {
  let total = 0;
  let count = 0;
  for (const tx of transacoes) {
    if (tx?.tipo !== 'despesa') continue;
    if (normalizeCategory(tx.cat) !== FEE_CATEGORY) continue;
    if (!String(tx.data || '').startsWith(monthKey)) continue;
    total += Number(tx.valor) || 0;
    count += 1;
  }
  return { total: Math.round(total * 100) / 100, count };
}

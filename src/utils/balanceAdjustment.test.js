import { describe, it, expect } from 'vitest';
import { calcMonthlyTotals, calcCategoryBreakdown, calcMonthlyHistory } from './calculations';
import { mapTransaction } from '../services/finance.service';

// The SMS from 26/12/2026: a 5,00 MT purchase leaves M-Pesa at 4,03 MT while Mwanga had 787,03.
const rows = [
  { id: 1, date: '2026-12-02', type: 'receita', description: 'Salário', amount: 500, category: 'Salário', account_id: 1 },
  { id: 2, date: '2026-12-26', type: 'despesa', description: 'Vodacom M-Pesa - Compra', amount: 5, category: 'Internet', account_id: 1 },
  { id: 3, date: '2026-12-26', type: 'despesa', description: 'Ajuste de saldo: M-Pesa', amount: 778, category: 'Ajuste de Saldo', account_id: 1 },
].map(mapTransaction);

describe('balance adjustments', () => {
  it('leave the month income, spending and balance untouched', () => {
    const totals = calcMonthlyTotals(rows, '2026-12');
    expect(totals.totalIncome).toBe(500);
    expect(totals.totalExpenses).toBe(5);
    expect(totals.saldo).toBe(495);
  });

  it('do not show up as a spending category', () => {
    const categories = calcCategoryBreakdown(rows, 'despesa', '2026-12').map((c) => c.category);
    expect(categories).not.toContain('ajuste de saldo');
  });

  it('stay out of the monthly history', () => {
    const [december] = calcMonthlyHistory(rows);
    expect(december.totalExpenses).toBe(5);
  });
});

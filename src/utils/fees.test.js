import { describe, it, expect } from 'vitest';
import { feeTransaction, monthlyFees, FEE_CATEGORY } from './fees';

describe('feeTransaction', () => {
  it('builds a separate expense in the fees category', () => {
    expect(feeTransaction({ fee: 3, service: 'M-Pesa', date: '2026-11-02', accountId: '4', note: 'SMS' })).toEqual({
      date: '2026-11-02', type: 'despesa', amount: 3, category: FEE_CATEGORY, description: 'Taxa M-Pesa', note: 'SMS', account_id: 4,
    });
  });

  it('skips missing, zero or invalid fees', () => {
    expect(feeTransaction({ fee: null, date: '2026-11-02' })).toBeNull();
    expect(feeTransaction({ fee: 0, date: '2026-11-02' })).toBeNull();
    expect(feeTransaction({ fee: 'abc', date: '2026-11-02' })).toBeNull();
  });
});

describe('monthlyFees', () => {
  it('adds only fee expenses from the given month', () => {
    const tx = [
      { tipo: 'despesa', cat: 'fees', valor: 3, data: '2026-12-02' },
      { tipo: 'despesa', cat: 'Taxas', valor: 10.5, data: '2026-12-15' },
      { tipo: 'despesa', cat: 'fees', valor: 99, data: '2026-11-30' },
      { tipo: 'despesa', cat: 'food', valor: 500, data: '2026-12-03' },
      { tipo: 'receita', cat: 'fees', valor: 7, data: '2026-12-03' },
    ];
    expect(monthlyFees(tx, '2026-12')).toEqual({ total: 13.5, count: 2 });
  });
});

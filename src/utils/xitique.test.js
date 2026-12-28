import { describe, expect, it } from 'vitest';
import { isXitiqueClosed } from './xitique';

const xitique = (paid, received_date) => ({
  cycles: [{ id: 1 }, { id: 2 }],
  contributions: paid.map((p, i) => ({ cycle_id: i + 1, paid: p })),
  receipts: [{ cycle_id: 1, received_date }],
});

describe('isXitiqueClosed', () => {
  it('closes when every month is paid and the payout arrived', () => {
    expect(isXitiqueClosed(xitique([true, true], '2026-02-01'))).toBe(true);
  });

  it('stays active while a month is unpaid or the payout is missing', () => {
    expect(isXitiqueClosed(xitique([true, false], '2026-02-01'))).toBe(false);
    expect(isXitiqueClosed(xitique([true, true], null))).toBe(false);
  });

  it('stays active while waiting to sync', () => {
    expect(isXitiqueClosed({ cycles: [], contributions: [], receipts: [] })).toBe(false);
  });
});

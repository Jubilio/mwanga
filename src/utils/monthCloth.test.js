import { describe, expect, it } from 'vitest';
import { buildMonthCloth, financialMonthRange } from './monthCloth';

const tx = (data, valor, tipo = 'despesa') => ({ data, valor, tipo });
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

describe('monthCloth', () => {
  it('covers the whole calendar month and marks today', () => {
    const { days, daysLeft } = buildMonthCloth([], '2026-12-23');
    expect(days).toHaveLength(31);
    expect(days[22]).toMatchObject({ date: '2026-12-23', state: 'today' });
    expect(daysLeft).toBe(8);
  });

  it('follows a financial month that starts on payday', () => {
    const { start, end } = financialMonthRange('2026-12', 25);
    expect([iso(start), iso(end)]).toEqual(['2026-11-25', '2026-12-24']);
    expect(buildMonthCloth([], '2026-12-25', 25).days[0].date).toBe('2026-12-25');
    expect(buildMonthCloth([], '2027-01-10', 25).days.at(-1).date).toBe('2027-01-24');
  });

  it('adds spending per day, counts rent, and leaves income and future days out', () => {
    const { days, total, top } = buildMonthCloth([
      tx('2026-12-01', 100), tx('2026-12-01T10:00:00Z', 300, 'renda'), tx('2026-12-02', 100),
      tx('2026-12-02', 9999, 'receita'), tx('2026-12-30', 5000),
    ], '2026-12-10');
    expect(total).toBe(500);
    expect(top).toMatchObject({ date: '2026-12-01', amount: 400 });
    expect(days[0].scale).toBe(1);
    expect(days[1].scale).toBe(0.5);
    expect(days[29].scale).toBe(0);
  });

  it('compares with the same number of days of the month before', () => {
    const data = [tx('2026-11-03', 200), tx('2026-11-20', 800)];
    expect(buildMonthCloth(data, '2026-12-05').previousTotal).toBe(200);
    expect(buildMonthCloth(data, '2026-12-20').previousTotal).toBe(1000);
  });

  it('does not run past the end of a shorter month', () => {
    const data = [tx('2026-02-28', 50), tx('2026-03-01', 70)];
    expect(buildMonthCloth(data, '2026-03-31').previousTotal).toBe(50);
  });
});

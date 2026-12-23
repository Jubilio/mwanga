import { describe, expect, it } from 'vitest';
import {
  addDays, compareWithLastMonth, daysWithoutSpending, financialMonthRange, levelScale, monthDays, spendingByDay, weekDays,
} from './spendingMap';

const tx = (data, valor, tipo = 'despesa') => ({ data, valor, tipo });

describe('spendingMap', () => {
  it('adds spending per day, counts rent, and leaves income and bad dates out', () => {
    const byDay = spendingByDay([
      tx('2026-12-01', 100), tx('2026-12-01T10:00:00Z', 300, 'renda'), tx('2026-12-02', -50),
      tx('2026-12-02', 9999, 'receita'), tx('sem data', 5), tx(null, 5),
    ]);
    expect(Object.keys(byDay)).toEqual(['2026-12-01', '2026-12-02']);
    expect(byDay['2026-12-01'].total).toBe(400);
    expect(byDay['2026-12-01'].items.map(item => item.valor)).toEqual([300, 100]);
    expect(byDay['2026-12-02'].total).toBe(50);
  });

  it('lays out the calendar month under the right weekday and marks today', () => {
    const { days, offset } = monthDays(spendingByDay([tx('2026-12-30', 5000)]), '2026-12-23', '2026-12-23');
    expect(days).toHaveLength(31);
    expect(offset).toBe(1); // 1 December 2026 is a Tuesday
    expect(days[22]).toMatchObject({ date: '2026-12-23', state: 'today' });
    expect(days[29]).toMatchObject({ state: 'future', amount: 0 });
  });

  it('follows a financial month that starts on payday', () => {
    expect(financialMonthRange('2026-12', 25)).toEqual({ start: '2026-11-25', end: '2026-12-24' });
    const { start, end } = monthDays({}, '2027-01-10', '2027-01-10', 25);
    expect([start, end]).toEqual(['2026-12-25', '2027-01-24']);
  });

  it('shows 17 whole weeks that end in the week of today', () => {
    const days = weekDays({}, '2026-12-23');
    expect(days).toHaveLength(119);
    expect([days[0].date, days.at(-1).date]).toEqual(['2026-08-31', '2026-12-27']);
  });

  it('spreads the colours by quartile, so one big day does not darken the rest', () => {
    const level = levelScale([60, 120, 500, 10500].map(amount => ({ amount })));
    expect([0, 60, 120, 500, 10500].map(level)).toEqual([0, 1, 2, 3, 4]);
    expect(levelScale([{ amount: 80 }])(80)).toBe(4);
    expect(levelScale([])(0)).toBe(0);
  });

  it('counts days without spending only from the first record', () => {
    const byDay = spendingByDay([tx('2026-12-20', 10), tx('2026-12-22', 10)]);
    expect(daysWithoutSpending(byDay, monthDays(byDay, '2026-12-23', '2026-12-23').days)).toBe(2);
    expect(daysWithoutSpending({}, monthDays({}, '2026-12-23', '2026-12-23').days)).toBe(0);
  });

  it('compares with the same number of days of the month before', () => {
    const byDay = spendingByDay([tx('2026-11-03', 200), tx('2026-11-20', 800), tx('2026-12-02', 70)]);
    expect(compareWithLastMonth(byDay, '2026-12-05')).toEqual({ total: 70, previousTotal: 200 });
    expect(compareWithLastMonth(byDay, '2026-12-20').previousTotal).toBe(1000);
  });

  it('does not run past the end of a shorter month', () => {
    const byDay = spendingByDay([tx('2026-02-28', 50), tx('2026-03-01', 70)]);
    expect(compareWithLastMonth(byDay, '2026-03-31')).toEqual({ total: 70, previousTotal: 50 });
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });
});

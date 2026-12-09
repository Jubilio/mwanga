jest.mock('../../../config/db', () => ({ db: { execute: jest.fn() } }));

const { db } = require('../../../config/db');
const rules = require('../advisorRules');
const { cycleWindows, compareExpenses, getCycleComparison } = require('../cycleComparison');

const current = { from: '2026-11-25', through: '2026-12-09' };
const previous = { from: '2026-10-25', through: '2026-11-08' };
const windows = { days: 15, current, previous };

afterEach(() => jest.restoreAllMocks());

test('compares equal elapsed days across months and a Maputo midnight', () => {
  const today = rules.todayMz(new Date('2026-12-08T22:10:00Z'));
  expect(cycleWindows(today, 25)).toEqual(windows);
  expect(cycleWindows('2026-03-31', 1)).toEqual({
    days: 28,
    current: { from: '2026-03-01', through: '2026-03-28' },
    previous: { from: '2026-02-01', through: '2026-02-28' },
  });
});

test('uses the existing financial-month labels when a month has no day 31', () => {
  expect(cycleWindows('2026-02-28', 31)).toEqual({
    days: 29,
    current: { from: '2026-01-31', through: '2026-02-28' },
    previous: { from: '2025-12-31', through: '2026-01-28' },
  });
});

test('reconciles category aliases to cents and skips rows outside both windows', () => {
  const expense = (date, amount, category) => ({ date, amount, category });
  const result = compareExpenses(windows, [
    expense('2026-11-25', 1500.10, 'Alimentação'),
    expense('2026-12-09', 49.95, 'food'),
    expense('2026-10-25', 900.05, 'Comida'),
    expense('2026-12-10', 2000, 'food'),
    expense('2026-11-09', 3000, 'food'),
    expense('2026-11-29', 200.50, 'Ajuste de Saldo'),
  ], true);
  expect(result.totals).toEqual({ current: 1550.05, previous: 900.05, change: 650 });
  expect(result.changes).toEqual([{ category: 'food', current: 1550.05, previous: 900.05, change: 650 }]);
});

test('closes the cycle labelled December from 25 November to 24 December', () => {
  const summary = rules.monthClose({
    financialStartDay: 25,
    transactions: [
      { date: '2026-11-24', type: 'despesa', amount: 99, category: 'food' },
      { date: '2026-11-25', type: 'despesa', amount: 30, category: 'food' },
      { date: '2026-12-24', type: 'renda', amount: 40 },
      { date: '2026-12-25', type: 'despesa', amount: 100, category: 'food' },
    ],
  }, '2026-12');
  expect(summary.expenses).toBe(70);
});

test('returns an explicit gap and keeps all reads scoped to the household', async () => {
  jest.spyOn(rules, 'todayMz').mockReturnValue('2026-12-09');
  db.execute.mockReset().mockResolvedValueOnce({ rows: [{ value: '25' }] }).mockResolvedValueOnce({ rows: [] });
  expect(await getCycleComparison(42)).toEqual({ ...windows, status: 'insufficient_history' });
  expect(db.execute.mock.calls.map(([query]) => query.args)).toEqual([[42], [42, previous.from]]);

  db.execute.mockReset().mockResolvedValueOnce({ rows: [{ value: '25' }] })
    .mockResolvedValueOnce({ rows: [{}] }).mockResolvedValueOnce({ rows: [] });
  expect((await getCycleComparison(42)).totals).toEqual({ current: 0, previous: 0, change: 0 });
  expect(db.execute.mock.calls[2][0].args).toEqual([42, previous.from, previous.through, current.from, current.through]);
});

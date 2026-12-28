import { getFinancialMonthKey, isBalanceAdjustment } from './calculations';

const DAY = 86400000;
const SPENDING = new Set(['despesa', 'renda']);
export const WEEKS = 17;

const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const ms = (date) => Date.parse(`${date}T00:00:00Z`);
/** 0 = Monday, 6 = Sunday. */
const weekday = (date) => (new Date(ms(date)).getUTCDay() + 6) % 7;

export const addDays = (date, count) => iso(ms(date) + count * DAY);

export function localToday() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

/** First and last day of a financial month. With startDay 25, "2026-12" runs 25 Nov to 24 Dec. */
export function financialMonthRange(monthKey, startDay = 1) {
  const [year, month] = monthKey.split('-').map(Number);
  if (startDay <= 1) return { start: iso(Date.UTC(year, month - 1, 1)), end: iso(Date.UTC(year, month, 0)) };
  return { start: iso(Date.UTC(year, month - 2, startDay)), end: iso(Date.UTC(year, month - 1, startDay - 1)) };
}

/** Everything spent, by day: { '2026-12-23': { total, items } }. Income and transfers stay out. */
export function spendingByDay(transactions) {
  const byDay = {};
  for (const tx of transactions || []) {
    if (!SPENDING.has(tx.tipo) || !tx.data || isBalanceAdjustment(tx)) continue;
    const date = `${tx.data}`.slice(0, 10);
    if (Number.isNaN(ms(date))) continue;
    const day = (byDay[date] ||= { total: 0, items: [] });
    day.total += Math.abs(Number(tx.valor) || 0);
    day.items.push(tx);
  }
  for (const day of Object.values(byDay)) day.items.sort((a, b) => Math.abs(b.valor) - Math.abs(a.valor));
  return byDay;
}

function daysBetween(byDay, start, end, today) {
  const days = [];
  for (let date = start; date <= end; date = addDays(date, 1)) {
    days.push({
      date,
      amount: date > today ? 0 : byDay[date]?.total || 0,
      state: date < today ? 'past' : date === today ? 'today' : 'future',
    });
  }
  return days;
}

/** The financial month that holds `date`; `offset` is how many weekday columns to skip first. */
export function monthDays(byDay, date, today, startDay = 1) {
  const { start, end } = financialMonthRange(getFinancialMonthKey(date, startDay), startDay);
  return { start, end, offset: weekday(start), days: daysBetween(byDay, start, end, today) };
}

/** The last 17 whole weeks, Monday to Sunday, ending in the week of today. */
export function weekDays(byDay, today) {
  const end = addDays(today, 6 - weekday(today));
  return daysBetween(byDay, addDays(end, 1 - WEEKS * 7), end, today);
}

/**
 * Like GitHub, the colour comes from quartiles of the days with spending, not from the biggest
 * day: otherwise the rent would leave every other day nearly dark. Both views share the scale.
 */
export function levelScale(days) {
  const amounts = days.map(day => day.amount).filter(amount => amount > 0).sort((a, b) => a - b);
  const cuts = [0.25, 0.5, 0.75].map(q => amounts[Math.floor(q * amounts.length)] ?? Infinity);
  return (amount) => (amount > 0 ? 1 + cuts.filter(cut => amount >= cut).length : 0);
}

/** Days without spending since the first record, so a new user is not praised for empty weeks. */
export function daysWithoutSpending(byDay, days) {
  const first = Object.keys(byDay).sort()[0];
  if (!first) return 0;
  return days.filter(day => day.state !== 'future' && day.date >= first && day.amount === 0).length;
}

/** Spent so far this financial month, and in the same number of days of the month before. */
export function compareWithLastMonth(byDay, today, startDay = 1) {
  const { start, days } = monthDays(byDay, today, today, startDay);
  const lived = days.filter(day => day.state !== 'future');
  const previousEnd = addDays(start, -1);
  const previous = monthDays(byDay, previousEnd, today, startDay).days.slice(0, lived.length);
  const sum = (list) => list.reduce((total, day) => total + day.amount, 0);
  return { total: sum(lived), previousTotal: sum(previous) };
}

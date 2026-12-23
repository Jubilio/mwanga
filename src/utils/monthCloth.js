import { getFinancialMonthKey } from './calculations';

const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const SPENDING = new Set(['despesa', 'renda']);

/** First and last day of a financial month. With startDay 25, "2026-12" runs 25 Nov to 24 Dec. */
export function financialMonthRange(monthKey, startDay = 1) {
  const [year, month] = monthKey.split('-').map(Number);
  if (startDay <= 1) return { start: Date.UTC(year, month - 1, 1), end: Date.UTC(year, month, 0) };
  return { start: Date.UTC(year, month - 2, startDay), end: Date.UTC(year, month - 1, startDay - 1) };
}

/**
 * What was spent on each day of the current financial month, plus the same number of days
 * of the month before, so the comparison is like for like.
 */
export function buildMonthCloth(transactions, today, startDay = 1) {
  const monthKey = getFinancialMonthKey(today, startDay);
  const { start, end } = financialMonthRange(monthKey, startDay);
  const spent = {};
  for (const tx of transactions || []) {
    if (!SPENDING.has(tx.tipo) || !tx.data) continue;
    const date = `${tx.data}`.slice(0, 10);
    spent[date] = (spent[date] || 0) + Math.abs(Number(tx.valor) || 0);
  }

  const days = [];
  for (let ms = start; ms <= end; ms += DAY) {
    const date = iso(ms);
    days.push({ date, amount: spent[date] || 0, state: date < today ? 'past' : date === today ? 'today' : 'future' });
  }
  const lived = days.filter(day => day.state !== 'future');
  const max = Math.max(0, ...lived.map(day => day.amount));
  for (const day of days) {
    // Area, not width, follows the amount: a day that cost four times more looks four times bigger.
    day.scale = max > 0 && day.state !== 'future' ? Math.sqrt(day.amount / max) : 0;
  }

  const previousEnd = start - DAY;
  const previous = financialMonthRange(getFinancialMonthKey(iso(previousEnd), startDay), startDay);
  let previousTotal = 0;
  for (let i = 0; i < lived.length; i += 1) {
    const ms = previous.start + i * DAY;
    if (ms > previousEnd) break;
    previousTotal += spent[iso(ms)] || 0;
  }

  const total = lived.reduce((sum, day) => sum + day.amount, 0);
  const top = lived.reduce((best, day) => (day.amount > (best?.amount || 0) ? day : best), null);
  return { days, total, previousTotal, top, daysLeft: days.length - lived.length };
}

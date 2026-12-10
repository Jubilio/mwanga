const rules = require('./advisorRules');
const aliases = require('../../utils/categoryAliases.json');

const categoryKeys = new Map(Object.entries(aliases).map(([label, key]) => [label.toLowerCase(), key]));

function cycleWindows(today, startDay) {
  const month = rules.financialMonthKey(today, startDay);
  const previousMonth = rules.monthOf(rules.addMonths(`${month}-01`, -1));
  const currentStart = rules.financialMonthStart(month, startDay);
  const previousStart = rules.financialMonthStart(previousMonth, startDay);
  const days = Math.min(rules.daysBetween(currentStart, today) + 1, rules.daysBetween(previousStart, currentStart));
  const range = (from) => ({ from, through: rules.addDays(from, days - 1) });
  return { days, current: range(currentStart), previous: range(previousStart) };
}

function compareExpenses(windows, transactions, hasHistory) {
  if (!hasHistory) return { ...windows, status: 'insufficient_history' };

  const categories = new Map();
  for (const { date, amount, category } of transactions) {
    const key = (category || 'other').trim().toLowerCase() || 'other';
    const normalized = categoryKeys.get(key) || key;
    const period = date >= windows.current.from && date <= windows.current.through ? 'current'
      : date >= windows.previous.from && date <= windows.previous.through ? 'previous' : null;
    if (!period || key === 'ajuste de saldo') continue;

    const entry = categories.get(normalized) || { category: normalized, current: 0, previous: 0 };
    entry[period] += Math.round(Number(amount) * 100);
    categories.set(normalized, entry);
  }

  let current = 0;
  let previous = 0;
  const changes = Array.from(categories.values(), entry => {
    current += entry.current;
    previous += entry.previous;
    return { category: entry.category, current: entry.current / 100, previous: entry.previous / 100,
      change: (entry.current - entry.previous) / 100 };
  }).filter(entry => entry.change !== 0)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change) || a.category.localeCompare(b.category));
  return {
    ...windows, status: 'ready',
    totals: { current: current / 100, previous: previous / 100, change: (current - previous) / 100 },
    changes,
  };
}

async function getCycleComparison(householdId, today = rules.todayMz()) {
  const { db } = require('../../config/db');
  const settings = await db.execute({
    sql: "SELECT value FROM settings WHERE household_id = ? AND key = 'financial_month_start_day'",
    args: [householdId],
  });
  const startDay = Number(settings.rows[0]?.value) || 1;
  const windows = cycleWindows(today, startDay);
  const { current, previous } = windows;
  const history = await db.execute({
    sql: 'SELECT 1 FROM transactions WHERE household_id = ? AND date <= ? LIMIT 1',
    args: [householdId, previous.from],
  });
  if (!history.rows.length) return compareExpenses(windows, [], false);

  const expenses = await db.execute({
    sql: `SELECT CAST(date AS TEXT) AS date, amount, category FROM transactions
          WHERE household_id = ? AND type IN ('despesa', 'renda')
            AND ((date BETWEEN ? AND ?) OR (date BETWEEN ? AND ?))`,
    args: [householdId, previous.from, previous.through, current.from, current.through],
  });
  return compareExpenses(windows, expenses.rows, true);
}

function formatCycleAnswer(comparison, language, focusIncrease = false) {
  const en = language === 'en';
  if (comparison.status === 'insufficient_history') return en
    ? 'There is not enough transaction history to compare these cycles.'
    : 'Ainda não há histórico suficiente para comparar estes ciclos.';

  const formatter = new Intl.NumberFormat(en ? 'en' : 'pt-MZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = amount => `${formatter.format(amount)} MT`;
  const { days, totals, current, previous, changes } = comparison;
  const period = ({from, through}) => `${from.slice(8, 10)}/${from.slice(5, 7)}–${through.slice(8, 10)}/${through.slice(5, 7)}`;
  const summary = en
    ? `I compared ${days} days in each cycle. Your recorded spending was ${money(totals.current)} (${period(current)}) and ${money(totals.previous)} (${period(previous)}).`
    : `Comparei ${days} dias de cada ciclo. Registaste ${money(totals.current)} em despesas (${period(current)}) e ${money(totals.previous)} no anterior (${period(previous)}).`;
  const increase = focusIncrease && changes.find(entry => entry.change > 0);
  const main = increase || changes[0];
  if (!main) return summary;
  const category = rules.catLabel(main.category, language);
  const change = money(Math.abs(main.change));
  if (increase) return en
    ? `${summary} The biggest increase was in ${category}, with ${change} more spent.`
    : `${summary} A categoria com maior aumento foi ${category}, com mais ${change} em despesas.`;
  return en
    ? `${summary} The largest change was in ${category}: ${change} ${main.change > 0 ? 'more' : 'less'}.`
    : `${summary} A maior variação foi em ${category}: ${change} ${main.change > 0 ? 'a mais' : 'a menos'}.`;
}

module.exports = { cycleWindows, compareExpenses, getCycleComparison, formatCycleAnswer };

import { gapKey } from './balanceSequence';
import { levelScale, monthDays, spendingByDay } from './spendingMap';

/** Calendar day of a timestamp on this phone, as YYYY-MM-DD. */
export function localDay(ms) {
  const d = new Date(ms);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

const letters = (text) => String(text || '').toLowerCase().replace(/[^a-z]/g, '');

/** The account that holds a wallet's money: same name as the sender, or M-Pesa/e-Mola by keyword. */
export function accountForWallet(wallet, contas = []) {
  const w = letters(wallet);
  if (!w) return null;
  const byName = contas.find((c) => {
    const n = letters(c.name);
    return n && (n.includes(w) || w.includes(n));
  });
  if (byName) return byName;
  const keyword = w.includes('pesa') ? 'pesa' : w.includes('mola') ? 'mola' : w.includes('mkesh') ? 'mkesh' : null;
  return keyword ? contas.find((c) => letters(c.name).includes(keyword)) || null : null;
}

export const isOpen = (gap) => !gap.status || gap.status === 'open';

/** Open gaps in a date range, newest first. */
export function openGapsBetween(check, start, end, wallet = null) {
  return (check?.gaps || [])
    .filter((g) => isOpen(g) && (!wallet || g.wallet === wallet))
    .map((g) => ({ ...g, key: gapKey(g), day: localDay(g.toTime) }))
    .filter((g) => g.day >= start && g.day <= end)
    .sort((a, b) => b.toTime - a.toTime);
}

/**
 * Everything the "Conferir o mês" screen shows for one wallet and one financial month.
 * Real is what the newest SMS says is left; Falta is what the open gaps of the month add up
 * to; Registado is what the records explain (real minus what is missing).
 */
export function checkMonthView({ check, transacoes = [], contas = [], wallet, date, today, startDay = 1 }) {
  const wallets = (check?.wallets || []).filter((w) => w.lastBalance !== null && w.lastBalance !== undefined);
  const current = wallets.find((w) => w.wallet === wallet) || wallets[0] || null;
  const account = current ? accountForWallet(current.wallet, contas) : null;
  const ownTx = account ? transacoes.filter((t) => String(t.account_id) === String(account.id)) : transacoes;

  const byDay = spendingByDay(ownTx);
  const month = monthDays(byDay, date, today, startDay);
  const gaps = openGapsBetween(check, month.start, month.end, current?.wallet);
  const gapDays = new Set(gaps.map((g) => g.day));
  const level = levelScale(month.days);
  const days = month.days.map((d) => ({ ...d, level: level(d.amount), gap: gapDays.has(d.date) }));

  const missing = Math.round(gaps.reduce((sum, g) => sum + g.difference, 0) * 100) / 100;
  const real = current ? current.lastBalance : null;
  return {
    wallets: wallets.map((w) => w.wallet),
    wallet: current?.wallet || null,
    account,
    real,
    missing,
    recorded: real === null ? null : Math.round((real - missing) * 100) / 100,
    start: month.start,
    end: month.end,
    offset: month.offset,
    days,
    byDay,
    gaps,
  };
}

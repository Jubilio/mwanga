import { parseBalance, parseFee, parseMobileMoneySMS } from './smsParser';

// Each wallet or bank SMS states the balance left after the movement. Following those
// balances in order shows when money moved without an SMS that the app understood:
// balance before + what this SMS says moved = balance it states, or something is missing.

const INCOME_TYPES = new Set(['receita', 'poupanca', 'transfer_in', 'deposit', 'deposito']);
const OUTFLOW_TYPES = new Set(['despesa', 'levantamento', 'transfer_out']);

// Wallets round to the cent; a few centavos of difference is rounding, not a missing movement.
export const BALANCE_TOLERANCE = 0.05;

const round2 = (n) => Math.round(n * 100) / 100;

/** What an SMS did to the balance: positive in, negative out, null when it can't tell. */
export function balanceDelta(parsed) {
  if (!parsed || !Number.isFinite(parsed.amount)) return null;
  if (INCOME_TYPES.has(parsed.type)) return parsed.amount;
  if (OUTFLOW_TYPES.has(parsed.type)) return -(parsed.amount + (Number.isFinite(parsed.fee) ? parsed.fee : 0));
  return null;
}

/**
 * Turns raw SMS into the steps the checker follows. An SMS the parser can't read but that
 * states a balance (a Txuna loan, a format not supported yet) still counts: it restarts the
 * sequence from that balance instead of being reported as a gap.
 *
 * @param {Array<{body: string, date: number, address?: string}>} smsList
 */
export function smsToBalanceSteps(smsList = []) {
  const steps = [];
  for (const sms of smsList) {
    const body = String(sms?.body || '');
    const parsed = parseMobileMoneySMS(body);
    const balanceAfter = parsed?.balanceAfter ?? parseBalance(body);
    const delta = balanceDelta(parsed ? { ...parsed, fee: parsed.fee ?? parseFee(body) } : null);
    if (balanceAfter === null && delta === null) continue;
    steps.push({
      wallet: walletKey(sms, parsed),
      time: Number(sms?.date) || 0,
      delta,
      balanceAfter: Number.isFinite(balanceAfter) ? balanceAfter : null,
      label: parsed?.description || null,
      transactionId: parsed?.transaction_id || null,
    });
  }
  return steps;
}

// The sender is the most reliable way to keep M-Pesa and e-Mola apart; the parsed service
// name is the fallback for pasted text, which has no sender.
function walletKey(sms, parsed) {
  const sender = String(sms?.address || '').trim();
  if (sender) return sender.toUpperCase();
  return parsed?.service || 'Desconhecido';
}

/**
 * Follows each wallet's balance through its SMS, oldest first.
 *
 * @param {Array<{wallet: string, time: number, delta: number|null, balanceAfter: number|null, label?: string}>} steps
 * @returns {{ wallets: Array<{wallet, checked, lastBalance, lastTime, gaps}>, gaps: Array }}
 *   A gap's `difference` is the money the SMS don't explain: positive means more came in
 *   than the SMS show (a missing receipt), negative means more went out (a missing payment).
 */
export function checkBalanceSequence(steps = []) {
  const byWallet = new Map();
  for (const step of [...steps].sort((a, b) => a.time - b.time)) {
    if (!byWallet.has(step.wallet)) byWallet.set(step.wallet, []);
    byWallet.get(step.wallet).push(step);
  }

  const wallets = [];
  for (const [wallet, list] of byWallet) {
    let known = null; // { balance, time, label } — the last balance we can vouch for
    let pending = 0; // movements since `known` that state no balance of their own
    let unknownMove = false; // a movement whose amount we couldn't read
    let checked = 0;
    const gaps = [];

    for (const step of list) {
      if (step.balanceAfter === null) {
        if (step.delta === null) unknownMove = true;
        else pending += step.delta;
        continue;
      }
      if (known && step.delta !== null && !unknownMove) {
        const expected = round2(known.balance + pending + step.delta);
        const difference = round2(step.balanceAfter - expected);
        checked++;
        if (Math.abs(difference) > BALANCE_TOLERANCE) {
          gaps.push({
            wallet,
            fromTime: known.time,
            toTime: step.time,
            fromBalance: known.balance,
            expected,
            actual: step.balanceAfter,
            difference,
            afterLabel: known.label,
            beforeLabel: step.label || null,
          });
        }
      }
      known = { balance: step.balanceAfter, time: step.time, label: step.label || null };
      pending = 0;
      unknownMove = false;
    }

    wallets.push({ wallet, checked, lastBalance: known?.balance ?? null, lastTime: known?.time ?? null, gaps });
  }

  return { wallets, gaps: wallets.flatMap((w) => w.gaps) };
}

/** Shortcut for raw SMS: parse, then check. */
export function checkSmsBalances(smsList = []) {
  return checkBalanceSequence(smsToBalanceSteps(smsList));
}

const STORAGE_KEY = 'mwanga_balance_check';

/** Keeps the latest check on this device, for the screen that will show it. */
export function saveBalanceCheck(result, now = Date.now()) {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify({ checkedAt: now, ...result }));
  } catch {
    // Private mode or full storage: the check is only a hint, losing it is fine.
  }
}

export function loadBalanceCheck() {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

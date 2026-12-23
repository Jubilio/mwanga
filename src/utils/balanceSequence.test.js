import { describe, expect, it } from 'vitest';
import { balanceDelta, checkBalanceSequence, checkSmsBalances, gapKey, mergeBalanceCheck, pastedSmsList, smsToBalanceSteps } from './balanceSequence';

const step = (time, delta, balanceAfter, wallet = 'M-PESA') => ({ wallet, time, delta, balanceAfter });

describe('checkBalanceSequence', () => {
  it('finds nothing when every balance follows from the one before', () => {
    const { gaps, wallets } = checkBalanceSequence([
      step(1, 500, 600),
      step(2, -103, 497),
      step(3, -97, 400),
    ]);
    expect(gaps).toEqual([]);
    expect(wallets[0]).toMatchObject({ wallet: 'M-PESA', checked: 2, lastBalance: 400, lastTime: 3 });
  });

  it('reports money that went out without an SMS', () => {
    const { gaps } = checkBalanceSequence([step(1, 500, 600), step(2, -100, 300)]);
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatchObject({ fromBalance: 600, expected: 500, actual: 300, difference: -200, fromTime: 1, toTime: 2 });
  });

  it('reports money that came in without an SMS', () => {
    const { gaps } = checkBalanceSequence([step(1, -50, 100), step(2, -50, 1050)]);
    expect(gaps[0].difference).toBe(1000);
  });

  it('ignores centavo rounding', () => {
    expect(checkBalanceSequence([step(1, 0, 100), step(2, -33.33, 66.69)]).gaps).toEqual([]);
  });

  it('sorts by time and keeps wallets apart', () => {
    const { gaps, wallets } = checkBalanceSequence([
      step(3, -100, 400, 'EMOLA'),
      step(2, -100, 900, 'M-PESA'),
      step(1, 0, 500, 'EMOLA'),
      step(0, 0, 1000, 'M-PESA'),
    ]);
    expect(gaps).toEqual([]);
    expect(wallets.map((w) => [w.wallet, w.lastBalance])).toEqual([['M-PESA', 900], ['EMOLA', 400]]);
  });

  it('carries movements that state no balance into the next check', () => {
    const { gaps } = checkBalanceSequence([step(1, 0, 1000), step(2, -200, null), step(3, -100, 700)]);
    expect(gaps).toEqual([]);
  });

  it('restarts after a movement it could not read instead of blaming a gap', () => {
    const { gaps, wallets } = checkBalanceSequence([
      step(1, 0, 1000),
      step(2, null, 5000), // e.g. a Txuna loan: balance stated, amount not understood
      step(3, -100, 4900),
    ]);
    expect(gaps).toEqual([]);
    expect(wallets[0].checked).toBe(1);
  });

  it('does not check across an unreadable movement with no balance', () => {
    const { gaps } = checkBalanceSequence([step(1, 0, 1000), step(2, null, null), step(3, -100, 300)]);
    expect(gaps).toEqual([]);
  });
});

describe('balanceDelta', () => {
  it('adds income and subtracts spending plus the fee', () => {
    expect(balanceDelta({ type: 'receita', amount: 500 })).toBe(500);
    expect(balanceDelta({ type: 'despesa', amount: 100, fee: 5 })).toBe(-105);
    expect(balanceDelta({ type: 'levantamento', amount: 100, fee: 3 })).toBe(-103);
    expect(balanceDelta({ type: 'outro', amount: 1 })).toBeNull();
    expect(balanceDelta(null)).toBeNull();
  });
});

describe('checkSmsBalances (real SMS formats)', () => {
  const withdrawal = 'ID Trans: CO261102.1209.T42855. Efetuou um levantamento de 100.00MT no Agente ID 448365, ANIJA AMIMO as 12:09:38 02/11/2026. Taxa: 3.00MT. Novo saldo: 2,163.16MT.';
  const purchase = 'DJV2M5U6H4I confirmado. Compraste 3.25GB atraves do M-Pesa no dia 03/11/26 as 9:05 PM no valor de 100.00MT. O novo saldo M-Pesa e de 2,063.16MT.';

  it('follows a withdrawal with fee and a purchase from the same sender', () => {
    const { gaps, wallets } = checkSmsBalances([
      { address: 'M-Pesa', date: 1, body: withdrawal },
      { address: 'M-Pesa', date: 2, body: purchase },
    ]);
    expect(gaps).toEqual([]);
    expect(wallets[0]).toMatchObject({ checked: 1, lastBalance: 2063.16 });
  });

  it('spots a missing payment between two SMS', () => {
    const later = purchase.replace('2,063.16MT', '1,563.16MT');
    const { gaps } = checkSmsBalances([
      { address: 'M-Pesa', date: 1, body: withdrawal },
      { address: 'M-Pesa', date: 2, body: later },
    ]);
    expect(gaps).toHaveLength(1);
    expect(gaps[0].difference).toBe(-500);
  });

  it('skips SMS with neither an amount nor a balance', () => {
    expect(smsToBalanceSteps([{ address: 'M-Pesa', date: 1, body: 'Bem-vindo ao M-Pesa!' }])).toEqual([]);
  });

  it('keeps a balance-only SMS as a restart point', () => {
    const steps = smsToBalanceSteps([{ address: 'M-Pesa', date: 1, body: 'Recebeste um credito Txuna. Novo saldo: 5,000.00MT.' }]);
    expect(steps).toEqual([expect.objectContaining({ wallet: 'M-PESA', delta: null, balanceAfter: 5000 })]);
  });
});


describe('mergeBalanceCheck', () => {
  const gap = (toTime, difference = -100) => ({ wallet: 'M-PESA', fromTime: toTime - 1, toTime, difference });

  it('keeps old gaps when a later sync finds none, and takes the newest balance', () => {
    const first = mergeBalanceCheck(null, { wallets: [{ wallet: 'M-PESA', lastBalance: 300, lastTime: 2 }], gaps: [gap(2)] }, 10);
    const second = mergeBalanceCheck(first, { wallets: [{ wallet: 'M-PESA', lastBalance: 250, lastTime: 5 }], gaps: [] }, 20);
    expect(second.gaps).toHaveLength(1);
    expect(second.gaps[0].status).toBe('open');
    expect(second.wallets).toEqual([{ wallet: 'M-PESA', checked: undefined, lastBalance: 250, lastTime: 5 }]);
    expect(second.checkedAt).toBe(20);
  });

  it('does not reopen a gap found again after it was resolved', () => {
    const first = mergeBalanceCheck(null, { wallets: [], gaps: [gap(2)] });
    first.gaps[0].status = 'registered';
    const again = mergeBalanceCheck(first, { wallets: [], gaps: [gap(2)] });
    expect(again.gaps).toHaveLength(1);
    expect(again.gaps[0].status).toBe('registered');
  });

  it('ignores an older wallet balance', () => {
    const a = mergeBalanceCheck(null, { wallets: [{ wallet: 'E', lastBalance: 9, lastTime: 9 }], gaps: [] });
    const b = mergeBalanceCheck(a, { wallets: [{ wallet: 'E', lastBalance: 1, lastTime: 1 }], gaps: [] });
    expect(b.wallets[0].lastBalance).toBe(9);
  });

  it('builds a stable key', () => {
    expect(gapKey(gap(2))).toBe('M-PESA|1|2');
  });
});

describe('pastedSmsList', () => {
  const a = 'ID Trans: CO261102.1209.T42855. Efetuou um levantamento de 100.00MT no Agente ID 448365, ANIJA AMIMO as 12:09:38 02/11/2026. Taxa: 3.00MT. Novo saldo: 2,163.16MT.';
  const b = 'DJV2M5U6H4I confirmado. Compraste 3.25GB atraves do M-Pesa no dia 03/11/26 as 9:05 PM no valor de 100.00MT. O novo saldo M-Pesa e de 1,563.16MT.';

  it('splits on blank lines, dates each SMS and finds the gap between them', () => {
    const list = pastedSmsList(`${a}\n\n${b}`, 'M-Pesa');
    expect(list.map((s) => [s.address, s.dated])).toEqual([['M-Pesa', true], ['M-Pesa', true]]);
    expect(list[0].date).toBeLessThan(list[1].date);
    const { gaps } = checkSmsBalances(list);
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatchObject({ wallet: 'M-PESA', difference: -500 });
  });

  it('falls back to one SMS per line', () => {
    expect(pastedSmsList(`${a}\n${b}`, 'M-Pesa')).toHaveLength(2);
    expect(pastedSmsList('   ', 'M-Pesa')).toEqual([]);
  });
});

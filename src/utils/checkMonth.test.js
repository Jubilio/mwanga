import { describe, expect, it } from 'vitest';
import { accountForWallet, checkMonthView, openGapsBetween } from './checkMonth';

const contas = [{ id: 1, name: 'Conta M-Pesa' }, { id: 2, name: 'eMola' }, { id: 3, name: 'BCI' }];
const at = (day) => Date.parse(`${day}T10:00:00Z`);

describe('accountForWallet', () => {
  it('matches senders to accounts by name or keyword', () => {
    expect(accountForWallet('M-PESA', contas).id).toBe(1);
    expect(accountForWallet('E-MOLA', contas).id).toBe(2);
    expect(accountForWallet('BCI', contas).id).toBe(3);
    expect(accountForWallet('MILLENNIUM', contas)).toBeNull();
    expect(accountForWallet('', contas)).toBeNull();
  });
});

describe('checkMonthView', () => {
  const check = {
    wallets: [{ wallet: 'M-PESA', lastBalance: 2063.16, lastTime: at('2026-12-20') }, { wallet: 'E-MOLA', lastBalance: 50, lastTime: 1 }],
    gaps: [
      { wallet: 'M-PESA', fromTime: at('2026-12-13'), toTime: at('2026-12-14'), difference: -500, expected: 2563.16, actual: 2063.16 },
      { wallet: 'M-PESA', fromTime: at('2026-12-19'), toTime: at('2026-12-20'), difference: -135.84, status: 'open' },
      { wallet: 'M-PESA', fromTime: at('2026-12-01'), toTime: at('2026-12-02'), difference: -40, status: 'ignored' },
      { wallet: 'M-PESA', fromTime: at('2026-11-01'), toTime: at('2026-11-02'), difference: -10 },
      { wallet: 'E-MOLA', fromTime: at('2026-12-05'), toTime: at('2026-12-06'), difference: 70 },
    ],
  };
  const transacoes = [
    { id: 1, tipo: 'despesa', valor: 340, data: '2026-12-14', account_id: 1, desc: 'Shoprite' },
    { id: 2, tipo: 'despesa', valor: 99, data: '2026-12-14', account_id: 3, desc: 'Outro banco' },
  ];

  it('sums open gaps of the month for the wallet and explains the balance', () => {
    const v = checkMonthView({ check, transacoes, contas, wallet: 'M-PESA', date: '2026-12-23', today: '2026-12-23' });
    expect(v.wallets).toEqual(['M-PESA', 'E-MOLA']);
    expect(v.account.id).toBe(1);
    expect(v.real).toBe(2063.16);
    expect(v.missing).toBe(-635.84);
    expect(v.recorded).toBe(2699);
    expect(v.gaps.map((g) => g.day)).toEqual(['2026-12-20', '2026-12-14']);
    const d14 = v.days.find((d) => d.date === '2026-12-14');
    expect(d14).toMatchObject({ gap: true, amount: 340 });
    expect(v.days.find((d) => d.date === '2026-12-02').gap).toBe(false);
  });

  it('defaults to the first wallet and shows nothing without data', () => {
    expect(checkMonthView({ check, transacoes, contas, date: '2026-12-23', today: '2026-12-23' }).wallet).toBe('M-PESA');
    const empty = checkMonthView({ check: null, transacoes, contas, date: '2026-12-23', today: '2026-12-23' });
    expect(empty).toMatchObject({ wallet: null, real: null, recorded: null, missing: 0, gaps: [] });
  });

  it('lists open gaps across wallets for the home card', () => {
    expect(openGapsBetween(check, '2026-12-01', '2026-12-31')).toHaveLength(3);
  });
});

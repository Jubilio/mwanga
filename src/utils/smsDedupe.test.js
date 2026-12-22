import { describe, expect, it } from 'vitest';
import { findSmsDuplicate, smsFingerprint, smsMarker } from './smsDedupe';

const AGENT = 'ID Trans: CO261102.1209.T42855. Efetuou um levantamento de 100.00MT no Agente ID 448365, ANIJA AMIMO as 12:09:38 02/11/2026. Taxa: 3.00MT. Novo saldo: 2,163.16MT.';
const BCI = 'Caro Cliente, registamos uma compra de 2.580,00 MZN a 31/10/2026 15:46 na(o) CENTRO MED com cartao ***5710.';

describe('smsFingerprint', () => {
  it('ignores spacing and letter case, so the inbox and a pasted copy match', () => {
    expect(smsFingerprint(AGENT)).toBe(smsFingerprint(`  ${AGENT.replace(/ /g, '  ').toUpperCase()}\n`));
    expect(smsFingerprint(AGENT)).toMatch(/^[0-9a-f]{16}$/);
  });

  it('tells different messages apart', () => {
    expect(smsFingerprint(AGENT)).not.toBe(smsFingerprint(BCI));
    expect(smsFingerprint('')).toBeNull();
  });
});

describe('findSmsDuplicate', () => {
  it('finds an SMS saved with the fingerprint, from either import path', () => {
    const fromSync = [{ id: 1, nota: `SMS_REF:9 | TX:N/A | ${smsMarker(BCI)}` }];
    expect(findSmsDuplicate(fromSync, { text: BCI })).toBe(fromSync[0]);
    const fromPage = [{ id: 2, note: `Banco: BCI | ${smsMarker(BCI)} | SMS: ${BCI}` }];
    expect(findSmsDuplicate(fromPage, { text: BCI })).toBe(fromPage[0]);
  });

  it('finds an older sync import by its transaction code', () => {
    const old = [{ id: 3, desc: 'Levantamento no agente 448365 (CO261102.1209.T42855)', nota: 'SMS_REF:77 | TX:CO261102.1209.T42855' }];
    expect(findSmsDuplicate(old, { text: AGENT, transactionId: 'CO261102.1209.T42855' })).toBe(old[0]);
  });

  it('finds an older import-page save by the SMS text in its note', () => {
    const old = [{ id: 4, nota: `Banco: BCI | Confiança: 94% | SMS: ${BCI}` }];
    expect(findSmsDuplicate(old, { text: BCI })).toBe(old[0]);
  });

  it('does not match a different SMS or a short code inside another note', () => {
    const others = [
      { id: 5, nota: `SMS_REF:1 | TX:N/A | ${smsMarker(AGENT)}` },
      { id: 6, nota: 'Pagamento 12345 da renda' },
    ];
    expect(findSmsDuplicate(others, { text: BCI, transactionId: '12345' })).toBeNull();
    expect(findSmsDuplicate([], { text: BCI })).toBeNull();
  });
});

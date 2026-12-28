// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Routes, Route, Outlet } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import i18n from '../i18n';
import { FinanceContext } from '../hooks/FinanceContext';
import api from '../utils/api';
import SmsImport, { shouldSyncBalance } from './SmsImport';

vi.mock('../hooks/useSmsSync', () => ({ useSmsSync: () => ({ syncSms: vi.fn() }) }));
vi.mock('../utils/api', () => ({ default: { post: vi.fn(), put: vi.fn() } }));

const BCI_PURCHASE = 'Caro Cliente, registamos uma compra de 2.580,00 MZN a 31/10/2026 15:46 na(o) CENTRO MED com cartao ***5710. Se nao reconhece, ligue gratis 800224224/(+258)21224224.';
const PARSED = {
  is_financial: true, bank_name: 'BCI', transaction_type: 'payment', transaction_id: null,
  account_number: '***5710', amount: 2580, currency: 'MZN', fee_amount: null, balance_after: null,
  recipient_name: 'CENTRO MED', recipient_account: null, agent_code: null, description: BCI_PURCHASE,
  transaction_datetime: '2026-10-31T15:46:00', confidence_score: 0.94,
};

let root, host, showToast, reloadData;
const state = {
  settings: { subscription_tier: 'pro', default_expense_account_id: 7 },
  transacoes: [],
  contas: [{ id: 3, name: 'BCI Conta' }, { id: 7, name: 'Carteira' }, { id: 9, name: 'M-Pesa', current_balance: 2266.16 }],
};

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await i18n.changeLanguage('en');
  showToast = vi.fn();
  reloadData = vi.fn().mockResolvedValue(undefined);
  api.post.mockReset();
  api.put.mockReset();
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(
    <FinanceContext.Provider value={{ state, dispatch: vi.fn(), reloadData }}>
      <MemoryRouter>
        <Routes>
          <Route element={<Outlet context={{ showToast }} />}>
            <Route path="/" element={<SmsImport />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </FinanceContext.Provider>,
  ));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); state.transacoes = []; await i18n.changeLanguage('pt'); });

const button = (text) => [...host.querySelectorAll('button')].find((el) => el.textContent.trim().includes(text));

async function analyse(sms = BCI_PURCHASE, parsed = PARSED) {
  const textarea = host.querySelector('textarea');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(textarea, sms);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  });
  api.post.mockResolvedValueOnce({ data: { data: { parsed_data: parsed } } });
  await act(async () => button('Analyze').click());
}

it('saves the parsed SMS when Confirm is tapped', async () => {
  await analyse();
  api.post.mockResolvedValueOnce({ data: { id: 99 } });
  await act(async () => button('Confirm and Log to Account').click());

  const [url, payload] = api.post.mock.calls[1];
  expect(url).toBe('/transactions');
  // "CENTRO MED" is categorised as health instead of the old fixed "other".
  expect(payload).toMatchObject({ date: '2026-10-31', type: 'despesa', amount: 2580, category: 'health', account_id: 3 });
  expect(payload.description).toContain('CENTRO MED');
  expect(payload.note).toContain('SMS: ');
  expect(showToast).toHaveBeenCalledWith('Transaction recorded successfully!', 'success');
  expect(reloadData).toHaveBeenCalled();
});

it('shows why the save failed instead of doing nothing', async () => {
  await analyse();
  api.post.mockRejectedValueOnce({ response: { status: 400, data: { error: 'Validation failed' } } });
  await act(async () => button('Confirm and Log to Account').click());

  expect(showToast).toHaveBeenCalledWith('Validation failed', 'error');
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('Validation failed');
  // The parsed result stays on screen so the user can try again.
  expect(button('Confirm and Log to Account')).toBeTruthy();
});

const MPESA_AGENT = {
  is_financial: true, bank_name: 'Vodacom M-Pesa', transaction_type: 'levantamento', transaction_id: 'CO261102.1209.T42855',
  account_number: null, amount: 100, currency: 'MZN', fee_amount: 3, balance_after: 2163.16, recipient_name: 'ANIJA AMIMO',
  recipient_account: null, agent_code: '448365', description: 'levantamento', transaction_datetime: '2026-11-02T12:09:00', confidence_score: 0.9,
};

it('sets the mobile wallet balance to the balance in the SMS', async () => {
  await analyse('Novo saldo: 2,163.16MT', MPESA_AGENT);
  const checkbox = host.querySelector('#sms-import-sync-balance');
  expect(checkbox.checked).toBe(true);
  // 2266.16 - 100 - 3.00 (the fee) = 2163.16, exactly what the SMS says: no adjustment left.
  expect(host.textContent).toContain('Bate certo com o saldo no Mwanga');

  api.post.mockResolvedValueOnce({ data: { id: 100 } });
  api.post.mockResolvedValueOnce({ data: { id: 101 } });
  api.put.mockResolvedValueOnce({ data: {} });
  await act(async () => button('Confirm and Log to Account').click());

  // A cash withdrawal moves money to cash: it is not counted as spending.
  expect(api.post.mock.calls[1][1]).toMatchObject({ account_id: 9, amount: 100, type: 'levantamento', category: 'other' });
  // The fee is its own expense, so the month shows what M-Pesa cost.
  expect(api.post.mock.calls[2][1]).toMatchObject({ account_id: 9, amount: 3, type: 'despesa', category: 'fees' });
  expect(api.put).toHaveBeenCalledWith('/accounts/9/balance', { current_balance: 2163.16 });
});

it('leaves the balance alone when the box is unticked', async () => {
  await analyse('Novo saldo: 2,163.16MT', MPESA_AGENT);
  await act(async () => host.querySelector('#sms-import-sync-balance').click());
  api.post.mockResolvedValueOnce({ data: { id: 100 } });
  await act(async () => button('Confirm and Log to Account').click());
  expect(api.put).not.toHaveBeenCalled();
});

it('does not suggest a balance from an SMS older than the account movements', () => {
  const newer = [{ account_id: 9, data: '2026-11-03' }];
  expect(shouldSyncBalance(MPESA_AGENT, '9', newer)).toBe(false);
  expect(shouldSyncBalance(MPESA_AGENT, '9', [{ account_id: 9, data: '2026-11-01' }])).toBe(true);
  expect(shouldSyncBalance({ ...MPESA_AGENT, balance_after: null }, '9', [])).toBe(false);
});

it('writes the SMS fingerprint in the note so the Android sync skips it', async () => {
  await analyse();
  api.post.mockResolvedValueOnce({ data: { id: 99 } });
  await act(async () => button('Confirm and Log to Account').click());
  expect(api.post.mock.calls[1][1].note).toMatch(/SMSID:[0-9a-f]{16} \| SMS: /);
});

it('warns and does not save an SMS the Android sync already imported', async () => {
  // Saved by the sync: same transaction code, no SMS text in the note.
  state.transacoes = [{ id: 5, data: '2026-11-02', desc: 'Levantamento no agente 448365 (CO261102.1209.T42855)', nota: 'SMS_REF:77 | TX:CO261102.1209.T42855' }];
  await act(async () => root.render(
    <FinanceContext.Provider value={{ state: { ...state }, dispatch: vi.fn(), reloadData }}>
      <MemoryRouter>
        <Routes>
          <Route element={<Outlet context={{ showToast }} />}>
            <Route path="/" element={<SmsImport />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </FinanceContext.Provider>,
  ));
  await analyse('ID Trans: CO261102.1209.T42855. Efetuou um levantamento de 100.00MT no Agente ID 448365', MPESA_AGENT);

  expect(host.textContent).toContain('Esta mensagem já está registada');
  const confirm = button('Confirm and Log to Account');
  expect(confirm.disabled).toBe(true);

  // Saving it again is still possible, on purpose.
  const again = [...host.querySelectorAll('input[type="checkbox"]')].find((el) => el.closest('label')?.textContent.includes('Registar outra vez'));
  await act(async () => again.click());
  expect(confirm.disabled).toBe(false);
  api.post.mockResolvedValueOnce({ data: { id: 100 } });
  api.post.mockResolvedValueOnce({ data: { id: 101 } });
  await act(async () => confirm.click());
  expect(api.post.mock.calls[1][0]).toBe('/transactions');
});

const categorySelect = () => host.querySelector('#sms-import-category');
const pick = async (select, value) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
});
const DATA_BUNDLE_SMS = 'DLQ7P3E89Z confirmado. Compraste 170MB atraves do M-Pesa  no dia 26/12/26 as 8:55 PM no valor de 5.00MT. O novo saldo M-Pesa e de 4.03MT.';
const DATA_BUNDLE = { ...PARSED, bank_name: 'Vodacom M-Pesa', account_number: null, amount: 5, recipient_name: null, transaction_datetime: '2026-12-26T20:55:00' };

it('shows the category the expense will be saved in', async () => {
  await analyse();
  expect(categorySelect().value).toBe('health');
});

it('saves the category the person picks instead of the suggested one', async () => {
  await analyse();
  await pick(categorySelect(), 'food');
  api.post.mockResolvedValueOnce({ data: { id: 99 } });
  await act(async () => button('Confirm and Log to Account').click());
  expect(api.post.mock.calls[1][1]).toMatchObject({ category: 'food' });
  expect(api.post).toHaveBeenCalledWith('/behavior/category-suggestion', expect.objectContaining({ suggested: 'health', chosen: 'food', channel: 'sms_import' }));
});

it('puts a data bundle under Internet', async () => {
  await analyse(DATA_BUNDLE_SMS, DATA_BUNDLE);
  expect(categorySelect().value).toBe('internet');
});

it('asks for the category when the SMS does not say what was bought', async () => {
  await analyse('Caro Cliente, registamos uma compra de 2.580,00 MZN', { ...PARSED, recipient_name: null });
  expect(categorySelect().value).toBe('other');
  expect(host.textContent).toContain("We couldn't tell what this was spent on");
});

it('has no category for a cash withdrawal', async () => {
  await analyse('Novo saldo: 2,163.16MT', MPESA_AGENT);
  expect(categorySelect()).toBeNull();
});

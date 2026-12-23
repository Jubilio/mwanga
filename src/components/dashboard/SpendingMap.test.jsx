// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import MapThemePicker from '../settings/MapThemePicker';
import SpendingMap from './SpendingMap';

const tx = (id, data, valor, desc, cat = 'Alimentação', tipo = 'despesa') => ({ id, data, valor, desc, cat, tipo });
const transactions = [
  tx(1, '2026-12-12', 2860, 'Supermercado'), tx(2, '2026-12-02', 185, 'Pão'), tx(3, '2026-12-02', 60, 'Chapa', 'Transporte'),
  tx(4, '2026-11-20', 1200, 'Restaurante'), tx(5, '2026-12-12', 42000, 'Salário', 'Salário', 'receita'),
];
let root, host;
const render = (props = {}) => act(async () => root.render(
  <SpendingMap transactions={transactions} rentals={[]} startDay={1} currency="MT" showBalance t={i18n.t.bind(i18n)} {...props} />
));
const day = (date) => host.querySelector(`[data-date="${date}"]`);
const button = (name) => [...host.querySelectorAll('button')].find(b => b.textContent === name || b.getAttribute('aria-label') === name);
const click = (el) => act(async () => el.dispatchEvent(new MouseEvent('click', { bubbles: true })));

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T12:00:00') });
  localStorage.clear();
  await i18n.changeLanguage('pt');
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); });

it('opens on today and shows what was spent on the day that is tapped', async () => {
  await render();
  expect(host.textContent).toContain('Hoje, ');
  expect(host.textContent).toContain('Gastaste 3.105,00');
  await click(day('2026-12-02'));
  expect(host.textContent).toContain('2 de dezembro');
  expect(host.textContent).toContain('Pão');
  expect(host.textContent).toContain('Chapa');
  expect(host.textContent).not.toContain('Salário');
  expect(day('2026-12-24').disabled).toBe(true);
});

it('goes back a month, and no further than the first record', async () => {
  await render();
  await click(button('Mês anterior'));
  expect(host.querySelector('h2').textContent).toBe('Novembro');
  expect(host.textContent).toContain('Gastaste 1.200,00');
  expect(button('Mês anterior').disabled).toBe(true);
  await click(button('Mês seguinte'));
  expect(host.querySelector('h2').textContent).toBe('Dezembro');
  expect(button('Mês seguinte').disabled).toBe(true);
});

it('remembers the view and uses the colours chosen in the settings', async () => {
  await render();
  await click(button('4 meses'));
  expect(host.querySelectorAll('[data-date]')).toHaveLength(119);
  expect(button('Folha')).toBeUndefined();
  await act(async () => root.render(<MapThemePicker />));
  await click(button('Folha'));
  expect(button('Folha').getAttribute('aria-pressed')).toBe('true');
  await render();
  expect(button('4 meses').getAttribute('aria-pressed')).toBe('true');
  expect(day('2026-12-12').style.background).toBe('rgb(182, 245, 198)');
});

it('moves with the arrow keys', async () => {
  await render();
  await act(async () => day('2026-12-23').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })));
  expect(document.activeElement).toBe(day('2026-12-16'));
  await act(async () => day('2026-12-16').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })));
  expect(day('2026-12-15').getAttribute('aria-pressed')).toBe('true');
});

it('hides amounts and colours when the balance is hidden', async () => {
  await render({ showBalance: false });
  await click(day('2026-12-12'));
  expect(host.textContent).not.toMatch(/2\.860|3\.105/);
  expect(new Set([...host.querySelectorAll('[data-date]:not(:disabled)')].map(el => el.style.background)).size).toBe(1);
  expect(day('2026-12-02').getAttribute('aria-label')).not.toMatch(/\d{3}/);
});

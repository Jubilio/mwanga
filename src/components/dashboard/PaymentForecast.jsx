import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarClock } from 'lucide-react';
import { fmt } from '../../utils/calculations';

const shortDay = (date) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

function IncomeDateForm({ forecast, onSave }) {
  const { t } = useTranslation();
  const fieldId = useId();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  async function save(event) {
    event.preventDefault();
    const date = event.nativeEvent.submitter?.value === 'clear' ? '' : new FormData(event.currentTarget).get('incomeDate');
    setFailed(false);
    setSaving(true);
    try { await onSave(date); }
    catch { setFailed(true); }
    finally { setSaving(false); }
  }

  return (
    <form onSubmit={save} className="flex flex-wrap items-end gap-2">
      <label htmlFor={fieldId} className="min-w-0 text-sm font-bold">
        {t('advisor.today.income_date')}
        <input
          id={fieldId}
          type="date"
          name="incomeDate"
          className="form-input mt-2 block min-h-12 max-w-full"
          defaultValue={forecast.nextIncome || ''}
          min={forecast.firstIncomeDate}
          max={forecast.lastIncomeDate}
          aria-describedby={`${fieldId}-hint`}
          disabled={saving}
          required
        />
      </label>
      <button type="submit" className="btn btn-secondary" disabled={saving}>
        {t(saving ? 'binth_actions.saving' : 'advisor.today.save_date')}
      </button>
      {forecast.incomeDateSource === 'recorded' && (
        <button type="submit" value="clear" formNoValidate className="btn btn-ghost" disabled={saving}>
          {t('advisor.today.clear_date')}
        </button>
      )}
      <p id={`${fieldId}-hint`} className="w-full text-sm text-[var(--color-muted)]">{t('advisor.today.date_hint')}</p>
      {failed && <p role="alert" className="w-full text-sm">{t('advisor.today.date_error')}</p>}
    </form>
  );
}

export default function PaymentForecast({ forecast, hidden, onSave }) {
  const { t } = useTranslation();
  const { nextIncome, shortfall, commitments } = forecast;
  const money = (amount) => hidden ? '•••' : fmt(amount);
  const describe = (c) => [t(`advisor.kinds.${c.kind}`), c.label].filter(Boolean).join(' · ');
  const dateForm = <IncomeDateForm key={`${nextIncome}:${forecast.incomeDateSource}`} forecast={forecast} onSave={onSave} />;
  const balanceLink = <Link to="/rever-realidade" className="btn btn-secondary">{t('advisor.today.check_balances')}</Link>;

  if (!forecast.hasRecordedBalance || !nextIncome) {
    return (
      <div className="mt-4 grid justify-items-start gap-4">
        {!forecast.hasRecordedBalance && (
          <>
            <p className="text-sm text-[var(--color-muted)]">{t('advisor.today.missing_balance')}</p>
            <div className="flex flex-wrap gap-2">
              {balanceLink}
              <Link to="/patrimonio" className="btn btn-ghost">{t('advisor.today.add_account')}</Link>
            </div>
          </>
        )}
        {!nextIncome && dateForm}
      </div>
    );
  }

  const paymentCount = shortfall?.commitments.length || 0;
  const shortfallKey = paymentCount === 1 ? 'payment_shortfall' : paymentCount > 1 ? 'payments_shortfall' : 'shortfall';
  return (
    <div className="mt-4 grid gap-2">
      <p className="flex items-center gap-2 text-sm text-[var(--color-muted)]">
        <CalendarClock size={16} className="shrink-0" aria-hidden="true" />
        {t(forecast.incomeDateSource === 'recorded' ? 'advisor.today.before_income' : 'advisor.today.before_estimated_income', { date: shortDay(nextIncome) })}
      </p>
      <p aria-live="polite" className="text-base font-bold text-[var(--color-text)]">
        {shortfall ? t(`advisor.today.${shortfallKey}`, {
          date: shortDay(shortfall.date), amount: money(shortfall.amount), payment: paymentCount === 1 ? describe(shortfall.commitments[0]) : '',
        }) : t('advisor.today.left', { amount: money(forecast.endBalance) })}
      </p>
      <details>
        <summary className="flex min-h-12 w-fit cursor-pointer items-center gap-2 text-sm font-bold underline">
          {t('advisor.today.calculation')}
        </summary>
        <div className="grid justify-items-start gap-4">
          <dl className="grid w-full gap-2 text-sm text-[var(--color-muted)]">
            <div className="flex justify-between gap-2"><dt>{t('advisor.today.starting_balance')}</dt><dd className="whitespace-nowrap font-bold tabular-nums text-[var(--color-text)]">{money(forecast.startBalance)}</dd></div>
            <div className="flex justify-between gap-2"><dt>{t('advisor.today.daily_average')}</dt><dd className="whitespace-nowrap font-bold tabular-nums text-[var(--color-text)]">{money(forecast.dailySpend)}</dd></div>
          </dl>
          {commitments.length > 0 && (
            <div className="grid w-full gap-2 text-sm">
              <p className="font-bold">{t('advisor.today.payments')}</p>
              <ul className="grid gap-2">
                {commitments.map(c => (
                  <li key={c.id} className="flex flex-wrap justify-between gap-x-2">
                    <span className="min-w-0 break-words">{shortDay(c.date)} · {describe(c)}</span>
                    <span className="whitespace-nowrap font-bold tabular-nums">{money(c.amount)}</span>
                  </li>
                ))}
              </ul>
              {commitments.some(c => c.kind === 'rent') && <p className="text-[var(--color-muted)]">{t('advisor.today.rent_date_basis')}</p>}
            </div>
          )}
          {balanceLink}
          {dateForm}
        </div>
      </details>
    </div>
  );
}

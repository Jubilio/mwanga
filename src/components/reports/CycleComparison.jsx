import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { apiCall } from '../../services/finance.service';
import { fmt } from '../../utils/calculations';

const shortDate = date => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
const dateRange = ({ from, through }) => `${shortDate(from)}–${shortDate(through)}`;

function movementUrl(category, { from, through }) {
  return `/transacoes?${new URLSearchParams({ cycleCategory: category, cycleFrom: from, cycleThrough: through })}`;
}

export default function CycleComparison({ currency, startDay, transactions, getCategoryLabel }) {
  const { t } = useTranslation();
  const [comparison, setComparison] = useState(null);
  useEffect(() => {
    let active = true;
    apiCall('advisor/cycle-comparison').then(
      result => { if (active) setComparison(result); },
      () => { if (active) setComparison({ status: 'unavailable' }); },
    );
    return () => { active = false; };
  }, [startDay, transactions]);

  const text = (key, options) => t(`reports.cycle.${key}`, options);
  const amount = value => fmt(value, currency);
  const delta = value => `${value > 0 ? '+' : ''}${amount(value)}`;

  return (
    <section aria-labelledby="cycle-comparison-title" className="glass-card mb-6 p-6">
      <h2 id="cycle-comparison-title" className="text-base font-bold text-[var(--color-text)]">
        {text('title')}
      </h2>
      {comparison?.status === 'ready' ? (
        <>
          <p className="mt-2 text-sm text-[var(--color-muted)]">
            {text('periods', { days: comparison.days, current: dateRange(comparison.current), previous: dateRange(comparison.previous) })}
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div>
              <dt className="text-sm text-[var(--color-muted)]">{text('current')}</dt>
              <dd className="font-bold tabular-nums text-[var(--color-text)]">{amount(comparison.totals.current)}</dd>
            </div>
            <div>
              <dt className="text-sm text-[var(--color-muted)]">{text('previous')}</dt>
              <dd className="font-bold tabular-nums text-[var(--color-text)]">{amount(comparison.totals.previous)}</dd>
            </div>
            <div>
              <dt className="text-sm text-[var(--color-muted)]">{text('difference')}</dt>
              <dd className="font-bold tabular-nums text-[var(--color-text)]">{delta(comparison.totals.change)}</dd>
            </div>
          </dl>
          {comparison.changes.length ? (
            <ul className="mt-4 space-y-4">
              {comparison.changes.map(change => {
                const category = getCategoryLabel(change.category);
                return (
                  <li key={change.category} className="border-t border-current/15 pt-2 text-sm text-[var(--color-text)]">
                    <div className="flex justify-between gap-4 font-bold">
                      <span className="min-w-0 break-words">{category}</span>
                      <span className="shrink-0 tabular-nums">{delta(change.change)}</span>
                    </div>
                    <div className="flex flex-wrap gap-x-4">
                      {['current', 'previous'].map(period => change[period] !== 0 ? (
                        <Link key={period} to={movementUrl(change.category, comparison[period])}
                          aria-label={text('details', { category, period: text(period) })}
                          className="flex min-h-11 items-center underline underline-offset-4">
                          {text(period)} · {amount(change[period])}
                        </Link>
                      ) : (
                        <span key={period} className="flex min-h-11 items-center text-[var(--color-muted)]">
                          {text(period)} · {amount(change[period])}
                        </span>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : <p className="mt-4 text-sm text-[var(--color-muted)]">{text('unchanged')}</p>}
        </>
      ) : (
        <p role="status" className="mt-2 text-sm text-[var(--color-muted)]">
          {text(comparison?.status || 'loading')}
        </p>
      )}
    </section>
  );
}

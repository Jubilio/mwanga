import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRight, RefreshCw, Sparkles } from 'lucide-react';
import { apiCall } from '../../services/finance.service';
import { useFinance } from '../../hooks/useFinance';
import { maskAmounts, runProposal } from '../../utils/advisorProposal';
import { toRequestId } from '../../utils/offlineQueue';
import PaymentForecast from './PaymentForecast';


// "Hoje": the one thing Binth thinks matters today, and where the money goes
// until payday. Everything here comes from rules on the server, not from AI.
export default function TodayCard({ hidden = false }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { state, dispatch } = useFinance();
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [retry, setRetry] = useState(0);
  const { transacoes, contas, rendas, dividas, xitiques, settings } = state;

  useEffect(() => {
    let active = true;
    apiCall('advisor/today').then(result => {
      if (!active) return;
      setData(result);
      setStatus('ready');
    }).catch(() => {
      if (active) setStatus('error');
    });
    return () => { active = false; };
  }, [retry, transacoes, contas, rendas, dividas, xitiques, settings?.cash_balance, settings?.next_income_date]);

  const top = data?.top?.kind === 'runout' ? data.alerts?.find(alert => alert.kind !== 'runout') : data?.top;
  const forecast = data?.forecast;
  const outcome = done?.id === top?.id ? done?.outcome : null;

  async function saveIncomeDate(date) {
    await dispatch({ type: 'UPDATE_SETTING', payload: { key: 'next_income_date', value: date } });
  }

  async function act() {
    if (!top?.action) return;
    if (top.action.type !== 'proposal') { navigate(top.action.to || '/plano'); return; }
    setBusy(true);
    try {
      const outcome = await runProposal(top.action.proposal, { dispatch, state, requestId: toRequestId(`advisor-${top.id}`) || undefined });
      setDone({ id: top.id, outcome });
    } catch {
      setDone({ id: top.id, outcome: 'failed' });
    } finally {
      setBusy(false);
    }
  }

  if (status === 'loading') {
    return (
      <section aria-busy="true" aria-label={t('advisor.today.title')} className="glass-card p-6">
        <div className="h-4 w-24 rounded bg-black/5 dark:bg-white/10" />
        <div className="mt-4 h-5 w-3/4 rounded bg-black/5 dark:bg-white/10" />
        <div className="mt-2 h-4 w-full rounded bg-black/5 dark:bg-white/10" />
      </section>
    );
  }

  if (status === 'error') {
    return (
      <section className="glass-card p-6">
        <p className="text-sm text-[var(--color-muted)]">{t('advisor.today.error')}</p>
        <button type="button" onClick={() => { setStatus('loading'); setRetry(n => n + 1); }} className="btn btn-secondary mt-4 inline-flex items-center gap-2">
          <RefreshCw size={16} aria-hidden="true" /> {t('advisor.retry')}
        </button>
      </section>
    );
  }

  return (
    <section aria-labelledby="today-title" className="glass-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="today-title" className="flex items-center gap-2 text-sm font-bold text-[var(--color-muted)]">
          <Sparkles size={16} aria-hidden="true" /> {t('advisor.today.title')}
        </h2>
        <button type="button" onClick={() => navigate('/plano')} className="inline-flex min-h-12 items-center gap-1 text-sm font-bold text-[var(--color-text)] underline">
          {t('advisor.today.open_plan')} <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>

      {forecast?.firstIncomeDate && <PaymentForecast forecast={forecast} hidden={hidden} onSave={saveIncomeDate} />}
      {top && (
        <div className="mt-4 border-t border-black/5 pt-4 dark:border-white/10">
          <p className="text-base font-bold text-[var(--color-text)]">{maskAmounts(top.title, hidden)}</p>
          <p className="mt-2 text-sm text-[var(--color-muted)]">{maskAmounts(top.body, hidden)}</p>
          {outcome ? (
            <p role="status" className="mt-4 text-sm font-bold text-[var(--color-text)]">
              {t(`binth_actions.${outcome}`)}
            </p>
          ) : top.action && (
            <button type="button" onClick={act} disabled={busy} className="btn btn-secondary mt-4">
              {busy ? t('binth_actions.saving') : top.action.label}
            </button>
          )}
        </div>
      )}
      <p className="mt-4 text-xs text-[var(--color-muted)]">{data?.disclaimer}</p>
    </section>
  );
}

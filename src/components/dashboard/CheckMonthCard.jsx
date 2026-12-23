import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ClipboardCheck, ChevronRight } from 'lucide-react';
import { fmt, getFinancialMonthKey } from '../../utils/calculations';
import { loadBalanceCheck } from '../../utils/balanceSequence';
import { openGapsBetween } from '../../utils/checkMonth';
import { financialMonthRange, localToday } from '../../utils/spendingMap';

/**
 * Shown on Início only while this month has money the SMS balances don't explain.
 * Hidden while balances are hidden.
 */
export default function CheckMonthCard({ hidden = false, startDay = 1, currency = 'MT' }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [check, setCheck] = useState(loadBalanceCheck);

  useEffect(() => {
    const refresh = () => setCheck(loadBalanceCheck());
    window.addEventListener('mwanga-balance-check', refresh);
    return () => window.removeEventListener('mwanga-balance-check', refresh);
  }, []);

  const gaps = useMemo(() => {
    const today = localToday();
    const { start, end } = financialMonthRange(getFinancialMonthKey(today, startDay), startDay);
    return openGapsBetween(check, start, end);
  }, [check, startDay]);

  if (hidden || gaps.length === 0) return null;
  const amount = Math.abs(gaps.reduce((sum, g) => sum + g.difference, 0));

  return (
    <section className="glass-card flex flex-wrap items-center justify-between gap-3" style={{ padding: '1rem 1.25rem' }} aria-labelledby="check-month-card-title">
      <div className="flex min-w-0 items-center gap-3">
        <ClipboardCheck size={20} className="shrink-0 text-coral" aria-hidden="true" />
        <div className="min-w-0">
          <h2 id="check-month-card-title" className="text-sm font-bold">{t('checkMonth.card_title', { count: gaps.length })}</h2>
          <p className="text-xs text-[var(--color-muted)]">{t('checkMonth.card_detail', { amount: fmt(amount, currency) })}</p>
        </div>
      </div>
      <button type="button" className="btn btn-ghost" style={{ padding: '0.5rem 1rem', fontSize: '0.8rem' }} onClick={() => navigate('/conferir-mes')}>
        {t('checkMonth.card_open')} <ChevronRight size={14} aria-hidden="true" />
      </button>
    </section>
  );
}

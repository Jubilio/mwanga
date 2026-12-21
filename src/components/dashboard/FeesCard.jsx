import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Receipt, ChevronRight } from 'lucide-react';
import { useFinance } from '../../hooks/useFinance';
import { fmt } from '../../utils/calculations';
import { monthlyFees } from '../../utils/fees';

// Opens Transactions filtered to this month's fees (the same filter the cycle comparison uses).
function monthFilter(now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  return new URLSearchParams({ cycleCategory: 'fees', cycleFrom: `${today.slice(0, 7)}-01`, cycleThrough: today }).toString();
}

/**
 * What M-Pesa, e-Mola and the bank charged this month, from the fees read in the SMS.
 * Hidden until there is at least one fee, and while balances are hidden.
 */
export default function FeesCard({ hidden = false }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { state } = useFinance();
  const { total, count } = useMemo(() => monthlyFees(state.transacoes), [state.transacoes]);

  if (hidden || count === 0) return null;

  return (
    <section className="glass-card flex flex-wrap items-center justify-between gap-3" style={{ padding: '1rem 1.25rem' }} aria-labelledby="fees-card-title">
      <div className="flex items-center gap-3 min-w-0">
        <Receipt size={20} className="text-coral shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <h2 id="fees-card-title" className="text-sm font-bold">
            {t('dashboard.fees.title', { amount: fmt(total, state.settings?.currency || 'MT') })}
          </h2>
          <p className="text-xs text-[var(--color-muted)]">{t('dashboard.fees.detail', { count })}</p>
        </div>
      </div>
      <button type="button" className="btn btn-ghost" style={{ padding: '0.5rem 1rem', fontSize: '0.8rem' }} onClick={() => navigate(`/transacoes?${monthFilter()}`)}>
        {t('dashboard.fees.see')} <ChevronRight size={14} aria-hidden="true" />
      </button>
    </section>
  );
}

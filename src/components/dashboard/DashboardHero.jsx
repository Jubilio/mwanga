import { Eye, EyeOff, RefreshCw } from 'lucide-react';
import { motion } from 'framer-motion';
import { fmt } from '../../utils/calculations';
import { ui } from '../../utils/uiTranslation';
import SpendingMap from './SpendingMap';

const HIDDEN = '••••';

export default function DashboardHero({
  greeting,
  firstName,
  handleRefresh,
  isRefreshing,
  t,
  showBalance,
  toggleBalance,
  formattedBalance,
  currency,
  totals,
  state,
  startDay,
  itemVariants,
}) {
  const spent = totals.totalExpenses;
  const left = totals.totalIncome - spent;
  const cash = Number(state.settings.cash_balance || 0);
  const money = (value) => (showBalance ? fmt(value, currency) : HIDDEN);
  const rows = [
    { label: ui('Rendimentos'), value: totals.totalIncome },
    totals.totalIncome > 0 && { label: t(left >= 0 ? 'dashboard.map.left' : 'dashboard.map.short'), value: Math.abs(left) },
    cash > 0 && { label: ui('Dinheiro'), value: cash },
  ].filter(Boolean);

  return (
    <motion.section variants={itemVariants} aria-label={t('dashboard.available_balance')} className="spending-hero rounded-[28px] bg-midnight p-6 ring-1 ring-white/10">
      <div style={{ gridArea: 'balance' }}>
        <div className="flex items-center justify-between gap-2">
          <h1 className="min-w-0 break-words font-display text-xl font-bold text-white">
            {firstName ? `${greeting}, ${firstName}` : greeting}
          </h1>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            aria-label={ui('Actualizar dados')}
            className="-mr-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-300 hover:text-white disabled:opacity-50"
          >
            <RefreshCw size={16} aria-hidden="true" className={isRefreshing ? 'animate-spin' : ''} />
          </button>
        </div>

        <p className="mt-4 text-sm text-slate-300">{t('dashboard.available_balance')}</p>
        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0 text-4xl font-bold tabular-nums tracking-tight text-white">
            {showBalance ? (
              <>
                {formattedBalance.integer}
                <span className="text-xl text-slate-300">{formattedBalance.separator || ','}{formattedBalance.decimal} {currency}</span>
              </>
            ) : HIDDEN}
          </p>
          <button
            type="button"
            onClick={toggleBalance}
            aria-label={showBalance ? t('dashboard.hide_balance') : t('dashboard.show_balance')}
            aria-pressed={!showBalance}
            className="-mr-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-300 hover:text-white"
          >
            {showBalance ? <Eye size={18} aria-hidden="true" /> : <EyeOff size={18} aria-hidden="true" />}
          </button>
        </div>
      </div>

      <div className="mt-6 md:mt-0" style={{ gridArea: 'map' }}>
        <SpendingMap
          transactions={state.transacoes}
          rentals={state.rendas}
          startDay={startDay}
          currency={currency}
          showBalance={showBalance}
          t={t}
        />
      </div>

      <dl style={{ gridArea: 'rows' }} className="mt-6 space-y-2 border-t border-white/10 pt-4 text-sm">
        {rows.map(row => (
          <div key={row.label} className="flex items-baseline justify-between gap-4">
            <dt className="text-slate-300">{row.label}</dt>
            <dd className="font-bold tabular-nums text-white">{money(row.value)}</dd>
          </div>
        ))}
      </dl>
    </motion.section>
  );
}

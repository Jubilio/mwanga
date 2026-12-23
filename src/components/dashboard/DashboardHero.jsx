import { useMemo } from 'react';
import { Eye, EyeOff, RefreshCw } from 'lucide-react';
import { motion } from 'framer-motion';
import { fmt } from '../../utils/calculations';
import { buildMonthCloth } from '../../utils/monthCloth';
import { ui, uiLocale } from '../../utils/uiTranslation';
import MonthCloth from './MonthCloth';

const HIDDEN = '••••';

function dayLabel(date) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'long', timeZone: 'UTC' });
}

function localToday() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

/**
 * Less, more or about the same as at this point last month. Null without a month to compare,
 * or when the month's total holds rent with no date, which the cloth cannot place on a day.
 */
function comparison(cloth, spent) {
  if (cloth.previousTotal <= 0 || cloth.total <= 0 || Math.abs(spent - cloth.total) >= 0.01) return null;
  const percent = Math.round((cloth.total / cloth.previousTotal - 1) * 100);
  if (Math.abs(percent) < 3) return { key: 'dashboard.cloth.same' };
  // "Mais 640%" says nothing useful; past double, say so in words.
  if (percent > 100) return { key: 'dashboard.cloth.more_than_double' };
  return { key: percent < 0 ? 'dashboard.cloth.less' : 'dashboard.cloth.more', percent: Math.abs(percent) };
}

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
  const cloth = useMemo(() => buildMonthCloth(state.transacoes, localToday(), startDay), [state.transacoes, startDay]);
  const spent = totals.totalExpenses;
  const left = totals.totalIncome - spent;
  const versus = comparison(cloth, spent);
  const cash = Number(state.settings.cash_balance || 0);
  const money = (value) => (showBalance ? fmt(value, currency) : HIDDEN);
  const rows = [
    { label: ui('Rendimentos'), value: totals.totalIncome },
    totals.totalIncome > 0 && { label: t(left >= 0 ? 'dashboard.cloth.left' : 'dashboard.cloth.short'), value: Math.abs(left) },
    cash > 0 && { label: ui('Dinheiro'), value: cash },
  ].filter(Boolean);

  return (
    <motion.section variants={itemVariants} aria-label={t('dashboard.available_balance')} className="rounded-[28px] bg-midnight p-6 ring-1 ring-white/10">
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

      <figure className="mt-6">
        <MonthCloth
          days={showBalance ? cloth.days : cloth.days.map(day => ({ ...day, amount: 0, scale: 0 }))}
          label={t('dashboard.cloth.alt', { amount: money(spent), count: cloth.daysLeft })}
        />
        <figcaption className="mt-4 text-sm text-slate-300">
          <span className="block text-base font-bold text-white">
            {spent > 0 ? t('dashboard.cloth.spent', { amount: money(spent) }) : t('dashboard.cloth.empty')}
          </span>
          {cloth.total > 0 && showBalance && (
            <span className="mt-1 block">
              {versus && `${t(versus.key, { percent: versus.percent })} `}
              {t('dashboard.cloth.top', { date: dayLabel(cloth.top.date), amount: money(cloth.top.amount) })}
            </span>
          )}
          <span className="mt-1 block text-xs">{t('dashboard.cloth.key')}</span>
        </figcaption>
      </figure>

      <dl className="mt-6 space-y-2 border-t border-white/10 pt-4 text-sm">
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

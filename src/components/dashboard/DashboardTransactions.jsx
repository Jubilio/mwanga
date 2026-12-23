import { ui, uiCategory, uiLocale, useUiLanguage } from '../../utils/uiTranslation';
import { motion } from 'framer-motion';
import { fmt } from '../../utils/calculations';

function shortDate(value) {
  const date = new Date(`${`${value || ''}`.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export default function DashboardTransactions({ latestTransactions, navigate, showBalance, currency, itemVariants }) {
  useUiLanguage();
  return (
    <motion.section variants={itemVariants} aria-labelledby="latest-title" className="glass-card p-6">
      <div className="flex items-center justify-between gap-2">
        <h2 id="latest-title" className="text-base font-bold text-[var(--color-text)]">{ui("Últimos Registos")}</h2>
        <button type="button" onClick={() => navigate('/transacoes')} className="-mr-2 min-h-11 px-2 text-sm font-bold text-[var(--color-text)] underline underline-offset-4">{ui("Ver Tudo")}</button>
      </div>

      {latestTransactions.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--color-muted)]">{ui("Sem registos recentes")}</p>
      ) : (
        <ul className="mt-2 divide-y divide-black/5 dark:divide-white/10">
          {latestTransactions.map((tx, idx) => {
            const income = tx.tipo === 'receita';
            return (
              <li key={tx.id || idx} className="flex items-baseline justify-between gap-4 py-3">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-[var(--color-text)]">{tx.desc}</span>
                  <span className="mt-1 block text-xs text-[var(--color-muted)]">{[shortDate(tx.data), uiCategory(tx.cat)].filter(Boolean).join(' · ')}</span>
                </span>
                <span className={`shrink-0 text-sm font-bold tabular-nums ${income ? 'text-leaf dark:text-leaf-light' : 'text-[var(--color-text)]'}`}>
                  {showBalance ? `${income ? '+' : '-'}${fmt(tx.valor, currency)}` : '••••'}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </motion.section>
  );
}

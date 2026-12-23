import { motion } from 'framer-motion';

/** Grelha de atalhos do Início: ícone grande e nome sempre visível. */
export default function DashboardQuickActions({ quickActions, itemVariants }) {
  return (
    <motion.div variants={itemVariants} className="glass-card gap-x-2 gap-y-6 p-6 sm:gap-x-6"
      // Inline grid: the unlayered .glass-card rule would otherwise beat Tailwind's `grid`.
      style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}
    >
      {quickActions.map((action) => (
        <button
          key={action.label}
          type="button"
          onClick={action.onClick}
          className="group flex min-w-0 flex-col items-center gap-2 text-center"
        >
          {/* Neutral tiles: eight differently coloured gradient squares read as a UI kit, not as Mwanga. */}
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-ocean/[0.07] text-ocean transition-colors group-hover:bg-ocean/[0.12] group-active:scale-95 dark:bg-white/[0.06] dark:text-slate-200 dark:group-hover:bg-white/[0.1] sm:h-14 sm:w-14">
            <action.icon size={22} strokeWidth={2} />
          </span>
          <span className="w-full truncate text-xs font-bold leading-tight text-slate-600 dark:text-slate-300">
            {action.label}
          </span>
        </button>
      ))}
    </motion.div>
  );
}

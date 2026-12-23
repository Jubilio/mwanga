import { ui, useUiLanguage } from '../../utils/uiTranslation';
import { ShieldCheck, ChevronRight, Wallet } from 'lucide-react';
import { motion } from 'framer-motion';
import { fmt } from '../../utils/calculations';
import { MwangaTooltip } from '../ui/MwangaTooltip';

export function HealthCard({ navigate, score, scoreColor, scoreLabel, itemVariants, t }) {
  useUiLanguage();
  return (
    <motion.div 
      variants={itemVariants}
      onClick={() => navigate('/insights')}
      className="glass-card group flex flex-col justify-between overflow-hidden p-6 cursor-pointer min-h-[160px]"
    >
      <div className="flex items-center justify-between">
         <div className="flex items-center gap-3">
            <MwangaTooltip content={ui("Índice calculado com base nos seus hábitos de poupança, dívidas e cumprimento de orçamentos")}>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-ocean/10 text-ocean dark:bg-sky/10 dark:text-sky">
              <ShieldCheck size={18} />
            </div>
            </MwangaTooltip>
            <span className="text-xs font-bold text-slate-600 dark:text-slate-400">{ui("Saúde Financeira")}</span>
         </div>
         <ChevronRight size={16} className="text-slate-300 transition-transform group-hover:translate-x-1" />
      </div>
      
      <div className="mt-4 flex items-baseline gap-2">
         <span className={`text-4xl font-bold ${scoreColor}`}>{score}</span>
         <span className="text-xs font-bold text-slate-600 dark:text-slate-400">/ 100</span>
      </div>
      
      <div className="mt-2 flex items-center gap-2">
         <span className={`text-xs font-bold ${scoreColor}`}>{scoreLabel}</span>
      </div>

      <div className="mt-6 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/5">
         <motion.div 
           initial={{ width: 0 }}
           animate={{ width: `${score}%` }}
           transition={{ duration: 1, ease: 'easeOut' }}
           className={`h-full bg-linear-to-r ${score > 70 ? 'from-leaf to-leaf' : score > 40 ? 'from-gold to-gold' : 'from-coral to-coral'}`}
         />
      </div>
    </motion.div>
  );
}

export function AccountsCard({ navigate, state, showBalance, currency, maxContaBalance, totalContas, itemVariants }) {
  useUiLanguage();
  return (
    <motion.div
      variants={itemVariants}
      onClick={() => navigate('/patrimonio')}
      className="glass-card group flex flex-col gap-4 p-6 cursor-pointer"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <MwangaTooltip content={ui("Saldo total consolidado de todas as suas contas activas")}>
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-ocean/10 text-ocean dark:bg-sky/10 dark:text-sky">
            <Wallet size={18} />
          </div>
          </MwangaTooltip>
          <span className="text-xs font-bold text-slate-600 dark:text-slate-400">{ui("Contas Activas")}</span>
        </div>
        <ChevronRight size={16} className="text-slate-300 transition-transform group-hover:translate-x-1" />
      </div>

      {state.contas?.length > 0 ? (
        <div className="flex flex-col gap-3">
          {state.contas
            .sort((a, b) => Number(b.current_balance || 0) - Number(a.current_balance || 0))
            .slice(0, 4)
            .map((conta) => {
              const bal = Number(conta.current_balance || 0);
              const pct = maxContaBalance > 0 ? Math.min(Math.max((bal / maxContaBalance) * 100, 0), 100) : 0;
              const isNegative = bal < 0;
              return (
                <div key={conta.id} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300 truncate max-w-[55%]">{conta.name}</span>
                    <span className={`text-xs font-bold tabular-nums ${isNegative ? 'text-coral' : 'text-midnight dark:text-white'}`}>
                      {showBalance ? fmt(conta.current_balance, currency) : '••••'}
                    </span>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/5">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.8, ease: 'easeOut' }}
                      className={`h-full bg-linear-to-r ${isNegative ? 'from-coral/40 to-coral' : 'from-ocean/40 to-sky'}`}
                    />
                  </div>
                </div>
              );
            })}
          {state.contas.length > 4 && (
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
              +{state.contas.length - 4} {ui("contas...")} </span>
          )}
        </div>
      ) : (
        <div className="py-4 text-center text-xs text-slate-600 dark:text-slate-400">{ui("Sem contas registadas")}</div>
      )}

      <div className="mt-auto flex items-baseline gap-1 border-t border-slate-100 dark:border-white/5 pt-3">
        <span className="text-xs text-slate-600 dark:text-slate-400 font-bold">{ui("Total em Contas")}</span>
        <span className="ml-auto text-base font-bold text-midnight dark:text-white tabular-nums">
          {showBalance ? fmt(totalContas, currency) : '••••'}
        </span>
      </div>
    </motion.div>
  );
}

export function StewardshipCard({ navigate, stats, badges, itemVariants }) {
  useUiLanguage();
  const activeBadgesCount = badges.filter(b => b.active).length;
  
  return (
    <motion.div
      variants={itemVariants}
      onClick={() => navigate('/mordomia')}
      className="glass-card group relative flex flex-col gap-4 overflow-hidden p-6 cursor-pointer"
    >
      <div className="absolute -right-8 -top-8 h-32 w-32 rounded-full bg-gold/5 blur-3xl transition-all group-hover:bg-gold/10" />
      
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold/10 text-gold">
            <ShieldCheck size={18} />
          </div>
          <span className="text-xs font-bold text-slate-600 dark:text-slate-400">{ui("Mordomia & Conquistas")}</span>
        </div>
        <ChevronRight size={16} className="text-slate-300 transition-transform group-hover:translate-x-1" />
      </div>

      <div className="flex items-center gap-6">
        <div className="flex flex-col">
          <span className="text-4xl font-bold text-midnight dark:text-white tabular-nums">{stats.totalScore}</span>
          <span className="text-[11px] font-bold text-[var(--color-muted)]">{ui("Pontuação")}</span>
        </div>
        
        <div className="h-10 w-[1px] bg-white/5" />
        
        <div className="flex flex-col">
          <span className="text-4xl font-bold text-sky tabular-nums">{activeBadgesCount}</span>
          <span className="text-[11px] font-bold text-[var(--color-muted)]">{ui("Conquistas")}</span>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mt-2">
        {badges.map(badge => (
          <div 
            key={badge.id} 
            className={`h-2.5 w-2.5 rounded-full ${badge.active ? 'bg-sky' : 'bg-white/5'}`}
            title={ui(badge.label)}
          />
        ))}
      </div>

      <div className="mt-auto flex items-center justify-between border-t border-slate-100 dark:border-white/5 pt-3">
        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400 italic">
          "{stats.totalScore > 80 ? ui("Servo fiel!") : ui("Em crescimento...")}"
        </span>
      </div>
    </motion.div>
  );
}

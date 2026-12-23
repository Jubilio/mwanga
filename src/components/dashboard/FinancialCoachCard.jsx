import { ui, useUiLanguage } from '../../utils/uiTranslation';
import { useNavigate } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';

const PAGE_MAP = {
  emergency_liquidity: '/transacoes',
  severe_overbudget: '/orcamento',
  debt_pressure: '/dividas',
  housing_pending: '/habitacao',
  budget_leaks: '/orcamento',
  goal_accelerator: '/metas',
  unread_alerts: '/insights',
  stability_celebration: '/patrimonio',
  generic_maintenance: '/insights',
};

export default function FinancialCoachCard({ coach, loading, error, onRefresh }) {
  useUiLanguage();
  const navigate = useNavigate();

  const handleAction = () => {
    if (!coach) return;
    const page = PAGE_MAP[coach.priority?.id] || '/insights';
    navigate(page);
  };

  return (
    <section aria-labelledby="coach-title" className="glass-card p-6">
      <div className="flex items-center justify-between gap-2">
        <h2 id="coach-title" className="text-base font-bold text-[var(--color-text)]">{ui("O que a Binth viu nas tuas contas")}</h2>
        <button
          type="button"
          onClick={onRefresh}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--color-muted)]"
          disabled={loading}
          aria-label={ui("Atualizar análise")}
        >
          <RefreshCw size={16} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {loading ? (
        <div aria-busy="true" className="mt-4 space-y-4">
          <div className="h-4 w-full rounded bg-black/5 dark:bg-white/10" />
          <div className="h-4 w-3/4 rounded bg-black/5 dark:bg-white/10" />
        </div>
      ) : error ? (
        <div className="mt-4">
          <p className="text-sm text-[var(--color-muted)]">{error}</p>
          <button type="button" onClick={onRefresh} className="btn btn-secondary mt-4">{ui("Tentar novamente")}</button>
        </div>
      ) : (
        <>
          <p className="mt-2 text-sm text-[var(--color-muted)]">
            {coach.priority?.reason || ui("Ainda não há nada urgente. Continua a registar os movimentos e a Binth avisa-te quando algo mudar.")}
          </p>
          {/* The gold rule is the "light" of the brand: it marks the one thing to do next. */}
          <div className="mt-4 border-l-2 border-gold pl-4">
            <p className="text-xs text-[var(--color-muted)]">{ui("Primeiro passo")}</p>
            <p className="mt-1 text-base font-bold text-[var(--color-text)]">
              {coach.priority?.priority || ui("Manter os registos em dia")}
            </p>
            <p className="mt-1 text-sm text-[var(--color-muted)]">
              {coach.priority?.nextAction || ui("Garantir que todas as pequenas transações do dia estão registadas.")}
            </p>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <button type="button" onClick={handleAction} className="btn btn-secondary">{ui("Ver plano detalhado")}</button>
            <button type="button" onClick={() => navigate('/insights')} className="min-h-12 px-4 text-sm font-bold text-[var(--color-text)] underline underline-offset-4">
              {ui("Falar com a Binth")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

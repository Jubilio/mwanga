import { uiLocale } from '../utils/uiTranslation';
import { Plus, ArrowUpRight, ChevronRight, Coins, MessageSquare } from 'lucide-react';
import { motion } from 'framer-motion';
import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import BalanceTrendChart from '../components/BalanceTrendChart';
import { useFinance } from '../hooks/useFinance';
import {
  calcFinancialScore,
  calcMonthlyTotals,
  fmt,
  getFinancialMonthKey
} from '../utils/calculations';

// Sub-components
import JourneySummary from '../components/journey/JourneySummary';
import FirstStepsCard from '../components/dashboard/FirstStepsCard';
import TodayCard from '../components/dashboard/TodayCard';
import FeesCard from '../components/dashboard/FeesCard';
import CheckMonthCard from '../components/dashboard/CheckMonthCard';
import DataLoadErrorBanner from '../components/dashboard/DataLoadErrorBanner';
import TrialBanner from '../components/dashboard/TrialBanner';
import DashboardHero from '../components/dashboard/DashboardHero';
import DashboardQuickActions from '../components/dashboard/DashboardQuickActions';
import { HealthCard, AccountsCard, StewardshipCard } from '../components/dashboard/DashboardCards';
import FinancialCoachCard from '../components/dashboard/FinancialCoachCard';
import DashboardTransactions from '../components/dashboard/DashboardTransactions';
import { useStewardship } from '../hooks/useStewardship';
import { useBinthPriority } from '../hooks/useBinthPriority';
import { usePageAnimation } from '../hooks/useMwangaAnimations';

const MotionDiv = motion.div;

export default function Dashboard() {
  const { state, reloadData } = useFinance();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [showBalance, setShowBalance] = useState(() => localStorage.getItem('mwanga-show-balance') !== 'false');
  const [isRefreshing, setIsRefreshing] = useState(false);

  // IA State
  const { coach, loading: binthLoading, error: binthError, refetch: refetchBinth } = useBinthPriority();

  // ── GSAP: Animação de entrada suave ao carregar o dashboard ───────────────
  usePageAnimation('.dashboard-gsap-root');

  const toggleBalance = () => {
    const newState = !showBalance;
    setShowBalance(newState);
    localStorage.setItem('mwanga-show-balance', newState.toString());
  };

  const currency = state.settings.currency || 'MT';
  const startDay = state.settings.financial_month_start_day || 1;
  const monthKey = getFinancialMonthKey(new Date(), startDay);

  const totals = calcMonthlyTotals(state.transacoes, monthKey, state.rendas, startDay);
  const score = calcFinancialScore(state.transacoes, state.budgets, monthKey, state.rendas, startDay);

  const totalContas = state.contas?.reduce((acc, curr) => acc + Number(curr.current_balance || 0), 0) || 0;
  const cashSetting = Number(state.settings.cash_balance || 0);
  const realBalance = totalContas + cashSetting;
  const pendingHousing = state.rendas.filter(r => r.estado === 'pendente').length;
  const pendingDebts = state.dividas.filter(d => Number(d.remaining_amount || 0) > 0).length;
  const pending = pendingDebts > 0
    ? { label: t('dashboard.pending_debts', { count: pendingDebts }), to: '/dividas' }
    : pendingHousing > 0 ? { label: t('dashboard.pending_housing', { count: pendingHousing }), to: '/habitacao' } : null;

  const latestTransactions = useMemo(() =>
    [...state.transacoes]
      .sort((a, b) => `${b.data || ''}`.localeCompare(`${a.data || ''}`) || Number(b.id || 0) - Number(a.id || 0))
      .slice(0, 5),
    [state.transacoes]
  );

  const maxContaBalance = useMemo(
    () => Math.max(...(state.contas?.map(c => Number(c.current_balance || 0)) ?? [0]), 1),
    [state.contas]
  );

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return t('dashboard.greeting.morning');
    if (hour < 18) return t('dashboard.greeting.afternoon');
    return t('dashboard.greeting.evening');
  }, [t]);

  const scoreColor = score > 70 ? 'text-leaf dark:text-leaf-light' : score > 40 ? 'text-gold dark:text-gold-light' : 'text-coral';
  const scoreLabel = score > 70 ? t('dashboard.health.excellent') : score > 40 ? t('dashboard.health.moderate') : t('dashboard.health.attention');

  // Atalhos do Início: só o que se faz todos os dias. Metas, orçamento e dívidas estão em Planear.
  const quickActions = [
    { icon: Plus, label: t('nav.expense'),
      onClick: () => navigate('/transacoes', { state: { openModal: true, tipo: 'despesa' } }) },
    { icon: ArrowUpRight, label: t('nav.income'),
      onClick: () => navigate('/transacoes', { state: { openModal: true, tipo: 'receita' } }) },
    { icon: MessageSquare, label: t('nav.sms_short'),
      onClick: () => navigate('/sms-import') },
    { icon: Coins, label: t('nav.xitique'),
      onClick: () => navigate('/xitique') },
  ];

  const formattedBalance = useMemo(() => {
    // fmt() writes "1.234,56" in Portuguese and "1,234.56" in English. Splitting on a fixed
    // comma showed "0.00,00" and "1,234.56,00" in English.
    const raw = fmt(realBalance, '').trim();
    const separator = uiLocale().startsWith('en') ? '.' : ',';
    const cut = raw.lastIndexOf(separator);
    return {
      integer: (cut >= 0 ? raw.slice(0, cut) : raw) || '0',
      decimal: (cut >= 0 ? raw.slice(cut + 1) : '') || '00',
      separator,
    };
  }, [realBalance]);

  const trendData = useMemo(() => {
    const months = {};
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = d.toLocaleString(uiLocale(), { month: 'short' }).replace('.', '');
      months[key] = { name: key, total: 0, rawDate: d };
    }
    state.transacoes.forEach(t => {
      const tDate = new Date(t.data);
      const key = tDate.toLocaleString(uiLocale(), { month: 'short' }).replace('.', '');
      if (months[key]) {
        if (t.tipo === 'receita') months[key].total += Number(t.valor);
        else months[key].total -= Number(t.valor);
      }
    });
    return Object.values(months);
  }, [state.transacoes]);

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try { 
      await Promise.all([reloadData(), refetchBinth()]); 
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const containerVariants = {
    hidden: { opacity: 0 },
    show: { opacity: 1, transition: { staggerChildren: 0.1 } }
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 20 },
    show: { opacity: 1, y: 0 }
  };

  const { stats, badges } = useStewardship();

  return (
    <MotionDiv 
      initial="hidden"
      animate="show"
      variants={containerVariants}
      className="flex flex-col gap-6 dashboard-gsap-root"
    >
      <DashboardHero 
        greeting={greeting}
        firstName={`${state.user?.name || ''}`.trim().split(/\s+/)[0]}
        startDay={startDay}
        handleRefresh={handleRefresh}
        isRefreshing={isRefreshing}
        t={t}
        showBalance={showBalance}
        toggleBalance={toggleBalance}
        formattedBalance={formattedBalance}
        currency={currency}
        totals={totals}
        state={state}
        itemVariants={itemVariants}
      />

      <DataLoadErrorBanner />

      <TrialBanner />

      <DashboardQuickActions quickActions={quickActions} itemVariants={itemVariants} />

      {!state.loadError && <FirstStepsCard />}

      {pending && (
        <button
          type="button"
          onClick={() => navigate(pending.to)}
          className="glass-card min-h-12 px-6 py-4 text-left text-sm font-bold text-[var(--color-text)]"
          // Inline flex: the unlayered .glass-card and button rules beat Tailwind's layout utilities.
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
        >
          {pending.label}
          <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-[var(--color-muted)]" />
        </button>
      )}

      {!state.loadError && (
        <MotionDiv variants={itemVariants}>
          <TodayCard hidden={!showBalance} />
        </MotionDiv>
      )}

      <DashboardTransactions
        latestTransactions={latestTransactions}
        navigate={navigate}
        showBalance={showBalance}
        currency={currency}
        itemVariants={itemVariants}
      />

      {!state.loadError && <CheckMonthCard hidden={!showBalance} startDay={startDay} currency={currency} />}
      {!state.loadError && <FeesCard hidden={!showBalance} />}

      <MotionDiv variants={itemVariants}>
        <FinancialCoachCard coach={coach} loading={binthLoading} error={binthError} onRefresh={refetchBinth} />
      </MotionDiv>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <AccountsCard
          navigate={navigate}
          state={state}
          showBalance={showBalance}
          currency={currency}
          maxContaBalance={maxContaBalance}
          totalContas={totalContas}
          itemVariants={itemVariants}
        />
        <MotionDiv variants={itemVariants}>
          <BalanceTrendChart data={trendData} currency={currency} />
        </MotionDiv>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <HealthCard navigate={navigate} score={score} scoreColor={scoreColor} scoreLabel={scoreLabel} itemVariants={itemVariants} t={t} />
        <StewardshipCard navigate={navigate} stats={stats} badges={badges} itemVariants={itemVariants} />
      </div>

      <JourneySummary />
    </MotionDiv>
  );
}

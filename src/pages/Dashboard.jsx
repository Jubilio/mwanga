import { uiLocale } from '../utils/uiTranslation';
import { Plus, ArrowUpRight, Coins, Target, MessageSquare, PieChart, CreditCard, Brain } from 'lucide-react';
import { motion } from 'framer-motion';
import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import BinthContextual from '../components/BinthContextual';
import BalanceTrendChart from '../components/BalanceTrendChart';
import { useFinance } from '../hooks/useFinance';
import {
  calcFinancialScore,
  calcMonthlyTotals,
  calcSavingsRate,
  fmt,
  getFinancialMonthKey
} from '../utils/calculations';

// Sub-components
import JourneySummary from '../components/journey/JourneySummary';
import FirstStepsCard from '../components/dashboard/FirstStepsCard';
import TodayCard from '../components/dashboard/TodayCard';
import FeesCard from '../components/dashboard/FeesCard';
import DataLoadErrorBanner from '../components/dashboard/DataLoadErrorBanner';
import TrialBanner from '../components/dashboard/TrialBanner';
import DashboardHero from '../components/dashboard/DashboardHero';
import DashboardQuickActions from '../components/dashboard/DashboardQuickActions';
import { HealthCard, AlertsCard, AccountsCard, CashFlowCard, StewardshipCard } from '../components/dashboard/DashboardCards';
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
  const savingsRate = calcSavingsRate(totals.totalIncome, totals.totalExpenses);

  const totalContas = state.contas?.reduce((acc, curr) => acc + Number(curr.current_balance || 0), 0) || 0;
  const cashSetting = Number(state.settings.cash_balance || 0);
  const realBalance = totalContas + cashSetting;
  const pendingHousing = state.rendas.filter(r => r.estado === 'pendente').length;
  const pendingDebts = state.dividas.filter(d => Number(d.remaining_amount || 0) > 0).length;
  const totalAlerts = pendingDebts + pendingHousing;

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

  // Atalhos do Início: as tarefas do dia a dia, sem abrir menus.
  const quickActions = [
    { icon: Plus, label: t('nav.expense'), gradient: 'from-coral to-coral-light', shadow: 'shadow-coral/20',
      onClick: () => navigate('/transacoes', { state: { openModal: true, tipo: 'despesa' } }) },
    { icon: ArrowUpRight, label: t('nav.income'), gradient: 'from-leaf to-leaf-light', shadow: 'shadow-leaf/20',
      onClick: () => navigate('/transacoes', { state: { openModal: true, tipo: 'receita' } }) },
    { icon: MessageSquare, label: t('nav.sms_short'), gradient: 'from-ocean to-sky', shadow: 'shadow-ocean/20',
      onClick: () => navigate('/sms-import') },
    { icon: Coins, label: t('nav.xitique'), gradient: 'from-gold to-gold-light', shadow: 'shadow-gold/20',
      onClick: () => navigate('/xitique') },
    { icon: Target, label: t('nav.goals'), gradient: 'from-sky to-ocean', shadow: 'shadow-ocean/20',
      onClick: () => navigate('/metas') },
    { icon: PieChart, label: t('nav.budget'), gradient: 'from-leaf-light to-sky', shadow: 'shadow-sky/20',
      onClick: () => navigate('/orcamento') },
    { icon: CreditCard, label: t('nav.debts'), gradient: 'from-coral-light to-gold', shadow: 'shadow-coral/20',
      onClick: () => navigate('/dividas') },
    { icon: Brain, label: t('nav.ask_binth'), gradient: 'from-gold-deep to-ocean', shadow: 'shadow-ocean/20',
      onClick: () => navigate('/insights') },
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

      <DashboardQuickActions 
        quickActions={quickActions} 
        itemVariants={itemVariants} 
      />

      {!state.loadError && (
        <MotionDiv variants={itemVariants}>
          <TodayCard hidden={!showBalance} />
        </MotionDiv>
      )}

      {!state.loadError && <FeesCard hidden={!showBalance} />}

      {!state.loadError && <FirstStepsCard />}

      <JourneySummary />

      <MotionDiv variants={itemVariants}>
        <FinancialCoachCard 
          coach={coach} 
          loading={binthLoading} 
          error={binthError} 
          onRefresh={refetchBinth} 
        />
      </MotionDiv>

      {/* Harness Design: Dynamic Layout Engine */}
      {(() => {
        const priorityId = coach?.priority?.id;
        const isCritical = ['emergency_liquidity', 'severe_overbudget', 'debt_pressure', 'housing_pending'].includes(priorityId);
        const isGrowth = ['goal_accelerator', 'stability_celebration'].includes(priorityId);

        if (isCritical) {
          return (
            <>
              {/* Critical State: Alerts & Cash Flow taking precedence */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <AlertsCard 
                  navigate={navigate}
                  totalAlerts={totalAlerts}
                  pendingDebts={pendingDebts}
                  pendingHousing={pendingHousing}
                  itemVariants={itemVariants}
                />
                <CashFlowCard 
                  navigate={navigate}
                  totals={totals}
                  showBalance={showBalance}
                  currency={currency}
                  savingsRate={savingsRate}
                  itemVariants={itemVariants}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <HealthCard 
                  navigate={navigate}
                  score={score}
                  scoreColor={scoreColor}
                  scoreLabel={scoreLabel}
                  itemVariants={itemVariants}
                  t={t}
                />
                <AccountsCard 
                  navigate={navigate}
                  state={state}
                  showBalance={showBalance}
                  currency={currency}
                  maxContaBalance={maxContaBalance}
                  totalContas={totalContas}
                  itemVariants={itemVariants}
                />
                <StewardshipCard
                  navigate={navigate}
                  stats={stats}
                  badges={badges}
                  itemVariants={itemVariants}
                />
              </div>

              <MotionDiv variants={itemVariants}>
                <BalanceTrendChart data={trendData} currency={currency} />
              </MotionDiv>
            </>
          );
        }

        if (isGrowth) {
          return (
            <>
              {/* Growth State: Gamification (Stewardship) & Health prioritized */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <HealthCard 
                  navigate={navigate}
                  score={score}
                  scoreColor={scoreColor}
                  scoreLabel={scoreLabel}
                  itemVariants={itemVariants}
                  t={t}
                />
                <div className="lg:col-span-2 relative">
                   <div className="absolute -inset-1 rounded-3xl bg-gradient-to-r from-gold to-leaf opacity-20 blur-md pointer-events-none"></div>
                   <StewardshipCard
                     navigate={navigate}
                     stats={stats}
                     badges={badges}
                     itemVariants={itemVariants}
                   />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <AccountsCard 
                  navigate={navigate}
                  state={state}
                  showBalance={showBalance}
                  currency={currency}
                  maxContaBalance={maxContaBalance}
                  totalContas={totalContas}
                  itemVariants={itemVariants}
                />
                <AlertsCard 
                  navigate={navigate}
                  totalAlerts={totalAlerts}
                  pendingDebts={pendingDebts}
                  pendingHousing={pendingHousing}
                  itemVariants={itemVariants}
                />
                <CashFlowCard 
                  navigate={navigate}
                  totals={totals}
                  showBalance={showBalance}
                  currency={currency}
                  savingsRate={savingsRate}
                  itemVariants={itemVariants}
                />
              </div>

              <MotionDiv variants={itemVariants}>
                <BalanceTrendChart data={trendData} currency={currency} />
              </MotionDiv>
            </>
          );
        }

        // Default State (Maintenance / Neutral)
        return (
          <>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <HealthCard 
                navigate={navigate}
                score={score}
                scoreColor={scoreColor}
                scoreLabel={scoreLabel}
                itemVariants={itemVariants}
                t={t}
              />
              <StewardshipCard
                navigate={navigate}
                stats={stats}
                badges={badges}
                itemVariants={itemVariants}
              />
              <AlertsCard 
                navigate={navigate}
                totalAlerts={totalAlerts}
                pendingDebts={pendingDebts}
                pendingHousing={pendingHousing}
                itemVariants={itemVariants}
              />
            </div>

            <MotionDiv variants={itemVariants}>
              <BalanceTrendChart data={trendData} currency={currency} />
            </MotionDiv>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <AccountsCard 
                navigate={navigate}
                state={state}
                showBalance={showBalance}
                currency={currency}
                maxContaBalance={maxContaBalance}
                totalContas={totalContas}
                itemVariants={itemVariants}
              />
              <CashFlowCard 
                navigate={navigate}
                totals={totals}
                showBalance={showBalance}
                currency={currency}
                savingsRate={savingsRate}
                itemVariants={itemVariants}
              />
            </div>
          </>
        );
      })()}

      <MotionDiv variants={itemVariants}>
         <BinthContextual page="dashboard" />
      </MotionDiv>

      <DashboardTransactions 
        latestTransactions={latestTransactions}
        navigate={navigate}
        showBalance={showBalance}
        currency={currency}
        itemVariants={itemVariants}
        t={t}
      />
    </MotionDiv>
  );
}

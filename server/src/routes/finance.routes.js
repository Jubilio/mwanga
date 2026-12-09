const aiSettings = require('../controllers/aiSettings.controller');
const express = require('express');
const { getTransactions, createTransaction, deleteTransaction, updateTransaction } = require('../controllers/transaction.controller');
const { getBudgets, upsertBudget, deleteBudget } = require('../controllers/budget.controller');
const { getGoals, createGoal, updateGoalProgress, deleteGoal } = require('../controllers/goal.controller');
const { getRentals, createRental, deleteRental } = require('../controllers/rental.controller');
const { getAssets, createAsset, deleteAsset, getLiabilities, createLiability, deleteLiability } = require('../controllers/patrimony.controller');
const { getXitiques, createXitique, deleteXitique, payContribution, receiveFunds } = require('../controllers/xitique.controller');
const { getSettings, upsertSetting, updateHousehold, startTrial } = require('../controllers/settings.controller');
const { getOverview: getInsights } = require('../controllers/insights.controller');
const { getDebts, addDebt, deleteDebt, addPayment, updateDebt } = require('../controllers/debt.controller');
const { getAccounts, addAccount, updateAccountBalance, deleteAccount } = require('../controllers/account.controller');
const { chat: binthChat, getScore: binthScore, getPageInsight, getPriority, proposalOutcome } = require('../controllers/binth.controller');
const { getDashboardSummary } = require('../controllers/dashboard.controller');
const auth = require('../middleware/auth.middleware');
const { idempotency } = require('../middleware/idempotency.middleware');
const { invalidateTransactionsCache } = require('../utils/transactionsCache');
const vslaRoutes = require('./vsla.routes');

const realityReview = require('../controllers/realityReview.controller');
const advisorCtl = require('../controllers/advisor.controller');
const router = express.Router();

router.use((req, res, next) => auth.authenticate(req, res, next));
// Writes that carry an Idempotency-Key are saved at most once.
router.use(idempotency());

// Goals, debts, xitique, rentals and accounts also write transactions. Any successful
// write here makes the cached transaction list stale, so it is invalidated once the
// response is sent (cheap: one Redis INCR), instead of in every service.
router.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.on('finish', () => {
      if (res.statusCode < 400) invalidateTransactionsCache(req.user?.householdId);
    });
  }
  next();
});

// Binth as an advisor (alerts, plans, memory, reminders)
router.get('/advisor/today', advisorCtl.today);
router.get('/advisor/plan', advisorCtl.plan);
router.get('/advisor/weekly', advisorCtl.weekly);
router.get('/advisor/cycle-comparison', advisorCtl.cycleComparison);
router.get('/advisor/month-close', advisorCtl.monthClose);
router.get('/advisor/settings', advisorCtl.getSettings);
router.put('/advisor/settings', advisorCtl.updateSettings);
router.get('/advisor/memory', advisorCtl.listMemory);
router.post('/advisor/memory', advisorCtl.addMemory);
router.delete('/advisor/memory', advisorCtl.clearMemory);
router.delete('/advisor/memory/:id', advisorCtl.deleteMemory);
router.get('/advisor/plans', advisorCtl.listPlans);
router.post('/advisor/plans', advisorCtl.createPlan);
router.delete('/advisor/plans/:id', advisorCtl.archivePlan);
router.get('/advisor/reminders', advisorCtl.listReminders);
router.post('/advisor/reminders', advisorCtl.createReminder);
router.delete('/advisor/reminders/:id', advisorCtl.deleteReminder);

router.get('/reality-review', realityReview.get);
router.post('/reality-review/visit', realityReview.visit);
router.patch('/reality-review', realityReview.change);
router.post('/reality-review/adjustments', realityReview.reconcile);
router.post('/reality-review/reset', realityReview.reset);

// Dashboard Agregado — 1 chamada substitui 13 chamadas paralelas do frontend
// Cache de 30s no Redis. Invalida automaticamente após mutações.
router.get('/dashboard-summary', getDashboardSummary);

// VSLA (Community)
router.use('/vsla', vslaRoutes);

// Transactions
router.get('/transactions', getTransactions);
router.post('/transactions', createTransaction);
router.put('/transactions/:id', updateTransaction);
router.delete('/transactions/:id', deleteTransaction);

// Budgets
router.get('/budgets', getBudgets);
router.post('/budgets', upsertBudget);
router.delete('/budgets/:id', deleteBudget);

// Goals
router.get('/goals', getGoals);
router.post('/goals', createGoal);
router.put('/goals/:id', updateGoalProgress);
router.delete('/goals/:id', deleteGoal);

// Rentals
router.get('/rentals', getRentals);
router.post('/rentals', createRental);
router.delete('/rentals/:id', deleteRental);

// Patrimony (Assets & Liabilities)
router.get('/assets', getAssets);
router.post('/assets', createAsset);
router.delete('/assets/:id', deleteAsset);
router.get('/liabilities', getLiabilities);
router.post('/liabilities', createLiability);
router.delete('/liabilities/:id', deleteLiability);

// Xitiques
router.get('/xitiques', getXitiques);
router.post('/xitiques', createXitique);
router.post('/xitiques/pay/:contributionId', payContribution);
router.post('/xitiques/receive/:receiptId', receiveFunds);
router.delete('/xitiques/:id', deleteXitique);

// Insights
router.get('/insights', getInsights);

// Settings & Household
router.get('/settings/ai', aiSettings.get);
router.put('/settings/ai', aiSettings.save);
router.post('/settings/ai/test', aiSettings.test);
router.delete('/settings/ai', aiSettings.remove);
router.post('/settings/ai/openrouter/start', aiSettings.startOpenRouter);
router.get('/settings', getSettings);
router.post('/settings', upsertSetting);
router.post('/settings/trial', startTrial);
router.put('/households', updateHousehold);

// Debts
router.get('/debts', getDebts);
router.post('/debts', addDebt);
router.put('/debts/:id', updateDebt);
router.delete('/debts/:id', deleteDebt);
router.post('/debts/:id/pay', addPayment);

// Accounts
router.get('/accounts', getAccounts);
router.post('/accounts', addAccount);
router.put('/accounts/:id/balance', updateAccountBalance);
router.delete('/accounts/:id', deleteAccount);

// Binth AI
router.post('/binth/chat', binthChat);
router.get('/binth/score', binthScore);
router.get('/binth/insights/:page', getPageInsight);
router.get('/binth/priority', getPriority);
router.post('/binth/calls/:id/outcome', proposalOutcome);

module.exports = router;

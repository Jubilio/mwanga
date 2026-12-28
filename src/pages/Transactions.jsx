import { ui, useUiLanguage } from '../utils/uiTranslation';
import { useState, useEffect, useRef } from 'react';
import { Link, useOutletContext, useLocation, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useFinance } from '../hooks/useFinance';
import { Search } from 'lucide-react';
import { fmt, exportToCSV, isBalanceAdjustment } from '../utils/calculations';
import { motion } from 'framer-motion';
import { MAIN_CATEGORIES, normalizeCategory } from '../utils/categories';
import { usePageAnimation } from '../hooks/useMwangaAnimations';
import { useRevealOnOpen } from '../hooks/useRevealOnOpen';
import { useCategorySuggester, reportCategorySuggestion } from '../hooks/useCategorySuggester';
import { apiCall, mapTransaction } from '../services/finance.service';

// Sub-components
import TransactionsHeader from '../components/transactions/TransactionsHeader';
import SmartScanModal from '../components/transactions/SmartScanModal';
import TransactionsForm from '../components/transactions/TransactionsForm';
import TransactionsList from '../components/transactions/TransactionsList';
import MagicPasteModal from '../components/transactions/MagicPasteModal';
import ConfirmModal from '../components/ConfirmModal';
import AutoAllocateModal from '../components/transactions/AutoAllocateModal';

const CATEGORIES = MAIN_CATEGORIES.map(key => ({ id: key, key }));

export default function Transactions() {
  useUiLanguage();
  usePageAnimation('.transactions-gsap-root');
  
  const { state, dispatch } = useFinance();
  const { t } = useTranslation();
  const currency = state.settings.currency || 'MT';
  const { showToast } = useOutletContext();
  const [showBalance] = useState(() => localStorage.getItem('mwanga-show-balance') !== 'false');
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const formRef = useRef(null);
  const [isScanOpen, setIsScanOpen] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isMagicPasteOpen, setIsMagicPasteOpen] = useState(false);
  const [magicText, setMagicText] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState({ isOpen: false, id: null });
  const [allocationPrompt, setAllocationPrompt] = useState({ isOpen: false, amount: 0 });

  const TYPES = [
    { value: 'receita', label: t('transactions.types.receita') },
    { value: 'despesa', label: t('transactions.types.despesa') },
    { value: 'renda', label: t('transactions.types.renda') },
    { value: 'poupanca', label: t('transactions.types.poupanca') },
    // Imported from agent/ATM SMS: money moved to cash, not counted as spending.
    { value: 'levantamento', label: t('transactions.types.levantamento') },
  ];

  const today = new Date().toISOString().split('T')[0];
  const location = useLocation();
  const [params] = useSearchParams();
  const cycleCategory = params.get('cycleCategory');
  const cycleFrom = params.get('cycleFrom');
  const cycleThrough = params.get('cycleThrough');
  const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
  const hasCycleFilter = cycleCategory && dayPattern.test(cycleFrom) && dayPattern.test(cycleThrough) && cycleFrom <= cycleThrough;
  const cycleRangeKey = hasCycleFilter ? `${state.user?.id}:${cycleFrom}:${cycleThrough}` : null;
  const [cycleRange, setCycleRange] = useState(null);
  const knownTransactions = state.transacoes;
  useEffect(() => {
    if (!cycleRangeKey) return;
    let active = true;
    async function fetchRange() {
      const transactions = [];
      const limit = 200;
      for (let page = 1; active; page += 1) {
        const query = new URLSearchParams({ startDate: cycleFrom, endDate: cycleThrough, limit, page });
        const rows = await apiCall(`transactions?${query}`);
        transactions.push(...rows.map(mapTransaction));
        if (rows.length < limit) {
          if (active) setCycleRange({ key: cycleRangeKey, source: knownTransactions, transactions });
          return;
        }
      }
    }
    fetchRange().catch(() => {
      if (active) setCycleRange({ key: cycleRangeKey, source: knownTransactions, error: true });
    });
    return () => { active = false; };
  }, [cycleRangeKey, cycleFrom, cycleThrough, knownTransactions]);
  const activeRange = cycleRangeKey && cycleRange?.key === cycleRangeKey && cycleRange.source === knownTransactions
    ? cycleRange : null;
  const [form, setForm] = useState({
    data: today, 
    tipo: 'despesa', 
    desc: '', 
    valor: '', 
    cat: 'food', 
    nota: '', 
    account_id: state.settings.default_expense_account_id || ''
  });

  // Show the form when it opens, even if the user tapped "edit" far down the list.
  useRevealOnOpen(formRef, isFormOpen, editingId);

  // Category learned from this household's own history. It pre-fills the
  // category while the person types, until they pick one themselves.
  const suggestCategory = useCategorySuggester(state.transacoes);
  const [catTouched, setCatTouched] = useState(false);
  const [catSuggestion, setCatSuggestion] = useState(null);

  function handleDescChange(desc) {
    const suggestion = !editingId && !catTouched ? suggestCategory(desc, form.tipo) : null;
    setCatSuggestion(suggestion);
    setForm({ ...form, desc, ...(suggestion ? { cat: suggestion.category } : {}) });
  }

  function handleCategoryChange(cat) {
    setCatTouched(true);
    setForm({ ...form, cat });
  }

  useEffect(() => {
    if (location.state?.openModal) {
      setIsFormOpen(true);
      if (location.state.tipo) {
        const type = location.state.tipo;
        const defaultAcc = type === 'receita' 
          ? state.settings.default_income_account_id 
          : state.settings.default_expense_account_id;
          
        setForm(f => ({ 
          ...f, 
          tipo: type,
          cat: type === 'receita' ? 'salary' : 'food',
          account_id: defaultAcc || ''
        }));
      }
    }
  }, [location.state, state.settings]);

  function handleSubmit(e) {
    e.preventDefault();
    if (!form.desc || !form.valor) {
      showToast(t('transactions.toast_fill_desc'));
      return;
    }
    if (editingId) {
      dispatch({
        type: 'UPDATE_TRANSACTION',
        payload: { ...form, id: editingId, valor: parseFloat(form.valor), account_id: form.account_id || null },
      });
      setEditingId(null);
      showToast(t('transactions.toast_updated') || ui("Transação actualizada"));
    } else {
      dispatch({
        type: 'ADD_TRANSACTION',
        payload: { ...form, valor: parseFloat(form.valor), account_id: form.account_id || null },
      });
      // Measures how often suggestions are kept or corrected (no description is sent).
      reportCategorySuggestion(catSuggestion, form.cat, 'manual');
      showToast(t('transactions.toast_added'));
      
      if (form.tipo === 'receita' && form.cat === 'salary' && parseFloat(form.valor) > 0) {
        setAllocationPrompt({ isOpen: true, amount: parseFloat(form.valor) });
      }
    }
    setForm({ ...form, desc: '', valor: '', nota: '', account_id: '' });
    setCatTouched(false);
    setCatSuggestion(null);
    setIsFormOpen(false);
  }

  function handleAllocateSavings(savingsAmount) {
    dispatch({
      type: 'ADD_TRANSACTION',
      payload: { 
        id: `auto-${Date.now()}`,
        data: new Date().toISOString().split('T')[0],
        tipo: 'poupanca', 
        desc: ui("Alocação Automática (20%)"),
        valor: savingsAmount,
        cat: 'savings',
        nota: 'Gerado pela Inteligência Nexo (Regra 50/30/20)',
        account_id: state.settings.default_expense_account_id || null
      },
    });
    showToast(ui("Poupança alocada com sucesso!"));
    setAllocationPrompt({ isOpen: false, amount: 0 });
  }

  function handleEdit(tr) {
    setEditingId(tr.id);
    setForm({
      data: tr.data,
      tipo: tr.tipo,
      desc: tr.desc,
      valor: tr.valor,
      cat: tr.cat,
      nota: tr.nota || '',
      account_id: tr.account_id || ''
    });
    setIsFormOpen(true);
  }

  function handleDelete(id) {
    setDeleteConfirm({ isOpen: true, id });
  }

  function confirmDelete() {
    if (deleteConfirm.id) {
      dispatch({ type: 'DELETE_TRANSACTION', payload: deleteConfirm.id });
      showToast(t('transactions.toast_removed'));
    }
    setDeleteConfirm({ isOpen: false, id: null });
  }

  const filtered = (activeRange?.transactions || knownTransactions || [])
    .filter(tr => {
      if (!hasCycleFilter) return true;
      const date = String(tr.data).slice(0, 10);
      return ['despesa', 'renda'].includes(tr.tipo) && date >= cycleFrom && date <= cycleThrough
        && normalizeCategory(tr.cat?.trim()) === cycleCategory;
    })
    .filter(t => filterType === 'all' || t.tipo === filterType)
    .filter(tr =>
      (tr.desc || '').toLowerCase().includes(search.toLowerCase()) ||
      (tr.cat || '').toLowerCase().includes(search.toLowerCase())
    )
    .sort((a, b) => new Date(b.data) - new Date(a.data));

  const totals = filtered.reduce((acc, curr) => {
    const val = Number(curr.valor || 0);
    if (isBalanceAdjustment(curr)) return acc;
    if (curr.tipo === 'receita') acc.in += val;
    else if (curr.tipo === 'despesa' || curr.tipo === 'renda') acc.out += val;
    else if (curr.tipo === 'poupanca') acc.sav += val;
    return acc;
  }, { in: 0, out: 0, sav: 0 });

  const balance = totals.in - totals.out;

  return (
    <div className="flex flex-col gap-6 transactions-gsap-root">
      
      <TransactionsHeader 
        t={t}
        filteredCount={filtered.length}
        isFormOpen={isFormOpen}
        setIsFormOpen={setIsFormOpen}
        editingId={editingId}
        setEditingId={setEditingId}
        setForm={setForm}
        form={form}
        showBalance={showBalance}
        totals={totals}
        currency={currency}
        balance={balance}
        setIsScanOpen={setIsScanOpen}
        exportToCSV={() => exportToCSV(filtered)}
        showToast={showToast}
        state={state}
        filtered={filtered}
      />

      <SmartScanModal 
        isOpen={isScanOpen}
        setIsOpen={setIsScanOpen}
        isScanning={isScanning}
        setIsScanning={setIsScanning}
        showToast={showToast}
      />

      {/* ─── 2. SEARCH & FILTERS ─── */}
      {hasCycleFilter && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[var(--color-text)]">
          <span>
            {t('reports.cycle.movement_filter', {
              category: t(`common.categories.${cycleCategory}`, { defaultValue: cycleCategory }),
              from: cycleFrom, through: cycleThrough,
            })}
          </span>
          <Link to="/transacoes" className="btn btn-secondary">{t('reports.cycle.clear_filter')}</Link>
        </div>
      )}
      {hasCycleFilter && (!activeRange || activeRange.error) && (
        <p role="status" className="text-sm text-[var(--color-muted)]">
          {t(activeRange?.error ? 'reports.cycle.movements_cached' : 'reports.cycle.movements_loading')}
        </p>
      )}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 group">
          <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-600 dark:text-slate-400 group-focus-within:text-ocean transition-colors">
            <Search size={18} />
          </div>
          <input
            type="text"
            className="form-input pl-12 h-11 bg-white/40 dark:bg-white/5 backdrop-blur-md border-transparent focus:bg-white dark:focus:bg-white/10 transition-all shadow-sm rounded-xl"
            placeholder={t('transactions.search_placeholder')}
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <select
            className="form-input h-11 bg-white/40 dark:bg-white/5 backdrop-blur-md border-transparent min-w-[130px] shadow-sm rounded-xl appearance-none text-xs font-bold pl-4 pr-10"
            value={filterType}
            onChange={e => setFilterType(e.target.value)}
          >
            <option className="text-slate-900 bg-white dark:bg-slate-800 dark:text-white" value="all">{t('transactions.all_types')}</option>
            {TYPES.map(t => <option className="text-slate-900 bg-white dark:bg-slate-800 dark:text-white" key={t.value} value={t.value}>{ui(t.label)}</option>)}
          </select>
        </div>
      </div>

      <div ref={formRef} className="scroll-mt-24">
      <TransactionsForm 
        isOpen={isFormOpen}
        handleSubmit={handleSubmit}
        editingId={editingId}
        setIsMagicPasteOpen={setIsMagicPasteOpen}
        form={form}
        setForm={setForm}
        onDescChange={handleDescChange}
        onCategoryChange={handleCategoryChange}
        catSuggestion={catTouched ? null : catSuggestion}
        t={t}
        TYPES={TYPES}
        CATEGORIES={CATEGORIES}
        currency={currency}
        accounts={state.contas || []}
        defaultIncomeAccount={state.settings.default_income_account_id}
        defaultExpenseAccount={state.settings.default_expense_account_id}
      />
      </div>

      <TransactionsList 
        filtered={filtered}
        showBalance={showBalance}
        currency={currency}
        handleEdit={handleEdit}
        handleDelete={handleDelete}
        t={t}
      />

      <MagicPasteModal 
        isOpen={isMagicPasteOpen}
        setIsOpen={setIsMagicPasteOpen}
        magicText={magicText}
        setMagicText={setMagicText}
        form={form}
        setForm={setForm}
        showToast={showToast}
      />

      <ConfirmModal 
        isOpen={deleteConfirm.isOpen}
        title={t('common.confirm_delete')}
        message={ui("Esta acção não pode ser revertida.")}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteConfirm({ isOpen: false, id: null })}
        confirmText={t('debts.yes') || ui("Sim")}
        cancelText={t('debts.no') || ui("Não")}
      />

      <AutoAllocateModal 
        isOpen={allocationPrompt.isOpen}
        onClose={() => setAllocationPrompt({ isOpen: false, amount: 0 })}
        salaryAmount={allocationPrompt.amount}
        onAllocate={handleAllocateSavings}
        currency={currency}
      />
    </div>
  );
}

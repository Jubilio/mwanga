import { ui, useUiLanguage } from '../utils/uiTranslation';
import { useReducer, useEffect, useCallback } from 'react';
import { FinanceContext } from './FinanceContext';
import { db } from '../db/db';
import { normalizeCategory } from '../utils/categories';
import { JOURNEY_SETTING_KEY } from '../utils/financialJourney';
import { useOfflineSync } from './useOfflineSync';

import { 
  FINANCE_API_URL, 
  DEFAULT_SETTINGS,
  normalizeSettings,
  mapTransaction, 
  mapRental, 
  mapGoal, 
  mapAccount, 
  mapXitique, 
  fetchAllData,
  refreshSessionToken,
  apiCall
} from '../services/finance.service';
import { getToken, tokenUserId } from '../utils/authToken';
import { saveWrite } from '../utils/offlineQueue';

const defaultState = {
  transacoes: [],
  rendas: [],
  metas: [],
  budgets: [],
  activos: [],
  passivos: [],
  xitiques: [],
  dividas: [],
  contas: [],
  loanApplications: [],
  loans: [],
  settings: DEFAULT_SETTINGS,
  user: null,
  darkMode: true,
  loading: true,
  loadError: null,
};

function createInitialState(darkMode) {
  return { ...defaultState, darkMode };
}

let fetchPromise = null;
let sessionRefreshed = false;

// Last copy saved on this device, shown when the server cannot be reached.
async function loadCachedData() {
  try {
    const [transacoes, budgets, metas, rendas, settings] = await Promise.all([
      db.transacoes.toArray(), db.budgets.toArray(), db.metas.toArray(), db.rendas.toArray(),
      db.settings.get('current')
    ]);
    const { id: _settingsId, ...cachedSettings } = settings || {};
    // The profile is read separately by loadCachedUser, which checks the account.
    return {
      transacoes, budgets, metas, rendas,
      ...(settings ? { settings: normalizeSettings(cachedSettings) } : {})
    };
  } catch {
    return {};
  }
}

// The profile saved on this device, but only if it belongs to the signed-in account.
async function loadCachedUser() {
  try {
    const profile = await db.settings.get('user_profile');
    if (!profile) return null;
    // The row key is 'user_profile', so the account id is kept as userId.
    const { id: _rowId, userId, ...user } = profile;
    const owner = tokenUserId();
    return owner && userId !== undefined && String(userId) === owner ? { ...user, id: userId } : null;
  } catch {
    return null;
  }
}

async function fetchSessionData(dispatch, { preferredUser = null } = {}) {
  if (fetchPromise) return fetchPromise;

  fetchPromise = (async () => {
    const token = getToken();
    if (!token) {
      dispatch({ type: 'RESET_SESSION' });
      fetchPromise = null;
      return null;
    }

    const headers = { Authorization: `Bearer ${token}` };

    // Show who is signed in straight away, from this device's copy, while the
    // server (often slow to wake up) is still answering.
    if (!preferredUser) {
      const cachedUser = await loadCachedUser();
      if (cachedUser) dispatch({ type: 'SET_USER', payload: cachedUser });
    }

    try {
      const fetched = await fetchAllData(headers, dispatch);
      if (fetched === null) {
        fetchPromise = null;
        return null;
      }

      const { ts, rendas, metas, budgets, assets, liabs, xitiques, settingsResp, user, debts, accounts, loanApplications, loans } = fetched;
      const mergedSettings = normalizeSettings(settingsResp && !Array.isArray(settingsResp) ? settingsResp : {});
      // The summary can come back without the profile (its query failed): ask for it
      // directly, then fall back to this device's copy, instead of showing a stranger.
      let resolvedUser = preferredUser || (user && user.name ? user : null);
      if (!resolvedUser) {
        const me = await apiCall('auth/me').catch(() => null);
        // Keep only what the app shows; /auth/me also carries private fields.
        const meProfile = me && me.name ? { id: me.id, name: me.name, email: me.email, role: me.role } : null;
        resolvedUser = meProfile || (await loadCachedUser()) || user || null;
      }

      dispatch({
        type: 'SET_DATA',
        payload: {
          transacoes: Array.isArray(ts) ? ts.map(mapTransaction) : [],
          rendas: Array.isArray(rendas) ? rendas.map(mapRental) : [],
          metas: Array.isArray(metas) ? metas.map(mapGoal) : [],
          budgets: Array.isArray(budgets) ? budgets.map(b => ({ id: b.id, category: b.category, limit: Number(b.limit_amount || 0) })) : [],
          activos: Array.isArray(assets) ? assets.map(a => ({ id: a.id, name: a.name, type: a.type, value: Number(a.value || 0) })) : [],
          passivos: Array.isArray(liabs) ? liabs.map(l => ({
            id: l.id,
            name: l.name,
            total: Number(l.total_amount || 0),
            restante: Number(l.remaining_amount || 0),
            interestRate: Number(l.interest_rate || 0)
          })) : [],
          xitiques: Array.isArray(xitiques) ? xitiques.map(mapXitique) : [],
          dividas: Array.isArray(debts) ? debts.map(d => ({
            ...d,
            total_amount: Number(d.total_amount || 0),
            remaining_amount: Number(d.remaining_amount || 0),
            payments: d.payments?.map(p => ({ ...p, amount: Number(p.amount || 0) })) || []
          })) : [],
          contas: Array.isArray(accounts) ? accounts.map(mapAccount) : [],
          loanApplications: Array.isArray(loanApplications) ? loanApplications : [],
          loans: Array.isArray(loans) ? loans : [],
          settings: mergedSettings,
          user: resolvedUser,
          loadError: null
        }
      });

      await Promise.all([
        db.transacoes.clear().then(() => db.transacoes.bulkPut(Array.isArray(ts) ? ts.map(mapTransaction) : [])),
        db.budgets.clear().then(() => db.budgets.bulkPut(Array.isArray(budgets) ? budgets.map(b => ({ id: b.id, category: b.category, limit: Number(b.limit_amount || 0) })) : [])),
        db.metas.clear().then(() => db.metas.bulkPut(Array.isArray(metas) ? metas.map(mapGoal) : [])),
        db.rendas.clear().then(() => db.rendas.bulkPut(Array.isArray(rendas) ? rendas.map(mapRental) : [])),
        db.settings.put({ id: 'current', ...mergedSettings }),
        // Spreading the user first keeps the row key: { id: 'user_profile', ...user } used
        // to be overwritten by the account id, so the copy was never found again.
        resolvedUser ? db.settings.put({ ...resolvedUser, id: 'user_profile', userId: resolvedUser.id }) : Promise.resolve()
      ]);

      if (!sessionRefreshed) {
        sessionRefreshed = true;
        refreshSessionToken();
      }

      fetchPromise = null;
      return resolvedUser;
    } catch (err) {
      // Never show demo or empty figures as if they were the household's data.
      console.error('Session load failed, showing the cached copy.', err);
      const cached = await loadCachedData();
      const user = preferredUser || (await loadCachedUser()) || null;
      dispatch({
        type: 'SET_DATA',
        payload: { ...cached, user, loadError: { status: err?.status ?? 0, message: err?.message || String(err) } }
      });
      fetchPromise = null;
      return user;
    }
  })();

  return fetchPromise;
}

function reducer(state, action) {
  switch (action.type) {
    case 'SET_DATA': return { ...state, ...action.payload, loading: false };
    case 'RESET_SESSION': return { ...createInitialState(state.darkMode), loading: false };
    case 'SET_USER': return { ...state, user: action.payload };
    case 'ADD_TRANSACTION': return { ...state, transacoes: [action.payload, ...state.transacoes] };
    case 'DELETE_TRANSACTION': return { ...state, transacoes: state.transacoes.filter(t => t.id !== action.payload) };
    case 'ADD_RENDA': return { ...state, rendas: [action.payload, ...state.rendas] };
    case 'DELETE_RENDA': return { ...state, rendas: state.rendas.filter(r => r.id !== action.payload) };
    case 'ADD_META': return { ...state, metas: [...state.metas, action.payload] };
    case 'UPDATE_META': return { ...state, metas: state.metas.map(m => m.id === action.payload.id ? { ...m, ...action.payload } : m) };
    case 'DELETE_META': return { ...state, metas: state.metas.filter(m => m.id !== action.payload) };
    case 'SET_BUDGET': {
      const idx = state.budgets.findIndex(b => b.category === action.payload.category);
      if (idx >= 0) {
        const up = [...state.budgets];
        up[idx] = { ...up[idx], ...action.payload };
        return { ...state, budgets: up };
      }
      return { ...state, budgets: [...state.budgets, action.payload] };
    }
    // Budgets the server already saved (e.g. from a confirmed Binth monthly plan).
    case 'MERGE_BUDGETS': {
      const byCat = new Map(state.budgets.map(b => [b.category, b]));
      for (const b of action.payload || []) byCat.set(b.category, { ...(byCat.get(b.category) || {}), ...b });
      return { ...state, budgets: [...byCat.values()] };
    }
    case 'DELETE_BUDGET': return { ...state, budgets: state.budgets.filter(b => b.id !== action.payload && b.category !== action.meta?.category) };
    case 'UPDATE_SETTING': return { ...state, settings: { ...state.settings, [action.payload.key]: action.payload.value } };
    case 'JOURNEY_SAVED': return { ...state, settings: { ...state.settings, [JOURNEY_SETTING_KEY]: action.payload } };
    case 'UPDATE_HOUSEHOLD': return { ...state, settings: { ...state.settings, household_name: action.payload.name ?? state.settings.household_name, cash_balance: action.payload.cash_balance ?? state.settings.cash_balance } };
    case 'UPDATE_USER': {
      const { password: _password, currentPassword: _currentPassword, ...publicProfile } = action.payload;
      return { ...state, user: { ...state.user, ...publicProfile } };
    }
    case 'ADD_ASSET': return { ...state, activos: [...state.activos, action.payload] };
    case 'DELETE_ASSET': return { ...state, activos: state.activos.filter(a => a.id !== action.payload) };
    case 'ADD_LIABILITY': return { ...state, passivos: [...state.passivos, action.payload] };
    case 'DELETE_LIABILITY': return { ...state, passivos: state.passivos.filter(p => p.id !== action.payload) };
    case 'ADD_XITIQUE': return { ...state, xitiques: [{ ...action.payload, id: `offline-${Date.now()}`, cycles: [], contributions: [], receipts: [] }, ...state.xitiques] };
    case 'DELETE_XITIQUE': return { ...state, xitiques: state.xitiques.filter(x => x.id !== action.payload) };
    case 'PAY_XITIQUE': return { ...state, xitiques: state.xitiques.map(x => ({ ...x, contributions: x.contributions.map(c => c.id === action.payload.contributionId ? { ...c, paid: true } : c) })) };
    case 'RECEIVE_XITIQUE': return { ...state, xitiques: state.xitiques.map(x => ({ ...x, receipts: x.receipts.map(r => r.id === action.payload.receiptId ? { ...r, received_date: action.payload.date } : r) })) };
    case 'SET_XITIQUES': return { ...state, xitiques: action.payload };
    case 'ADD_DEBT': return { ...state, dividas: [action.payload, ...state.dividas] };
    case 'UPDATE_DEBT': return { ...state, dividas: state.dividas.map(d => d.id === action.payload.id ? { ...d, ...action.payload } : d) };
    case 'DELETE_DEBT': return { ...state, dividas: state.dividas.filter(d => d.id !== action.payload) };
    case 'SET_DEBTS': return { ...state, dividas: action.payload };
    case 'ADD_ACCOUNT': return { ...state, contas: [action.payload, ...state.contas] };
    case 'UPDATE_ACCOUNT_BALANCE': return { ...state, contas: state.contas.map(c => c.id === action.payload.id ? { ...c, current_balance: action.payload.balance } : c) };
    case 'DELETE_ACCOUNT': return { ...state, contas: state.contas.filter(c => c.id !== action.payload) };
    case 'SET_ACCOUNTS':
    case 'SET_CONTAS': return { ...state, contas: action.payload };
    case 'TOGGLE_DARK_MODE': return { ...state, darkMode: !state.darkMode };
    default: return state;
  }
}

export function FinanceProvider({ children }) {
  useUiLanguage();
  const storedDarkMode = localStorage.getItem('mwanga-dark');
  const [state, dispatch] = useReducer(reducer, createInitialState(storedDarkMode === null ? true : storedDarkMode === 'true'));

  useEffect(() => {
    fetchSessionData(dispatch);
  }, []);

  useEffect(() => {
    localStorage.setItem('mwanga-dark', state.darkMode);
    document.documentElement.classList.toggle('dark', state.darkMode);
  }, [state.darkMode]);

  const apiDispatch = async (action) => {
    const { payload, type } = action;

    const refreshDebts = async () => {
      const [d, t, a] = await Promise.all([apiCall('debts'), apiCall('transactions'), apiCall('accounts')]);
      dispatch({ type: 'SET_DATA', payload: { dividas: d, transacoes: t.map(mapTransaction), contas: a.map(mapAccount) } });
    };
    const refreshXitiques = async () => {
      const [x, t, a] = await Promise.all([apiCall('xitiques'), apiCall('transactions'), apiCall('accounts')]);
      dispatch({ type: 'SET_DATA', payload: { xitiques: x.map(mapXitique), transacoes: t.map(mapTransaction), contas: a.map(mapAccount) } });
    };

    // Saves one write; see saveWrite for the outcomes ('saved', 'queued', 'already_done').
    const persistWrite = (queuePayload, { refresh, offline, optimistic = true }) => saveWrite({
      type,
      payload: queuePayload,
      requestId: action.requestId || undefined,
      apiCall,
      refresh,
      onQueued: async () => {
        if (offline) { try { await offline(); } catch { /* local cache only */ } }
        if (optimistic) dispatch({ type, payload });
      },
      // Saved on the server; show it now and let the next reload bring the rest.
      onRefreshFailed: () => { if (optimistic) dispatch({ type, payload }); },
    });

    // Budget keeps its existing optimistic flow. Profile and settings are committed
    // locally only after the server confirms success. Passwords never enter state.
    if (['SET_BUDGET'].includes(type)) {
      dispatch(action);
    }

    switch (type) {
      case 'REFRESH_REALITY': {
        const [accounts, settings] = await Promise.all([apiCall('accounts'), apiCall('settings')]);
        const confirmed = normalizeSettings(settings);
        dispatch({ type: 'SET_DATA', payload: { contas: accounts.map(mapAccount), settings: confirmed } });
        try { await db.settings.update('current', confirmed); } catch { /* Confirmed server data remains available. */ }
        return;
      }
      case 'SAVE_JOURNEY': {
        // Unlike generic optimistic settings, a failed save must leave the saved
        // journey unchanged so the UI can report the error and retain the draft.
        const result = await apiCall('settings', 'POST', { key: JOURNEY_SETTING_KEY, value: payload });
        dispatch({ type: 'JOURNEY_SAVED', payload: result.value });
        try { await db.settings.update('current', { [JOURNEY_SETTING_KEY]: result.value }); }
        catch (error) { console.warn('Journey offline cache update failed:', error); }
        return result;
      }
      case 'ADD_TRANSACTION': {
        const body = { date: payload.data, type: payload.tipo, description: payload.desc, amount: payload.valor, category: normalizeCategory(payload.cat), note: payload.nota, account_id: payload.account_id };
        return persistWrite(body, {
          refresh: async () => {
            const [t, a] = await Promise.all([apiCall('transactions'), apiCall('accounts')]);
            dispatch({ type: 'SET_DATA', payload: { transacoes: t.map(mapTransaction), contas: a.map(mapAccount) } });
          },
          offline: () => db.transacoes.add(mapTransaction({ ...body, id: `offline-${Date.now()}` })),
        });
      }
      case 'DELETE_TRANSACTION': {
        const result = await persistWrite(payload, {
          refresh: async () => {
            const a = await apiCall('accounts');
            dispatch({ type: 'SET_DATA', payload: { contas: a.map(mapAccount) } });
          },
          optimistic: false,
        });
        dispatch({ type, payload });
        return result;
      }
      case 'ADD_RENDA': {
        const body = { month: payload.mes, landlord: payload.proprietario, amount: payload.valor, status: payload.estado, notes: payload.obs };
        return persistWrite(body, {
          refresh: async () => {
            const r = await apiCall('rentals');
            dispatch({ type: 'SET_DATA', payload: { rendas: r.map(mapRental) } });
          },
        });
      }
      case 'ADD_META': {
        // Goals used to be kept only on this device; they are now saved on the server.
        const body = {
          name: String(payload.nome || '').trim(),
          targetAmount: Number(payload.alvo) || 0,
          savedAmount: Number(payload.poupado) || 0,
          ...(payload.prazo ? { deadline: String(payload.prazo).slice(0, 10) } : {}),
          ...(payload.cat ? { category: String(payload.cat).slice(0, 50) } : {}),
          monthlySaving: Number(payload.mensal) || 0,
        };
        return persistWrite(body, {
          refresh: async () => {
            const g = await apiCall('goals');
            dispatch({ type: 'SET_DATA', payload: { metas: g.map(mapGoal) } });
          },
          offline: () => db.metas.add(mapGoal({ id: `offline-${Date.now()}`, name: body.name, target_amount: body.targetAmount, saved_amount: body.savedAmount, deadline: body.deadline, category: body.category, monthly_saving: body.monthlySaving })),
        });
      }
      case 'UPDATE_META': {
        const body = { savedAmount: payload.poupado, account_id: payload.account_id, increment: payload.increment };
        return persistWrite({ id: payload.id, ...body }, {
          refresh: async () => {
            const [g, a, t] = await Promise.all([apiCall('goals'), apiCall('accounts'), apiCall('transactions')]);
            dispatch({ type: 'SET_DATA', payload: { metas: g.map(mapGoal), contas: a.map(mapAccount), transacoes: t.map(mapTransaction) } });
          },
        });
      }
      case 'ADD_DEBT': {
        const body = {
          creditor_name: payload.creditor_name || payload.name,
          total_amount: payload.total_amount,
          due_date: payload.due_date,
          account_id: payload.account_id,
          interest_rate: payload.interest_rate || 0,
          interest_period: payload.interest_period || 'monthly',
          months_duration: payload.months_duration || 0,
          monthly_payment: payload.monthly_payment || 0,
          principal_amount: payload.principal_amount || payload.total_amount,
          ...(payload.start_date ? { start_date: payload.start_date } : {})
        };
        return persistWrite(body, {
          refresh: refreshDebts,
          offline: () => db.dividas.add({ ...body, id: `offline-${Date.now()}`, remaining_amount: body.total_amount, status: 'pending' }),
        });
      }
      case 'UPDATE_DEBT': {
        const body = {
          creditor_name: payload.creditor_name,
          total_amount: Number(payload.total_amount),
          due_date: payload.due_date,
          interest_rate: Number(payload.interest_rate),
          interest_period: payload.interest_period,
          months_duration: Number(payload.months_duration),
          monthly_payment: Number(payload.monthly_payment),
          principal_amount: Number(payload.principal_amount)
        };
        return persistWrite({ id: payload.id, ...body }, { refresh: refreshDebts });
      }
      case 'PAY_DEBT': {
        const body = { debtId: payload.debtId, amount: payload.amount, payment_date: payload.payment_date, account_id: payload.account_id };
        return persistWrite(body, { refresh: refreshDebts });
      }
      case 'ADD_XITIQUE': {
        const body = { 
          name: payload.name, 
          monthlyAmount: payload.monthly_amount, 
          totalParticipants: payload.total_participants, 
          startDate: payload.start_date, 
          yourPosition: payload.your_position 
        };
        return persistWrite(body, {
          refresh: async () => {
            const x = await apiCall('xitiques');
            dispatch({ type: 'SET_DATA', payload: { xitiques: x.map(mapXitique) } });
          },
        });
      }
      case 'DELETE_XITIQUE': {
        const result = await persistWrite(payload, {
          refresh: async () => {
            const x = await apiCall('xitiques');
            dispatch({ type: 'SET_DATA', payload: { xitiques: x.map(mapXitique) } });
          },
          optimistic: false,
        });
        dispatch({ type, payload });
        return result;
      }
      case 'PAY_XITIQUE': {
        const body = { contributionId: payload.contributionId, date: payload.date, account_id: payload.account_id };
        return persistWrite(body, { refresh: refreshXitiques });
      }
      case 'RECEIVE_XITIQUE': {
        const body = { receiptId: payload.receiptId, date: payload.date, account_id: payload.account_id };
        return persistWrite(body, { refresh: refreshXitiques });
      }
      case 'ADD_ACCOUNT': {
        const body = { name: payload.name.trim(), type: payload.type, initial_balance: Number(payload.initial_balance || 0) };
        const res = await apiCall('accounts', 'POST', body);
        const [a, t] = await Promise.all([apiCall('accounts'), apiCall('transactions')]);
        dispatch({ type: 'SET_DATA', payload: { contas: a.map(mapAccount), transacoes: t.map(mapTransaction) } });
        return res;
      }
      case 'UPDATE_ACCOUNT_BALANCE': {
        await apiCall(`accounts/${payload.id}/balance`, 'PUT', { current_balance: payload.balance });
        const [a, t] = await Promise.all([apiCall('accounts'), apiCall('transactions')]);
        dispatch({ type: 'SET_DATA', payload: { contas: a.map(mapAccount), transacoes: t.map(mapTransaction) } });
        return;
      }
      case 'DELETE_ACCOUNT': {
        try {
          await apiCall(`accounts/${payload}`, 'DELETE');
          const a = await apiCall('accounts');
          dispatch({ type: 'SET_DATA', payload: { contas: a.map(mapAccount) } });
        } catch (err) {
          if (err.message.includes('400')) throw new Error(ui("Não podes eliminar esta conta com transações dependentes."));
          throw err;
        }
        return;
      }
      case 'UPDATE_SETTING': {
        await apiCall('settings', 'POST', { key: payload.key, value: payload.value });
        dispatch(action);
        try { await db.settings.update('current', { [payload.key]: payload.value }); } catch { /* Server save already succeeded. */ }
        return;
      }
      case 'UPDATE_HOUSEHOLD': {
        await apiCall('households', 'PUT', payload);
        dispatch(action);
        const cached = {};
        if (payload.name !== undefined) cached.household_name = payload.name;
        if (payload.cash_balance !== undefined) cached.cash_balance = payload.cash_balance;
        try { await db.settings.update('current', cached); } catch { /* Server save already succeeded. */ }
        return;
      }
      case 'UPDATE_USER': {
        const { password: _password, currentPassword: _currentPassword, ...publicProfile } = payload;
        await apiCall('auth/profile', 'PUT', publicProfile);
        dispatch({ type: 'UPDATE_USER', payload: publicProfile });
        try { await db.settings.update('user_profile', publicProfile); } catch { /* Server save already succeeded. */ }
        return;
      }
      case 'ADD_ASSET': await apiCall('assets', 'POST', payload); break;
      case 'DELETE_ASSET': await apiCall(`assets/${payload}`, 'DELETE'); break;
      case 'SET_BUDGET': await apiCall('budgets', 'POST', { category: normalizeCategory(payload.category), limit: payload.limit }); break;
      case 'DELETE_BUDGET': await apiCall(`budgets/${payload}`, 'DELETE'); break;
    }
    if (!['SET_BUDGET'].includes(type)) {
      dispatch(action);
    }
  };

  const reloadData = useCallback((opt) => fetchSessionData(dispatch, opt), [dispatch]);
  useOfflineSync(FINANCE_API_URL, dispatch, reloadData);

  return (
    <FinanceContext.Provider value={{ state, dispatch: apiDispatch, reloadData }}>
      {children}
    </FinanceContext.Provider>
  );
}

import { ui, useUiLanguage, uiLocale } from '../utils/uiTranslation';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, ChevronDown, Clipboard, RefreshCw, Smartphone } from 'lucide-react';
import api from '../utils/api';
import { useTranslation } from 'react-i18next';
import { useToast } from '../components/Toast';
import { Capacitor } from '@capacitor/core';
import { useSmsSync } from '../hooks/useSmsSync';
import { SMS_INBOX_ENABLED, getAccountAccessTier } from '../config/features';
import { useFinance } from '../hooks/useFinance';
import { useCategorySuggester, reportCategorySuggestion } from '../hooks/useCategorySuggester';
import { getSmsQuota } from '../utils/smsQuota';
import { TXUNA_TERMS, planTxunaSmsAction } from '../utils/txuna';
import { FEE_CATEGORY, feeTransaction } from '../utils/fees';
import { findSmsDuplicate, smsMarker } from '../utils/smsDedupe';
import { MAIN_CATEGORIES } from '../utils/categories';

const SAMPLE_SMS = [
  'A conta 406659018 foi debitada no valor de 20.00 MZN as 23:17 do dia 24/02/26. Millennium bim',
  'mKesh: Transferiste 1,500.00MT para Fatima Macie (845123456). Taxa: 15.00MT. Saldo: 8,230.50MT. Ref: TXN20260224001',
  'Caro Cliente, registamos uma compra de 1.585,00 MZN a 30/10/2026 19:29 na(o) CAPUCCINO com cartao ***5710. Se nao reconhece, ligue gratis 800224224/(+258)21224224.',
  'BCI: A sua conta 00123456-7 foi creditada com 45,000.00MZN em 24/02/2026 as 09:30. Referencia: SAL-2026-002',
  'Vodacom M-Pesa: Levantaste 2,000MT no agente A12345 (Maputo Centro). Taxa: 20MT. Saldo disponivel: 5,430.00MT',
  'Ola! A tua encomenda chegou. Levanta na loja mais proxima com o codigo 8821.',
];

// Light and dark text tones that keep 4.5:1 on the page and on cards.
const TONE = {
  good: 'text-leaf dark:text-leaf-light',
  bad: 'text-[#b4472c] dark:text-coral-light',
  warn: 'text-(--color-gold-text)',
  muted: 'text-(--color-muted)',
};

function DetailRow({ label, value, tone }) {
  if (value === null || value === undefined || value === '') return null;
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 border-b border-black/5 dark:border-white/5 last:border-0">
      <dt className="text-sm text-(--color-muted)">{label}</dt>
      <dd className={`text-sm text-right break-words tabular-nums ${tone || 'text-(--color-text)'}`}>{String(value)}</dd>
    </div>
  );
}

const INCOME_TYPES = ['credit', 'deposit', 'deposito', 'transfer_in'];
// Cash taken out at an agent or ATM: the money moves to cash, it is not spent yet.
const WITHDRAWAL_TYPES = ['levantamento', 'withdrawal'];

export function inferTransactionType(result) {
  if (WITHDRAWAL_TYPES.includes(result?.transaction_type)) return 'levantamento';
  return INCOME_TYPES.includes(result?.transaction_type) ? 'receita' : 'despesa';
}

// The fee recorded as its own expense next to this movement (0 when there is none).
function separateFee(result) {
  if (!result || inferTransactionType(result) === 'receita' || result.transaction_type === 'fee') return 0;
  const fee = Number(result.fee_amount);
  return Number.isFinite(fee) && fee > 0 ? fee : 0;
}

// Fallback when the household's history has nothing confident to say.
function inferCategory(result) {
  const type = result.transaction_type;
  if (type === 'credit') return 'salary';
  return 'other';
}

// Who received the money, or what was bought ("Compraste 170MB"), says what it was for.
// The rest of the SMS would only add noise.
function categoryText(result, rawText) {
  const bought = String(rawText || '').match(/\bcompraste\s+(.+?)\s+atrav[eé]s\b/i)?.[1];
  return [result.recipient_name, result.merchant_name, bought].filter(Boolean).join(' ');
}

// What money coming in can be; everything except salary applies to money going out.
const INCOME_CATEGORIES = ['salary', 'investments', 'savings', 'xitique', 'other'];

// Plain words for the transaction description, e.g. "BCI - Compra - CENTRO MED".
const TYPE_WORDS = {
  debit: 'Débito',
  credit: 'Crédito',
  transfer_out: 'Transferência enviada',
  transfer_in: 'Transferência recebida',
  withdrawal: 'Levantamento',
  levantamento: 'Levantamento',
  deposit: 'Depósito',
  deposito: 'Depósito',
  payment: 'Compra',
  fee: 'Taxa',
};

function buildDescription(result) {
  const label = ui(TYPE_WORDS[result.transaction_type] || 'Movimento');
  const extras = [result.recipient_name, result.agent_code ? `${ui('Agente')} ${result.agent_code}` : null].filter(Boolean).join(' • ');
  return [result.bank_name || 'SMS', label, extras].filter(Boolean).join(' - ').slice(0, 255);
}

// Amounts may come back from the AI fallback as text such as "2,580.00".
function toAmount(value) {
  if (typeof value === 'number') return value;
  const cleaned = String(value ?? '').replace(/[^\d.,]/g, '');
  const decimalComma = cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.');
  const normalized = decimalComma ? cleaned.replace(/\./g, '').replace(',', '.') : cleaned.replace(/,/g, '');
  return Number.parseFloat(normalized);
}

function toIsoDate(datetime) {
  const day = String(datetime || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : new Date().toISOString().slice(0, 10);
}

/** Same rule as the Android inbox sync: an account named after the bank, else the default account. */
function pickAccountId(result, contas = [], settings = {}) {
  const bank = String(result.bank_name || '').toLowerCase();
  const firstWord = bank.split(/[\s-]+/).find((word) => word.length >= 3);
  const match = bank && contas.find((c) => {
    const name = String(c.name || '').toLowerCase();
    return name.includes(bank) || bank.includes(name) || (firstWord && name.includes(firstWord));
  });
  if (match) return Number(match.id);
  const fallback = inferTransactionType(result) === 'receita' ? settings.default_income_account_id : settings.default_expense_account_id;
  return fallback ? Number(fallback) : undefined;
}

function toBalance(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = toAmount(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * An older SMS must not overwrite a newer balance: only suggest syncing when
 * the account has no transaction dated after this message.
 */
export function shouldSyncBalance(result, accountId, transacoes = []) {
  if (!accountId || toBalance(result?.balance_after) === null) return false;
  const smsDate = toIsoDate(result.transaction_datetime);
  return !transacoes.some((tx) => String(tx.account_id) === String(accountId) && String(tx.data || tx.date || '') > smsDate);
}

// ui() only interpolates strings it has a translation for; fill the rest here.
function uiFill(text, params) {
  return String(ui(text, params)).replace(/\{\{(\w+)\}\}/g, (match, key) => (key in params ? params[key] : match));
}

function formatMzn(value, currency = 'MZN') {
  return `${Number(value).toLocaleString(uiLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}

function saveErrorMessage(error, t) {
  if (!error?.response) return ui('Sem ligação ao servidor. Verifique a internet e tente novamente.');
  const data = error.response.data || {};
  const firstDetail = Array.isArray(data.details) && data.details[0]
    ? `${data.details[0].path?.join('.') || ''} ${data.details[0].message || ''}`.trim()
    : null;
  return [data.error || data.message || t('sms_import.toasts.save_error'), firstDetail].filter(Boolean).join(': ');
}

function buildNote(result, rawText, t) {
  const pieces = [
    `${t('sms_import.result.labels.bank')}: ${result.bank_name || '?' }`,
    result.transaction_id ? `${t('sms_import.result.labels.tx_id')}: ${result.transaction_id}` : null,
    result.account_number ? `${t('sms_import.result.labels.account_ref')}: ${result.account_number}` : null,
    result.balance_after !== null && result.balance_after !== undefined ? `${t('sms_import.result.labels.balance_after')}: ${result.balance_after} ${result.currency || 'MZN'}` : null,
    result.fee_amount ? `${t('sms_import.result.labels.fee')}: ${result.fee_amount} ${result.currency || 'MZN'}` : null,
    `${t('sms_import.result.confidence_label')}: ${Math.round((result.confidence_score || 0) * 100)}%`,
    // Lets the Android inbox sync recognise this SMS and not import it again.
    smsMarker(rawText),
    `SMS: ${rawText}`,
  ].filter(Boolean);

  return pieces.join(' | ').slice(0, 1000);
}

export default function SmsImport() {
  const uiLanguage = useUiLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const [smsText, setSmsText] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pasteLoading, setPasteLoading] = useState(false);
  const { t } = useTranslation();
  // The layout draws the toast; a local useToast() here was never rendered, so every
  // message on this page (including save errors) was invisible.
  const outlet = useOutletContext();
  const localToast = useToast();
  const showToast = outlet?.showToast || localToast.showToast;
  const { syncSms } = useSmsSync(showToast);
  const [syncing, setSyncing] = useState(false);
  const { state, reloadData } = useFinance();
  const suggestCategory = useCategorySuggester(state.transacoes);
  const [saveError, setSaveError] = useState('');
  const [accountId, setAccountId] = useState('');
  const [syncBalance, setSyncBalance] = useState(false);
  // The category the person picked; empty means the suggested one.
  const [categoryChoice, setCategoryChoice] = useState('');
  // Saves from this page are not pushed into the store, so count them here too.
  const [savedHere, setSavedHere] = useState(0);
  // The same SMS already saved (here or by the Android sync); saving again needs a tick.
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const duplicate = useMemo(
    () => (result && result.is_financial !== false
      ? findSmsDuplicate(state.transacoes, { text: smsText, transactionId: result.transaction_id })
      : null),
    [result, smsText, state.transacoes],
  );
  const quota = getSmsQuota(getAccountAccessTier(state), state.transacoes, new Date(), savedHere);
  const quotaReached = quota.limited && quota.remaining <= 0;
  const canReadInbox = SMS_INBOX_ENABLED && Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

  async function handleInboxSync() {
    setSyncing(true);
    try {
      await syncSms(true);
    } finally {
      setSyncing(false);
    }
  }
  const textareaRef = useRef(null);

  // Txuna M-Pesa goes to Dívidas (new loan or repayment), not to a loose transaction.
  // The bank's loan SMS does not say the term, so the person picks it here.
  const [txunaDays, setTxunaDays] = useState(null);
  const txunaPlan = useMemo(
    () => (result && result.is_financial !== false
      ? planTxunaSmsAction(smsText, { debts: state.dividas || [], accountId: accountId ? Number(accountId) : null, days: txunaDays })
      : null),
    [result, smsText, state.dividas, accountId, txunaDays],
  );

  // Shown before saving, so the person sees where the money will be counted.
  const categorySuggestion = useMemo(() => {
    if (!result || result.is_financial === false || result.transaction_type === 'fee') return null;
    const kind = inferTransactionType(result);
    return kind === 'levantamento' ? null : suggestCategory(categoryText(result, smsText), kind);
  }, [result, smsText, suggestCategory]);
  let suggestedCategory = 'other';
  if (result?.transaction_type === 'fee') suggestedCategory = FEE_CATEGORY;
  else if (result) suggestedCategory = categorySuggestion?.category || inferCategory(result);
  const category = categoryChoice || suggestedCategory;

  const resultRef = useRef(null);
  // On a phone the result sits below the form: bring it into view once it is ready.
  useEffect(() => {
    if (!result) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    resultRef.current?.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }, [result]);
  const incomingSharedText = useMemo(
    () => searchParams.get('text') || searchParams.get('sms') || searchParams.get('body') || '',
    [searchParams, uiLanguage],
  );

  const parseText = useCallback(async (textToParse) => {
    const raw = String(textToParse || '').trim();
    if (!raw) return;

    setLoading(true);
    setResult(null);

    try {
      // Timeout after 15s to prevent infinite loading on mobile
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      const res = await api.post('/sms/parse', { raw_text: raw }, { signal: controller.signal });
      clearTimeout(timeoutId);

      const parsedData = res.data.data.parsed_data;
      setResult(parsedData);
      setTxunaDays(null);
      setCategoryChoice('');
      setSaveError('');
      setAllowDuplicate(false);
      const pickedAccount = parsedData ? String(pickAccountId(parsedData, state.contas, state.settings) ?? '') : '';
      setAccountId(pickedAccount);
      setSyncBalance(shouldSyncBalance(parsedData, pickedAccount, state.transacoes));
    } catch (error) {
      console.error(error);
      if (error.name === 'AbortError' || error.code === 'ERR_CANCELED') {
        showToast(ui("A análise demorou demasiado. Verifique a sua conexão e tente novamente."), 'error');
      } else {
        showToast(error.response?.data?.message || error.response?.data?.error || ui("Erro ao processar o SMS."), 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [showToast, state.contas, state.settings, state.transacoes]);

  useEffect(() => {
    if (!incomingSharedText) return;

    const cleaned = incomingSharedText.trim();
    if (!cleaned) return;

    setSmsText(cleaned);
    setSearchParams({}, { replace: true });
    showToast(t('sms_import.toasts.shared_received'), 'success');
    parseText(cleaned);
  }, [incomingSharedText, parseText, setSearchParams, showToast, t]);

  async function handlePasteFromClipboard() {
    setPasteLoading(true);
    try {
      // Check if Clipboard API is available (requires HTTPS on mobile)
      if (!navigator.clipboard?.readText) {
        // Fallback: focus the textarea so user can paste manually
        textareaRef.current?.focus();
        showToast(t('sms_import.toasts.paste_info'), 'info');
        return;
      }

      // Add timeout for mobile browsers that silently hang
      const clipPromise = navigator.clipboard.readText();
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('timeout')), 5000)
      );

      const clipText = await Promise.race([clipPromise, timeoutPromise]);
      if (!clipText.trim()) {
        showToast(t('sms_import.toasts.paste_empty'), 'error');
        return;
      }
      setSmsText(clipText);
      textareaRef.current?.focus();
      showToast(t('sms_import.toasts.paste_success'), 'success');
    } catch (error) {
      console.error(error);
      // Fallback: focus textarea for manual paste
      textareaRef.current?.focus();
      if (error.message === 'timeout') {
        showToast(t('sms_import.toasts.paste_blocked'), 'error');
      } else {
        showToast(t('sms_import.toasts.paste_manual'), 'error');
      }
    } finally {
      setPasteLoading(false);
    }
  }

  async function saveTransaction() {
    if (!result || result.is_financial === false) return;
    setSaveError('');
    const amount = toAmount(result.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setSaveError(ui('Não encontrámos o valor nesta mensagem.'));
      return;
    }
    if (quotaReached) {
      const message = t('sms_quota.reached', { limit: quota.limit });
      setSaveError(message);
      showToast(message, 'error');
      return;
    }

    if (txunaPlan) {
      if (txunaPlan.type === 'add_debt' && txunaPlan.assumedTerm) {
        setSaveError(ui('Escolhe o prazo do Txuna (7, 14 ou 30 dias) antes de confirmar.'));
        return;
      }
      if (txunaPlan.type === 'skip') {
        setSaveError(ui('Este Txuna já está nas Dívidas, ou não há nenhum Txuna em aberto para abater.'));
        return;
      }
      setSaving(true);
      try {
        if (txunaPlan.type === 'add_debt') await api.post('/debts', txunaPlan.body);
        else await api.post(`/debts/${txunaPlan.debtId}/pay`, txunaPlan.body);
        const txunaBalance = toBalance(result.balance_after);
        if (syncBalance && accountId && txunaBalance !== null) {
          await api.put(`/accounts/${accountId}/balance`, { current_balance: txunaBalance }).catch((error) => console.warn('Balance sync after Txuna failed:', error));
        }
        setSavedHere((count) => count + 1);
        showToast(ui('Txuna M-Pesa actualizado nas Dívidas.'), 'success');
        setResult(null);
        setSmsText('');
        Promise.resolve(reloadData?.()).catch((error) => console.warn('Reload after SMS save failed:', error));
      } catch (error) {
        console.error(error);
        const message = saveErrorMessage(error, t);
        setSaveError(message);
        showToast(message, 'error');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (duplicate && !allowDuplicate) {
      setSaveError(ui('Esta mensagem já está registada. Marca a opção abaixo se queres mesmo registá-la outra vez.'));
      return;
    }

    setSaving(true);
    try {
      const txType = inferTransactionType(result);
      const payload = {
        date: toIsoDate(result.transaction_datetime),
        type: txType,
        amount,
        description: buildDescription(result),
        category: txType === 'levantamento' ? inferCategory(result) : category,
        note: buildNote(result, smsText, t),
      };
      if (accountId) payload.account_id = Number(accountId);

      await api.post('/transactions', payload);
      setSavedHere((count) => count + 1);
      // Measures how often suggestions are kept or corrected (no description is sent).
      reportCategorySuggestion(categorySuggestion, payload.category, 'sms_import');
      // The fee goes in its own line, so the month shows what M-Pesa and the bank cost.
      const feeTx = feeTransaction({ fee: separateFee(result), service: result.bank_name, date: payload.date, accountId: payload.account_id, note: payload.note });
      if (feeTx) {
        try { await api.post('/transactions', feeTx); } catch (error) { console.warn('Fee not recorded:', error); }
      }

      const smsBalance = toBalance(result.balance_after);
      if (syncBalance && accountId && smsBalance !== null) {
        try {
          // The fee is already its own expense; the server records any remaining difference as a balance adjustment.
          await api.put(`/accounts/${accountId}/balance`, { current_balance: smsBalance });
          showToast(uiFill('Transação registada e saldo da conta acertado para {{p0}}.', { p0: formatMzn(smsBalance, result.currency || 'MZN') }), 'success');
        } catch (error) {
          console.error(error);
          showToast(uiFill('Transação registada, mas não foi possível acertar o saldo: {{p0}}', { p0: saveErrorMessage(error, t) }), 'warning');
        }
      } else {
        showToast(t('sms_import.toasts.save_success'), 'success');
      }
      setResult(null);
      setSmsText('');
      // Bring the new transaction and account balances into the rest of the app.
      Promise.resolve(reloadData?.()).catch((error) => console.warn('Reload after SMS save failed:', error));
    } catch (error) {
      console.error(error);
      const message = saveErrorMessage(error, t);
      setSaveError(message);
      showToast(message, 'error');
    } finally {
      setSaving(false);
    }
  }

  const selectedAccount = state.contas?.find((c) => String(c.id) === String(accountId));
  const smsBalanceValue = result ? toBalance(result.balance_after) : null;
  const resultAmount = result ? toAmount(result.amount) : NaN;
  const balancePreview = selectedAccount && smsBalanceValue !== null && Number.isFinite(resultAmount)
    ? (() => {
      const signed = inferTransactionType(result) === 'receita' ? resultAmount : -(resultAmount + separateFee(result));
      const expected = Number(selectedAccount.current_balance || 0) + signed;
      return { name: selectedAccount.name, smsBalance: smsBalanceValue, expected, difference: smsBalanceValue - expected };
    })()
    : null;

  const txKind = result && result.is_financial !== false ? inferTransactionType(result) : null;
  const feeValue = result ? separateFee(result) : 0;
  const currency = result?.currency || 'MZN';
  const amountTone = txKind === 'receita' ? TONE.good : 'text-(--color-text)';
  const amountSign = txKind === 'receita' ? '+' : txKind === 'despesa' ? '−' : '';
  const kindPill = {
    receita: 'bg-leaf/10 text-leaf dark:text-leaf-light',
    despesa: 'bg-coral/10 text-[#b4472c] dark:text-coral-light',
    levantamento: 'bg-sky/10 text-ocean dark:text-sky-light',
  }[txKind] || 'bg-black/5 text-(--color-muted)';
  const smsDate = (() => {
    const d = result?.transaction_datetime ? new Date(result.transaction_datetime) : null;
    if (!d || Number.isNaN(d.getTime())) return null;
    const hasTime = /T\d{2}:\d{2}/.test(String(result.transaction_datetime)) && !/T00:00(:00)?/.test(String(result.transaction_datetime));
    return d.toLocaleString(uiLocale(), { day: 'numeric', month: 'short', year: 'numeric', ...(hasTime ? { hour: '2-digit', minute: '2-digit' } : {}) });
  })();
  const categoryOptions = MAIN_CATEGORIES.filter((c) => (txKind === 'receita' ? INCOME_CATEGORIES.includes(c) : c !== 'salary'));
  if (!categoryOptions.includes(category)) categoryOptions.unshift(category);
  const categoryUnknown = txKind === 'despesa' && !categorySuggestion && !categoryChoice && category === 'other';
  const confirmDisabled = saving || quotaReached || (Boolean(duplicate) && !allowDuplicate && !txunaPlan);

  function readAnother() {
    setResult(null);
    setSmsText('');
    setSaveError('');
    textareaRef.current?.focus();
  }

  return (
    <div className="p-4 md:p-6 w-full max-w-2xl mx-auto">
      <header className="mb-6">
        <h1 className="font-display text-2xl font-bold text-(--color-text)">{t('sms_import.title')}</h1>
        <p className="mt-2 text-sm leading-6 text-(--color-muted)">{t('sms_import.description')}</p>
        {quota.limited && (
          <p className={`mt-2 flex flex-wrap items-center gap-x-2 text-sm ${quotaReached ? TONE.bad : TONE.muted}`}>
            <span>
              {quotaReached
                ? t('sms_quota.reached', { limit: quota.limit })
                : t('sms_quota.used', { used: quota.used, limit: quota.limit })}
            </span>
            <Link to="/pricing" className="inline-flex min-h-11 items-center font-bold text-(--color-gold-text)">{t('sms_quota.see_plans')}</Link>
          </p>
        )}
      </header>

      <section className="glass-card p-4 md:p-6 space-y-4" aria-labelledby="sms-import-input-label">
        {canReadInbox && (
          <button
            type="button"
            onClick={handleInboxSync}
            disabled={syncing}
            className="btn btn-secondary w-full justify-center disabled:opacity-50"
          >
            <RefreshCw size={18} className={syncing ? 'animate-spin' : ''} />
            {t('sms_import.btn_inbox')}
          </button>
        )}

        <div>
          <label id="sms-import-input-label" htmlFor="sms-import-text" className="block mb-2 text-sm font-bold text-(--color-text)">
            {t('sms_import.input_label')}
          </label>
          <textarea
            id="sms-import-text"
            ref={textareaRef}
            value={smsText}
            onChange={(e) => setSmsText(e.target.value)}
            placeholder={t('sms_import.placeholder')}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            rows={5}
            className="form-input min-h-32 resize-y text-base leading-6"
          />
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={handlePasteFromClipboard}
            disabled={pasteLoading}
            className="btn btn-secondary shrink-0 px-4 disabled:opacity-50"
            style={{ width: 'auto' }}
          >
            {pasteLoading ? <RefreshCw size={18} className="animate-spin" /> : <Clipboard size={18} />}
            {t('sms_import.btn_paste')}
          </button>
          <button
            type="button"
            onClick={() => parseText(smsText)}
            disabled={loading || !smsText.trim()}
            className={`btn ${result ? 'btn-secondary' : 'btn-primary'} flex-1 justify-center disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            {loading && <RefreshCw size={18} className="animate-spin" />}
            {loading ? t('sms_import.btn_analyzing') : t('sms_import.btn_analyze')}
          </button>
        </div>

        <details className="group border-t border-black/5 dark:border-white/5 pt-2">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-bold text-(--color-text)">
            <span className="flex items-center gap-2"><Smartphone size={16} className="text-(--color-muted)" /> {t('sms_import.mobile_tip.title')}</span>
            <ChevronDown size={16} className="text-(--color-muted) transition-transform group-open:rotate-180" />
          </summary>
          <p className="pb-2 text-sm leading-6 text-(--color-muted)">{t('sms_import.mobile_tip.desc')}</p>
        </details>

        <details className="group border-t border-black/5 dark:border-white/5 pt-2">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-bold text-(--color-text)">
            <span>{t('sms_import.examples_header')}</span>
            <ChevronDown size={16} className="text-(--color-muted) transition-transform group-open:rotate-180" />
          </summary>
          <div className="flex flex-col gap-2 pb-2">
            {SAMPLE_SMS.map((sample, index) => (
              <button
                type="button"
                key={index}
                onClick={() => { setSmsText(sample); setResult(null); }}
                aria-pressed={smsText === sample}
                className={`rounded-xl p-3 text-left text-sm leading-5 transition-colors ${
                  smsText === sample
                    ? 'bg-ocean/10 text-(--color-text) ring-1 ring-ocean/40 dark:bg-sky/10 dark:ring-sky/40'
                    : 'bg-black/[0.03] text-(--color-muted) hover:bg-black/[0.06] dark:bg-white/[0.04] dark:hover:bg-white/[0.08]'
                }`}
              >
                {sample.length > 90 ? `${sample.slice(0, 90)}…` : sample}
              </button>
            ))}
          </div>
        </details>
      </section>

      {result && (
        <section ref={resultRef} className="glass-card mt-4 p-4 md:p-6 scroll-mt-20 animate-fade-in-up" aria-live="polite">
          {/* The message itself, as the person received it: what was read is right under it. */}
          <figure className="mb-4">
            <figcaption className="mb-2 text-xs text-(--color-muted)">
              {result.bank_name ? `${t('sms_import.result.original')} · ${result.bank_name}` : t('sms_import.result.original')}
            </figcaption>
            <blockquote className="max-h-32 overflow-auto rounded-2xl rounded-tl-sm bg-black/[0.04] p-3 text-sm leading-5 text-(--color-text) whitespace-pre-wrap break-words dark:bg-white/[0.06]">
              {smsText}
            </blockquote>
          </figure>

          {result.is_financial === false ? (
            <div className="space-y-4">
              <p className="flex items-start gap-2 text-sm leading-6 text-(--color-text)">
                <AlertCircle size={18} className="mt-1 shrink-0 text-(--color-muted)" />
                <span><strong className="block">{t('sms_import.result.non_financial')}</strong>{t('sms_import.result.non_financial_hint')}</span>
              </p>
              <button type="button" onClick={readAnother} className="btn btn-secondary w-full justify-center">{t('sms_import.result.btn_other')}</button>
            </div>
          ) : (
            <>
              <div className="border-t border-black/5 dark:border-white/5 pt-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-(--color-muted)">{t('sms_import.result.will_save')}</span>
                  <span className={`rounded-full px-2 py-1 text-xs font-bold ${kindPill}`}>{t(`sms_import.result.kind.${txKind}`)}</span>
                </div>
                <p className={`mt-2 font-bold tabular-nums text-3xl leading-tight ${amountTone}`}>
                  {Number.isFinite(resultAmount) ? `${amountSign}${formatMzn(resultAmount, currency)}` : '—'}
                </p>
                <p className="mt-1 text-sm text-(--color-text) break-words">{buildDescription(result)}</p>
                {smsDate && <p className="text-sm text-(--color-muted)">{smsDate}</p>}
                {feeValue > 0 && (
                  <p className="mt-1 text-sm text-(--color-muted)">{t('sms_import.result.fee_hint', { fee: formatMzn(feeValue, currency) })}</p>
                )}
                {txKind === 'levantamento' && (
                  <p className="mt-1 text-sm text-(--color-muted)">{t('sms_import.result.withdrawal_hint')}</p>
                )}
              </div>

              {Number(result.confidence_score) < 0.8 && (
                <p className="mt-4 flex items-start gap-2 rounded-xl bg-sand/40 p-3 text-sm leading-5 text-(--color-gold-text) dark:bg-gold/10">
                  <AlertCircle size={16} className="mt-1 shrink-0" />
                  <span>{t('sms_import.result.low_confidence')}</span>
                </p>
              )}

              <dl className="mt-4">
                <DetailRow label={t('sms_import.result.labels.balance_after')} value={smsBalanceValue !== null ? formatMzn(smsBalanceValue, currency) : null} />
                <DetailRow label={t('sms_import.result.labels.fee')} value={result.fee_amount ? formatMzn(toAmount(result.fee_amount), currency) : null} />
                <DetailRow label={t('sms_import.result.labels.recipient')} value={result.recipient_name} />
                <DetailRow label={t('sms_import.result.labels.recipient_acc')} value={result.recipient_account} />
                <DetailRow label={t('sms_import.result.labels.agent')} value={result.agent_code} />
                <DetailRow label={t('sms_import.result.labels.account_ref')} value={result.account_number} />
                <DetailRow label={t('sms_import.result.labels.tx_id')} value={result.transaction_id} />
              </dl>

              <div className="mt-4 space-y-4">
                {txKind !== 'levantamento' && !txunaPlan && (
                  <div>
                    <label htmlFor="sms-import-category" className="block mb-2 text-sm font-bold text-(--color-text)">{ui('Categoria')}</label>
                    <select
                      id="sms-import-category"
                      className="form-input w-full"
                      value={category}
                      onChange={(e) => setCategoryChoice(e.target.value)}
                      aria-describedby={categoryUnknown ? 'sms-import-category-hint' : undefined}
                    >
                      {categoryOptions.map((c) => (
                        <option key={c} value={c}>{t(`common.categories.${c}`, { defaultValue: c })}</option>
                      ))}
                    </select>
                    {categoryUnknown && (
                      <p id="sms-import-category-hint" className="mt-2 text-sm leading-5 text-(--color-gold-text)">
                        {ui('Não reconhecemos o tipo de gasto. Escolhe a categoria.')}
                      </p>
                    )}
                  </div>
                )}
                {state.contas?.length > 0 && (
                  <label className="block">
                    <span className="block mb-2 text-sm font-bold text-(--color-text)">{ui('Conta')}</span>
                    <select
                      id="sms-import-account"
                      className="form-input w-full"
                      value={accountId}
                      onChange={(e) => {
                        setAccountId(e.target.value);
                        setSyncBalance(shouldSyncBalance(result, e.target.value, state.transacoes));
                      }}
                    >
                      <option value="">{ui('Sem conta')}</option>
                      {state.contas.map((c) => (
                        <option key={c.id} value={String(c.id)}>{c.name}</option>
                      ))}
                    </select>
                  </label>
                )}
                {balancePreview && (
                  <label className="flex items-start gap-3 rounded-xl bg-black/[0.03] p-3 text-sm leading-5 cursor-pointer dark:bg-white/[0.04]">
                    <input
                      id="sms-import-sync-balance"
                      type="checkbox"
                      className="mt-1 h-5 w-5 shrink-0 accent-[#0a4d68]"
                      checked={syncBalance}
                      onChange={(e) => setSyncBalance(e.target.checked)}
                    />
                    <span>
                      <span className="block font-bold text-(--color-text)">
                        {uiFill('Acertar o saldo de {{p0}} para {{p1}}', { p0: balancePreview.name, p1: formatMzn(balancePreview.smsBalance, currency) })}
                      </span>
                      <span className="block text-(--color-muted)">
                        {Math.abs(balancePreview.difference) < 0.005
                          ? ui('Bate certo com o saldo no Mwanga depois desta transação.')
                          : uiFill('No Mwanga ficaria {{p0}}. A diferença de {{p1}} fica registada como ajuste de saldo e não conta como gasto nem rendimento do mês.', { p0: formatMzn(balancePreview.expected, currency), p1: formatMzn(Math.abs(balancePreview.difference), currency) })}
                      </span>
                      {!syncBalance && !shouldSyncBalance(result, accountId, state.transacoes) && (
                        <span className="block text-(--color-gold-text)">{ui('Esta conta já tem movimentos mais recentes do que esta mensagem.')}</span>
                      )}
                    </span>
                  </label>
                )}
                {txunaPlan && txunaPlan.type !== 'skip' && (
                  <div className="rounded-xl bg-sand/40 p-3 text-sm leading-5 text-(--color-text) dark:bg-gold/10">
                    <span className="block font-bold text-(--color-gold-text)">Txuna M-Pesa</span>
                    {txunaPlan.type === 'add_debt' ? (
                      <>
                        {!txunaPlan.termFromSms && (
                          <span className="block mb-2">
                            <span className="block mb-2">{ui('O SMS do banco não diz o prazo. Qual escolheste no *150#?')}</span>
                            <span className="grid grid-cols-3 gap-2">
                              {TXUNA_TERMS.map((term) => (
                                <button
                                  key={term.days}
                                  type="button"
                                  aria-pressed={txunaDays === term.days}
                                  onClick={() => { setTxunaDays(term.days); setSaveError(''); }}
                                  className={`min-h-11 rounded-xl px-2 text-center text-sm font-bold ${txunaDays === term.days ? 'bg-ocean text-white' : 'bg-black/[0.05] text-(--color-text) dark:bg-white/[0.08]'}`}
                                >
                                  {term.days} {ui('dias')} · {Math.round(term.fee * 100)}%
                                </button>
                              ))}
                            </span>
                          </span>
                        )}
                        {!txunaPlan.assumedTerm && (
                          <span className="block">
                            {uiFill('Vai para as Dívidas: recebeste {{p0}}, pagas {{p1}} até {{p2}}.', { p0: formatMzn(txunaPlan.loan.principal), p1: formatMzn(txunaPlan.loan.total), p2: txunaPlan.loan.dueDate })}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="block">{uiFill('Abate {{p0}} no teu Txuna em aberto nas Dívidas.', { p0: formatMzn(txunaPlan.body.amount) })}</span>
                    )}
                  </div>
                )}
                {duplicate && !txunaPlan && (
                  <div className="rounded-xl bg-sand/40 p-3 text-sm leading-5 text-(--color-gold-text) space-y-2 dark:bg-gold/10">
                    <p className="flex items-start gap-2">
                      <AlertCircle size={16} className="shrink-0 mt-1" />
                      <span>{uiFill('Esta mensagem já está registada: {{p0}} ({{p1}}).', { p0: duplicate.desc || duplicate.description || ui('Movimento'), p1: duplicate.data || duplicate.date || '' })}</span>
                    </p>
                    <label className="flex items-center gap-2 min-h-11 cursor-pointer text-(--color-text)">
                      <input type="checkbox" className="h-5 w-5 accent-[#0a4d68]" checked={allowDuplicate} onChange={(e) => setAllowDuplicate(e.target.checked)} />
                      <span>{ui('Registar outra vez mesmo assim')}</span>
                    </label>
                  </div>
                )}
                {saveError && (
                  <div role="alert" className={`flex items-start gap-2 rounded-xl bg-coral/10 p-3 text-sm leading-5 ${TONE.bad}`}>
                    <AlertCircle size={16} className="shrink-0 mt-1" />
                    <span>{saveError}</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={saveTransaction}
                  disabled={confirmDisabled}
                  className="btn btn-primary w-full justify-center disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {saving ? <RefreshCw size={18} className="animate-spin" /> : <CheckCircle2 size={18} />}
                  {saving ? t('common.saving') : t('sms_import.result.btn_confirm')}
                </button>
                <p className="text-center text-xs leading-5 text-(--color-muted)">{t('sms_import.result.save_hint')}</p>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}

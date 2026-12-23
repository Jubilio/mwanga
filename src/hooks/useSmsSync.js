import { ui, useUiLanguage } from '../utils/uiTranslation';
import { useEffect, useCallback } from 'react';
import { getSmsPermission, isSmsInboxSupported, listMoneySms } from '../services/moneySms';
import { ensureSmsAccess } from '../services/smsAccess';
import { useFinance } from './useFinance';
import { parseMobileMoneySMS } from '../utils/smsParser';
import { feeTransaction } from '../utils/fees';
import { planTxunaSmsAction } from '../utils/txuna';
import api from '../utils/api';
import { SMS_INBOX_ENABLED, getAccountAccessTier } from '../config/features';
import { getSmsQuota } from '../utils/smsQuota';
import { planBalanceSyncs } from '../utils/smsBalance';
import { findSmsDuplicate, smsMarker } from '../utils/smsDedupe';
import { checkSmsBalances, saveBalanceCheck } from '../utils/balanceSequence';
import i18n from '../i18n';
import { useCategorySuggester } from './useCategorySuggester';

export function useSmsSync(showToast) {
  useUiLanguage();
  const { state, dispatch, reloadData } = useFinance();
  const { settings, user, contas, transacoes, dividas } = state;
  // Saved without review, so only a confident suggestion replaces "other".
  const suggestCategory = useCategorySuggester(transacoes, { threshold: 0.7 });

  const syncSms = useCallback(async (manual = false) => {
    if (!SMS_INBOX_ENABLED) return;
    if (!isSmsInboxSupported()) {
      if (manual) showToast?.(ui("Sincronização SMS só funciona na App Nativa (Android)."), 'error');
      return;
    }

    if (!settings?.sms_automation_enabled && !manual) return;

    try {
      // Automatic syncs never prompt: the explanation sheet only opens when the user asks.
      const granted = manual ? await ensureSmsAccess() : (await getSmsPermission()) === 'granted';
      if (!granted) return;

      // Default to last 7 days if no sync date is found
      const lastSync = settings?.last_sms_sync_date ? new Date(settings.last_sms_sync_date).getTime() : Date.now() - (7 * 24 * 60 * 60 * 1000);

      // Only mobile money and bank SMS come back; the sender filter runs natively.
      const filteredList = await listMoneySms({ minDate: lastSync, maxCount: 200 });

      if (filteredList.length === 0) {
        if (manual) showToast?.(ui("Nenhum SMS novo encontrado."), 'info');
        return;
      }

      let parsedCount = 0;
      const balanceImports = [];
      // Sort oldest first to maintain chronological order
      filteredList.sort((a, b) => a.date - b.date);

      // Free accounts import up to SMS_FREE_MONTHLY_LIMIT a month. When the cap stops the
      // loop, the sync date only advances to the last imported SMS so nothing is skipped.
      const quota = getSmsQuota(getAccountAccessTier({ settings, user }), transacoes);
      let stoppedAt = null;
      // Working copy, so two Txuna SMS in the same sync see each other.
      const txunaDebts = (dividas || []).map(d => ({ ...d }));
      let txunaCount = 0;
      // Saved in this sync, so the same SMS twice in the inbox is only imported once.
      const savedThisSync = [];

      for (const sms of filteredList) {
        if (parsedCount >= quota.remaining) {
          stoppedAt = sms.date;
          break;
        }
        // Txuna M-Pesa: o empréstimo e os reembolsos vão para as Dívidas, não para uma transação solta.
        const smsDay = new Date(sms.date).toISOString().split('T')[0];
        const mpesaAccount = contas?.find(c => /m-?pesa/i.test(c.name || ''));
        const txunaAction = planTxunaSmsAction(sms.body, { debts: txunaDebts, smsDay, accountId: mpesaAccount?.id || null });
        if (txunaAction) {
          try {
            if (txunaAction.type === 'add_debt') {
              const res = await api.post('/debts', txunaAction.body);
              txunaDebts.push({ ...txunaAction.body, id: res.data?.id, payments: [] });
              parsedCount++;
              txunaCount++;
            } else if (txunaAction.type === 'pay_debt') {
              await api.post(`/debts/${txunaAction.debtId}/pay`, txunaAction.body);
              const paid = txunaDebts.find(d => d.id === txunaAction.debtId);
              if (paid) {
                paid.remaining_amount = Math.max(0, Number(paid.remaining_amount) - txunaAction.body.amount);
                if (paid.remaining_amount === 0) paid.status = 'paid';
                paid.payments = [...(paid.payments || []), { amount: txunaAction.body.amount, payment_date: txunaAction.body.payment_date }];
              }
              parsedCount++;
              txunaCount++;
            }
          } catch (err) {
            console.error('Failed to sync Txuna SMS:', err);
          }
          continue;
        }

        const result = parseMobileMoneySMS(sms.body);
        if (result && result.amount) {
           let accountId = null;
           const bankNameLow = (result.bank_name || '').toLowerCase();
           
           // Try to map to an existing account (an unknown bank must not match every account)
           const matchAccount = bankNameLow
             ? contas?.find(c => c.name.toLowerCase().includes(bankNameLow) || bankNameLow.includes(c.name.toLowerCase()))
             : null;
           
           if (matchAccount) {
             accountId = matchAccount.id;
           } else {
             // Fallbacks based on user settings
             const isIncome = ['receita', 'poupanca', 'transfer_in', 'deposit'].includes(result.type);
             accountId = isIncome ? settings?.default_income_account_id : settings?.default_expense_account_id;
           }

           const marker = smsMarker(sms.body);
           const uniqueNote = [`SMS_REF:${sms.id || sms.date}`, `TX:${result.transaction_id || 'N/A'}`, marker].filter(Boolean).join(' | ');

           // Also recognises what the SMS import page saved (same fingerprint, code or text).
           const exists = findSmsDuplicate(transacoes, { text: sms.body, transactionId: result.transaction_id })
             || findSmsDuplicate(savedThisSync, { text: sms.body, transactionId: result.transaction_id })
             || transacoes?.some(t => sms.id && String(t.nota ?? t.note ?? '').includes(`SMS_REF:${sms.id} `));

           if (!exists) {
              const isIncome = ['receita', 'poupanca', 'transfer_in', 'deposit'].includes(result.type);
              // A cash withdrawal moves money to cash; it is not spending.
              const txType = result.type === 'levantamento' ? 'levantamento' : (isIncome ? 'receita' : 'despesa');

              const txData = {
                date: new Date(sms.date).toISOString().split('T')[0],
                type: txType,
                amount: result.amount,
                category: txType === 'levantamento'
                  ? 'other'
                  : (suggestCategory(result.description, txType)?.category || result.category || ui("Outros")),
                description: `${result.description || 'Auto-Sync SMS'} ${result.transaction_id ? `(${result.transaction_id})` : ''}`,
                note: uniqueNote,
                account_id: accountId ? Number(accountId) : null
              };

              try {
                // Already saved here; dispatching ADD_TRANSACTION would post it a second time.
                await api.post('/transactions', txData);
                savedThisSync.push({ note: txData.note, description: txData.description });
                parsedCount++;
                // The fee goes in its own line, so the month shows what M-Pesa and the bank cost.
                const feeTx = isIncome ? null : feeTransaction({ fee: result.fee, service: result.service, date: txData.date, accountId: txData.account_id, note: `${uniqueNote} | FEE` });
                if (feeTx) {
                  try { await api.post('/transactions', feeTx); } catch (err) { console.warn('Failed to record SMS fee:', err); }
                }
                // Only accounts named after the bank get the SMS balance, never a default account.
                if (matchAccount) {
                  balanceImports.push({ accountId: matchAccount.id, balance: result.balanceAfter, date: txData.date, time: sms.date, sender: String(sms.address || '').trim().toUpperCase() });
                }
              } catch (err) {
                console.error('Failed to sync individual SMS tx:', err);
              }
           }
        }
      }

      // Follow each wallet's balance through the SMS: a jump the SMS don't explain is a
      // movement the app never saw. Saved for the "Conferir o mês" screen.
      let gapWallets = new Set();
      try {
        const balanceCheck = checkSmsBalances(filteredList);
        gapWallets = new Set(balanceCheck.gaps.map((gap) => gap.wallet));
        saveBalanceCheck(balanceCheck);
        const biggest = [...balanceCheck.gaps].sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference))[0];
        if (biggest) {
          const fmt = (n) => Math.abs(n).toLocaleString('pt-MZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
          const day = (t) => new Date(t).toLocaleDateString('pt-MZ', { day: '2-digit', month: '2-digit' });
          showToast?.(ui(biggest.difference < 0
            ? "{{p0}}: saíram {{p1}} MT entre {{p2}} e {{p3}} sem SMS que o explique ({{p4}} falha(s) no total)."
            : "{{p0}}: entraram {{p1}} MT entre {{p2}} e {{p3}} sem SMS que o explique ({{p4}} falha(s) no total).", {
            p0: biggest.wallet, p1: fmt(biggest.difference), p2: day(biggest.fromTime), p3: day(biggest.toTime), p4: balanceCheck.gaps.length,
          }), 'info');
        }
      } catch (err) {
        console.warn('SMS balance check failed:', err);
      }

      // Set mobile wallet balances to what the newest SMS says is left, except where money moved
      // without a record: setting it there would add an "Ajuste de saldo" that hides the gap.
      // Registering the gap on "Conferir o mês" fixes the balance instead.
      const syncable = balanceImports.filter((item) => !item.sender || !gapWallets.has(item.sender));
      for (const { accountId, balance } of planBalanceSyncs(syncable, transacoes)) {
        try {
          await api.put(`/accounts/${accountId}/balance`, { current_balance: balance });
        } catch (err) {
          console.error('Failed to sync account balance from SMS:', err);
        }
      }

      if (parsedCount > 0) {
        showToast?.(ui("Sucesso! {{p0}} transações importadas do SMS.", { p0: parsedCount }), 'success');
        if (txunaCount > 0) showToast?.(ui("Txuna M-Pesa actualizado nas Dívidas."), 'info');
        // Load the new transactions and updated balances into the app.
        await reloadData?.();
      } else {
        if (manual) showToast?.(ui("Nenhuma transação nova identificada."), 'info');
      }

      if (stoppedAt !== null) {
        showToast?.(i18n.t('sms_quota.sync_stopped', { limit: quota.limit, count: parsedCount }), 'info');
      }

      // Update the sync timestamp
      const syncedUntil = stoppedAt !== null ? new Date(stoppedAt - 1) : new Date();
      const newSettings = { ...settings, last_sms_sync_date: syncedUntil.toISOString() };
      dispatch({ type: 'UPDATE_SETTINGS', payload: newSettings });
      try {
        await api.post('/settings', { key: 'last_sms_sync_date', value: newSettings.last_sms_sync_date });
      } catch (err) {}

    } catch (error) {
      console.error('SMS Sync Error:', error);
      if (manual) showToast?.(ui("Erro ao tentar sincronizar SMS."), 'error');
    }
  }, [settings, user, contas, transacoes, dividas, dispatch, reloadData, showToast, suggestCategory]);

  return { syncSms };
}

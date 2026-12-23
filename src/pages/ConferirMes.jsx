import { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, ClipboardPaste, RefreshCw } from 'lucide-react';
import { useFinance } from '../hooks/useFinance';
import { useSmsSync } from '../hooks/useSmsSync';
import { useToast } from '../components/Toast';
import { isSmsInboxSupported } from '../services/moneySms';
import api from '../utils/api';
import { fmt } from '../utils/calculations';
import { addDays, localToday } from '../utils/spendingMap';
import { checkSmsBalances, loadBalanceCheck, pastedSmsList, resolveGap, saveBalanceCheck } from '../utils/balanceSequence';
import { checkMonthView } from '../utils/checkMonth';
import { uiCategory, uiLocale } from '../utils/uiTranslation';

const LEVELS = ['rgba(255,255,255,0.08)', '#0f4a5f', '#14788f', '#2bb3cf', '#a5f0ff'];
const CORAL = '#e07a5f';
const PASTE_WALLETS = ['M-Pesa', 'e-Mola', 'mKesh', 'Banco'];

const format = (date, options) => new Date(`${date}T12:00:00Z`).toLocaleDateString(uiLocale(), { ...options, timeZone: 'UTC' });

function useBalanceCheck() {
  const [check, setCheck] = useState(loadBalanceCheck);
  useEffect(() => {
    const refresh = () => setCheck(loadBalanceCheck());
    window.addEventListener('mwanga-balance-check', refresh);
    return () => window.removeEventListener('mwanga-balance-check', refresh);
  }, []);
  return check;
}

/**
 * "Conferir o mês": what the SMS say is left, what the records explain, and the days where
 * money moved without a record. Nothing is saved until the person taps "Registar".
 */
export default function ConferirMes() {
  const { t } = useTranslation();
  const outlet = useOutletContext();
  const localToast = useToast();
  const showToast = outlet?.showToast || localToast.showToast;
  const { state, reloadData } = useFinance();
  const { syncSms } = useSmsSync(showToast);
  const check = useBalanceCheck();
  const today = localToday();
  const startDay = state.settings?.financial_month_start_day || 1;
  const currency = state.settings?.currency || 'MT';

  const [wallet, setWallet] = useState(null);
  const [monthDate, setMonthDate] = useState(today);
  const [selected, setSelected] = useState(null);
  const [busyKey, setBusyKey] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteWallet, setPasteWallet] = useState(PASTE_WALLETS[0]);
  const [pasteNote, setPasteNote] = useState('');

  const view = useMemo(() => checkMonthView({
    check, transacoes: state.transacoes, contas: state.contas, wallet, date: monthDate, today, startDay,
  }), [check, state.transacoes, state.contas, wallet, monthDate, today, startDay]);

  const day = selected && selected >= view.start && selected <= view.end ? selected : (view.gaps[0]?.day || (today <= view.end ? today : view.end));
  const dayItems = view.byDay[day]?.items || [];
  const dayGaps = view.gaps.filter((g) => g.day === day);
  const isCurrentMonth = today >= view.start && today <= view.end;
  const money = (n) => fmt(Math.abs(n), currency);

  async function register(gap) {
    setBusyKey(gap.key);
    const income = gap.difference > 0;
    try {
      await api.post('/transactions', {
        date: gap.day,
        type: income ? 'receita' : 'despesa',
        amount: Math.abs(gap.difference),
        category: 'other',
        description: t(income ? 'checkMonth.gap_in_desc' : 'checkMonth.gap_out_desc', { wallet: gap.wallet }),
        note: `GAP:${gap.key}`,
        account_id: view.account ? Number(view.account.id) : null,
      });
      resolveGap(gap.key, 'registered');
      showToast?.(t('checkMonth.registered', { amount: money(gap.difference) }), 'success');
      await reloadData?.();
    } catch {
      showToast?.(t('checkMonth.register_failed'), 'error');
    } finally {
      setBusyKey(null);
    }
  }

  function ignore(gap) {
    resolveGap(gap.key, 'ignored');
  }

  async function sync() {
    setSyncing(true);
    try { await syncSms(true); } finally { setSyncing(false); }
  }

  function checkPasted(event) {
    event.preventDefault();
    const list = pastedSmsList(pasteText, pasteWallet);
    const result = checkSmsBalances(list);
    const steps = result.wallets.reduce((n, w) => n + w.checked, 0);
    if (!result.wallets.length) {
      setPasteNote(t('checkMonth.paste_none'));
      return;
    }
    saveBalanceCheck(result);
    setWallet(pasteWallet.toUpperCase());
    setPasteText('');
    setPasteNote(result.gaps.length
      ? t('checkMonth.paste_gaps', { count: result.gaps.length })
      : t('checkMonth.paste_ok', { count: steps }));
    if (result.gaps[0]) {
      const last = result.gaps[result.gaps.length - 1];
      setMonthDate(new Date(last.toTime).toISOString().slice(0, 10));
    }
  }

  const monthKeyDate = view.days[Math.min(15, view.days.length - 1)]?.date || today;
  const monthLabel = format(monthKeyDate, { month: 'long', year: 'numeric' });
  const monthName = monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1);
  const hasData = view.wallet !== null;

  return (
    <div className="animate-fade-in space-y-6 pb-24">
      <header>
        <h1 className="text-2xl font-bold">{t('checkMonth.title')}</h1>
        <p className="text-sm text-[var(--color-muted)]">{t('checkMonth.subtitle')}</p>
      </header>

      {view.wallets.length > 1 && (
        <div role="group" aria-label={t('checkMonth.wallet')} className="flex flex-wrap gap-2">
          {view.wallets.map((w) => (
            <button key={w} type="button" aria-pressed={w === view.wallet} onClick={() => setWallet(w)}
              className={`min-h-11 rounded-xl px-4 text-sm font-bold ${w === view.wallet ? 'bg-ocean text-white' : 'btn-secondary'}`}>
              {w}
            </button>
          ))}
        </div>
      )}

      <section className="rounded-[28px] bg-midnight p-4 text-white sm:p-6" aria-label={monthName}>
        {hasData ? (
          // Flex, not grid: on phones the unlayered .grid rule forces a single column.
          <div className="flex gap-2 rounded-2xl bg-white/5 p-4 [&>div]:min-w-0 [&>div]:flex-1">
            <div>
              <p className="text-xs text-slate-300">{t('checkMonth.real')}</p>
              <p className="whitespace-nowrap text-[13px] font-bold tabular-nums min-[360px]:text-sm sm:text-base">{fmt(view.real, currency)}</p>
            </div>
            <div>
              <p className="text-xs text-slate-300">{t('checkMonth.recorded')}</p>
              <p className="whitespace-nowrap text-[13px] font-bold tabular-nums min-[360px]:text-sm sm:text-base">{fmt(view.recorded, currency)}</p>
            </div>
            <div>
              <p className="text-xs text-slate-300">{t('checkMonth.missing')}</p>
              <p className="whitespace-nowrap text-[13px] font-bold tabular-nums min-[360px]:text-sm sm:text-base" style={{ color: view.gaps.length ? '#f3a48f' : undefined }}>
                {view.gaps.length ? `${view.missing < 0 ? '−' : '+'}${money(view.missing)}` : '0'}
              </p>
            </div>
          </div>
        ) : (
          <p className="rounded-2xl bg-white/5 p-4 text-sm text-slate-200">{t('checkMonth.no_data')}</p>
        )}

        <div className="mt-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-bold text-white" style={{ fontSize: 16, lineHeight: '24px' }}>{monthName}</h2>
            <p className="text-sm text-slate-300">
              {view.gaps.length ? t('checkMonth.days_to_check', { count: new Set(view.gaps.map((g) => g.day)).size }) : t('checkMonth.all_clear')}
            </p>
          </div>
          <div className="-mr-3 flex shrink-0">
            <button type="button" className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-200 hover:bg-white/10" aria-label={t('dashboard.map.previous_month')}
              onClick={() => { setMonthDate(addDays(view.start, -1)); setSelected(null); }}>
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <button type="button" className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-200 hover:bg-white/10 disabled:opacity-30" aria-label={t('dashboard.map.next_month')}
              disabled={isCurrentMonth} onClick={() => { setMonthDate(addDays(view.end, 1)); setSelected(null); }}>
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Inline grid: on phones the unlayered .grid rule forces a single column. */}
        <div className="mt-3 -mx-1" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4 }} role="group" aria-label={monthName}>
          {/* 2024-01-01 was a Monday: the columns run Monday to Sunday, as in the spending map. */}
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <span key={`w${i}`} aria-hidden="true" className="text-center text-xs text-slate-300">
              {format(addDays('2024-01-01', i), { weekday: 'short' }).slice(0, 3)}
            </span>
          ))}
          {view.days.map((d, i) => {
            const future = d.state === 'future';
            const isSel = d.date === day;
            return (
              <button
                key={d.date}
                type="button"
                disabled={future}
                aria-pressed={isSel}
                aria-label={`${format(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}${d.amount ? `, ${fmt(d.amount, currency)}` : ''}${d.gap ? `, ${t('checkMonth.gap_day')}` : ''}`}
                onClick={() => setSelected(d.date)}
                className={`aspect-square min-h-0 min-w-0 rounded-[10px] p-0 text-sm tabular-nums ${future ? 'text-slate-400' : d.level > 2 ? 'text-midnight' : 'text-white'} ${isSel ? 'font-bold' : ''}`}
                style={{
                  gridColumnStart: i === 0 ? view.offset + 1 : undefined,
                  background: future ? 'transparent' : LEVELS[d.level],
                  outline: isSel ? '2px solid #ffffff' : d.gap ? `2px solid ${CORAL}` : future ? '1px solid rgba(255,255,255,0.12)' : 'none',
                  outlineOffset: future ? -1 : 1,
                }}
              >
                {Number(d.date.slice(8))}
              </button>
            );
          })}
        </div>
        <p className="mt-3 flex items-center gap-2 text-xs text-slate-300">
          <span aria-hidden="true" className="inline-block h-3 w-3 rounded-[3px]" style={{ outline: `2px solid ${CORAL}`, outlineOffset: 1 }} />
          {t('checkMonth.legend_gap')}
        </p>

        <div className="mt-4 rounded-2xl bg-white/5 p-4" aria-live="polite">
          <div className="flex items-baseline justify-between gap-4">
            <p className="font-bold capitalize">{format(day, { weekday: 'long', day: 'numeric', month: 'short' })}</p>
            <p className="font-bold tabular-nums">{view.byDay[day] ? fmt(view.byDay[day].total, currency) : t('dashboard.map.no_spending')}</p>
          </div>
          <ul className="mt-2 text-sm">
            {dayItems.map((tx, i) => (
              <li key={tx.id || i} className="flex items-baseline justify-between gap-4 border-b border-white/10 py-2 last:border-0">
                <span className="min-w-0 truncate">{tx.desc || uiCategory(tx.cat)}</span>
                <span className="shrink-0 tabular-nums">−{fmt(Math.abs(tx.valor), currency)}</span>
              </li>
            ))}
            {dayGaps.map((gap) => (
              <li key={gap.key} className="py-2">
                <div className="flex items-baseline justify-between gap-4" style={{ color: '#f3a48f' }}>
                  <span className="min-w-0">{t(gap.difference < 0 ? 'checkMonth.gap_out' : 'checkMonth.gap_in')}</span>
                  <span className="shrink-0 font-bold tabular-nums">{gap.difference < 0 ? '−' : '+'}{money(gap.difference)}</span>
                </div>
                <p className="text-xs text-slate-300">
                  {t('checkMonth.gap_detail', {
                    wallet: gap.wallet,
                    from: format(new Date(gap.fromTime).toISOString().slice(0, 10), { day: 'numeric', month: 'short' }),
                    expected: fmt(gap.expected, currency),
                    actual: fmt(gap.actual, currency),
                  })}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" className="btn btn-primary" disabled={busyKey === gap.key} onClick={() => register(gap)}>
                    {t('checkMonth.register', { amount: money(gap.difference) })}
                  </button>
                  <button type="button" className="btn btn-ghost text-slate-200" disabled={busyKey === gap.key} onClick={() => ignore(gap)}>
                    {t('checkMonth.ignore')}
                  </button>
                </div>
              </li>
            ))}
            {!dayItems.length && !dayGaps.length && <li className="py-2 text-slate-300">{t('checkMonth.day_empty')}</li>}
          </ul>
          {view.gaps.length > 0 && !dayGaps.length && (
            <button type="button" className="mt-2 text-sm font-bold text-[#f3a48f] underline" onClick={() => setSelected(view.gaps[0].day)}>
              {t('checkMonth.go_to_gap', { date: format(view.gaps[0].day, { day: 'numeric', month: 'short' }) })}
            </button>
          )}
        </div>
      </section>

      {isSmsInboxSupported() && (
        <button type="button" className="btn btn-secondary w-full" disabled={syncing} onClick={sync}>
          <RefreshCw size={16} aria-hidden="true" className={syncing ? 'animate-spin' : ''} /> {t('checkMonth.sync')}
        </button>
      )}

      <form className="glass-card space-y-3 p-6" onSubmit={checkPasted}>
        <h2 className="text-base font-bold">{t('checkMonth.paste_title')}</h2>
        <p className="text-sm text-[var(--color-muted)]">{t('checkMonth.paste_help')}</p>
        <label className="block text-sm font-bold" htmlFor="check-paste-wallet">{t('checkMonth.wallet')}</label>
        <select id="check-paste-wallet" className="input w-full" value={pasteWallet} onChange={(e) => setPasteWallet(e.target.value)}>
          {PASTE_WALLETS.map((w) => <option key={w} value={w}>{w}</option>)}
        </select>
        <label className="block text-sm font-bold" htmlFor="check-paste-text">{t('checkMonth.paste_label')}</label>
        <textarea id="check-paste-text" className="input min-h-40 w-full" value={pasteText} onChange={(e) => { setPasteText(e.target.value); setPasteNote(''); }} placeholder={t('checkMonth.paste_placeholder')} />
        {pasteNote && <p className="text-sm" role="status">{pasteNote}</p>}
        <button type="submit" className="btn btn-secondary w-full" disabled={!pasteText.trim()}>
          <ClipboardPaste size={16} aria-hidden="true" /> {t('checkMonth.paste_submit')}
        </button>
      </form>
    </div>
  );
}

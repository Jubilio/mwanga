import { useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Palette } from 'lucide-react';
import { calcMonthlyTotals, fmt, getFinancialMonthKey } from '../../utils/calculations';
import {
  WEEKS, addDays, compareWithLastMonth, daysWithoutSpending, levelScale, localToday, monthDays, spendingByDay, weekDays,
} from '../../utils/spendingMap';
import { uiCategory, uiLocale } from '../../utils/uiTranslation';

const HIDDEN = '••••';
const EMPTY = 'rgba(255,255,255,0.08)';
const MAX_ITEMS = 3;

/** Dark to light on the midnight card. No gold: gold is only the ring around today. */
const THEMES = {
  ocean: ['#0f4a5f', '#14788f', '#2bb3cf', '#a5f0ff'],
  leaf: ['#1e4a2b', '#2f7a43', '#5cc17a', '#b6f5c6'],
  coral: ['#5e2c22', '#a84a35', '#f09e88', '#ffd9ce'],
  moon: ['#33475a', '#5a7289', '#a9bccd', '#ffffff'],
};
const VIEWS = ['month', 'weeks'];

function usePreference(key, allowed) {
  const [value, setValue] = useState(() => {
    let saved = null;
    try { saved = localStorage.getItem(key); } catch { /* storage unavailable */ }
    return allowed.includes(saved) ? saved : allowed[0];
  });
  const save = (next) => {
    setValue(next);
    try { localStorage.setItem(key, next); } catch { /* storage unavailable */ }
  };
  return [value, save];
}

const format = (date, options) => new Date(`${date}T12:00:00Z`).toLocaleDateString(uiLocale(), { ...options, timeZone: 'UTC' });
const short = (date, unit) => format(date, { [unit]: 'short' }).slice(0, 3);
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** Null without a month to compare, or when the total holds rent with no date to place on a day. */
function comparison({ total, previousTotal }, spent) {
  if (previousTotal <= 0 || total <= 0 || Math.abs(spent - total) >= 0.01) return null;
  const percent = Math.round((total / previousTotal - 1) * 100);
  if (Math.abs(percent) < 3) return { key: 'dashboard.map.same' };
  // "Mais 640%" says nothing useful; past double, say so in words.
  if (percent > 100) return { key: 'dashboard.map.more_than_double' };
  return { key: percent < 0 ? 'dashboard.map.less' : 'dashboard.map.more', percent: Math.abs(percent) };
}

function ArrowButton({ icon: Icon, ...props }) {
  return (
    <button type="button" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-200 hover:bg-white/10 disabled:opacity-30" {...props}>
      <Icon size={20} aria-hidden="true" />
    </button>
  );
}

const ring = (day, selected) => {
  if (day.date === selected) return '2px solid #ffffff';
  if (day.state === 'today') return '2px solid var(--color-gold-light)';
  return day.state === 'future' ? '1px solid rgba(255,255,255,0.12)' : 'none';
};

/**
 * The spending map: one square per day, brighter when more was spent, as in GitHub's commit
 * graph. Two views (the month, or the last 17 weeks) and a choice of colours, both remembered
 * on this device. Tapping a day shows what was spent.
 */
export default function SpendingMap({ transactions, rentals, startDay, currency, showBalance, t }) {
  const today = localToday();
  const [view, setView] = usePreference('mwanga-map-view', VIEWS);
  const [theme, setTheme] = usePreference('mwanga-map-theme', Object.keys(THEMES));
  const [choosing, setChoosing] = useState(false);
  const [selected, setSelected] = useState(today);
  const gridRef = useRef(null);

  const byDay = useMemo(() => spendingByDay(transactions), [transactions]);
  const weeks = useMemo(() => weekDays(byDay, today), [byDay, today]);
  const level = useMemo(() => levelScale(weeks), [weeks]);
  const month = useMemo(() => monthDays(byDay, selected, today, startDay), [byDay, selected, today, startDay]);

  const monthly = view === 'month';
  const days = monthly ? month.days : weeks;
  const firstRecord = Object.keys(byDay).sort()[0] || today;
  const firstDay = monthly ? monthDays(byDay, firstRecord < today ? firstRecord : today, today, startDay).start : weeks[0].date;
  const isCurrentMonth = today >= month.start && today <= month.end;
  const monthKey = getFinancialMonthKey(selected, startDay);
  const spent = monthly
    ? calcMonthlyTotals(transactions, monthKey, rentals, startDay).totalExpenses
    : weeks.reduce((sum, day) => sum + day.amount, 0);
  const versus = monthly && isCurrentMonth && showBalance ? comparison(compareWithLastMonth(byDay, today, startDay), spent) : null;
  const free = daysWithoutSpending(byDay, days);

  const colours = [EMPTY, ...THEMES[theme]];
  const money = (value) => (showBalance ? fmt(value, currency) : HIDDEN);
  const fill = (day) => (day.state === 'future' ? 'transparent' : colours[showBalance ? level(day.amount) : 0]);
  const speak = (day) => `${format(day.date, { weekday: 'long', day: 'numeric', month: 'long' })}, ${day.amount > 0 ? money(day.amount) : t('dashboard.map.no_spending')}`;

  const select = (date) => setSelected(date > today ? today : date < firstDay ? firstDay : date);
  const changeView = (next) => {
    setView(next);
    if (next === 'weeks' && selected < weeks[0].date) setSelected(today);
  };
  const goToMonth = (date) => setSelected(getFinancialMonthKey(date, startDay) === getFinancialMonthKey(today, startDay)
    ? today : monthDays(byDay, date, today, startDay).start);
  const onGridKey = (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!step) return;
    event.preventDefault();
    const target = gridRef.current.querySelector(`[data-date="${addDays(selected, step)}"]:not(:disabled)`);
    if (!target) return;
    select(target.dataset.date);
    target.focus();
  };

  // The month key names the month; its first day can fall in the month before.
  const monthDate = `${monthKey}-01`;
  const monthName = capital(format(monthDate, monthKey.slice(0, 4) === today.slice(0, 4) ? { month: 'long' } : { month: 'long', year: 'numeric' }));
  const detail = byDay[selected];
  const items = detail?.items || [];

  return (
    <section aria-label={t('dashboard.map.title')} className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div role="group" aria-label={t('dashboard.map.view')} className="flex rounded-xl bg-white/5 p-1">
          {VIEWS.map(id => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => changeView(id)}
              className={`min-h-11 rounded-lg px-4 text-sm font-bold ${view === id ? 'bg-white/15 text-white' : 'text-slate-300 hover:text-white'}`}
            >
              {t(`dashboard.map.views.${id}`)}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-expanded={choosing}
          aria-label={t('dashboard.map.choose_theme')}
          onClick={() => setChoosing(!choosing)}
          className={`-mr-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl hover:text-white ${choosing ? 'bg-white/10 text-white' : 'text-slate-300'}`}
        >
          <Palette size={18} aria-hidden="true" />
        </button>
      </div>

      {choosing && (
        <div role="group" aria-label={t('dashboard.map.theme')} className="flex flex-wrap gap-2">
          {Object.entries(THEMES).map(([id, palette]) => (
            <button
              key={id}
              type="button"
              aria-pressed={theme === id}
              onClick={() => setTheme(id)}
              className={`flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm ${theme === id ? 'bg-white/15 font-bold text-white' : 'bg-white/5 text-slate-300 hover:text-white'}`}
            >
              <span aria-hidden="true" className="flex gap-1">
                {palette.slice(1).map(colour => <span key={colour} className="h-3 w-3 rounded-[3px]" style={{ background: colour }} />)}
              </span>
              {t(`dashboard.map.themes.${id}`)}
            </button>
          ))}
        </div>
      )}

      <div>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            {/* Inline size: the unlayered h2 rule beats Tailwind. */}
            <h2 className="font-bold text-white" style={{ fontSize: 16, lineHeight: '24px' }}>{monthly ? monthName : t('dashboard.map.last_months')}</h2>
            <p className="text-sm text-slate-300">
              {spent > 0 ? t('dashboard.map.spent', { amount: money(spent) }) : t('dashboard.map.empty')}
            </p>
          </div>
          {monthly && (
            <div className="-mr-3 flex shrink-0">
              <ArrowButton icon={ChevronLeft} aria-label={t('dashboard.map.previous_month')} disabled={month.start <= firstDay} onClick={() => goToMonth(addDays(month.start, -1))} />
              <ArrowButton icon={ChevronRight} aria-label={t('dashboard.map.next_month')} disabled={isCurrentMonth} onClick={() => goToMonth(addDays(month.end, 1))} />
            </div>
          )}
        </div>
        {versus && <p className="text-sm text-slate-300">{t(versus.key, { percent: versus.percent })}</p>}
      </div>

      {monthly ? (
        // Inline grids: on phones the unlayered .grid rule forces a single column.
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4 }} className="-mx-2" ref={gridRef} onKeyDown={onGridKey} role="group" aria-label={monthName}>
          {weeks.slice(0, 7).map(day => <span key={day.date} aria-hidden="true" className="text-center text-xs text-slate-300">{short(day.date, 'weekday')}</span>)}
          {month.days.map((day, i) => {
            const bright = showBalance && level(day.amount) > 2;
            return (
              <button
                key={day.date}
                type="button"
                data-date={day.date}
                disabled={day.state === 'future'}
                aria-label={speak(day)}
                aria-pressed={day.date === selected}
                aria-current={day.state === 'today' ? 'date' : undefined}
                tabIndex={day.date === selected ? 0 : -1}
                onClick={() => setSelected(day.date)}
                // Seven columns cannot be 44px wide on a small phone; the 44px arrows below reach every day too.
                className={`aspect-square min-h-0 min-w-0 rounded-[10px] p-0 text-sm tabular-nums ${day.state === 'future' ? 'text-slate-400' : bright ? 'text-midnight' : 'text-white'} ${day.date === selected || day.state === 'today' ? 'font-bold' : ''}`}
                style={{ gridColumnStart: i === 0 ? month.offset + 1 : undefined, background: fill(day), outline: ring(day, selected), outlineOffset: day.state === 'future' ? -1 : 1 }}
              >
                {Number(day.date.slice(8))}
              </button>
            );
          })}
        </div>
      ) : (
        <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: `24px repeat(${WEEKS}, minmax(0, 1fr))`, gap: 3 }} className="text-[11px] leading-none text-slate-300">
          {weeks.map((day, i) => {
            const isFirst = day.date.slice(8) === '01';
            // The column's week holds the 1st: name the month above it.
            return isFirst && <span key={day.date} className="whitespace-nowrap pb-1" style={{ gridRow: 1, gridColumn: `${Math.floor(i / 7) + 2} / span 3` }}>{short(day.date, 'month')}</span>;
          })}
          {[0, 2, 4, 6].map(row => <span key={row} className="self-center" style={{ gridRow: row + 2, gridColumn: 1 }}>{short(weeks[row].date, 'weekday')}</span>)}
          {/* Squares this small are a shortcut for the finger; the arrows below do the same for everyone. */}
          {weeks.map((day, i) => (
            <span
              key={day.date}
              data-date={day.date}
              title={day.state === 'future' ? undefined : speak(day)}
              onClick={() => select(day.date)}
              className="aspect-square cursor-pointer rounded-[3px]"
              style={{ gridRow: (i % 7) + 2, gridColumn: Math.floor(i / 7) + 2, background: fill(day), outline: ring(day, selected), outlineOffset: day.state === 'future' ? -1 : 1 }}
            />
          ))}
        </div>
      )}

      {showBalance && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
          <span>{free > 0 && t('dashboard.map.free_days', { count: free })}</span>
          <span className="flex items-center gap-1">
            {t('dashboard.map.legend_less')}
            {colours.map(colour => <span key={colour} aria-hidden="true" className="h-3 w-3 rounded-[3px]" style={{ background: colour }} />)}
            {t('dashboard.map.legend_more')}
          </span>
        </div>
      )}

      <div className="rounded-2xl bg-white/5 px-4 pb-4 pt-2">
        <div className="-mx-3 flex items-center justify-between">
          <ArrowButton icon={ChevronLeft} aria-label={t('dashboard.map.previous_day')} disabled={selected <= firstDay} onClick={() => select(addDays(selected, -1))} />
          <div className="min-w-0 text-center" aria-live="polite">
            <p className="text-sm text-slate-300">
              {selected === today && `${t('dashboard.map.today')}, `}
              {format(selected, { weekday: selected === today ? undefined : 'long', day: 'numeric', month: 'long' })}
            </p>
            <p className="text-xl font-bold tabular-nums text-white">{detail ? money(detail.total) : t('dashboard.map.no_spending')}</p>
          </div>
          <ArrowButton icon={ChevronRight} aria-label={t('dashboard.map.next_day')} disabled={selected >= today} onClick={() => select(addDays(selected, 1))} />
        </div>
        {items.length > 0 && (
          <ul className="mt-2 space-y-2 text-sm">
            {items.slice(0, MAX_ITEMS).map((tx, i) => (
              <li key={tx.id || i} className="flex items-baseline justify-between gap-4">
                <span className="min-w-0">
                  <span className="block truncate text-white">{tx.desc || uiCategory(tx.cat)}</span>
                  {tx.desc && tx.cat && <span className="block text-xs text-slate-300">{uiCategory(tx.cat)}</span>}
                </span>
                <span className="shrink-0 font-bold tabular-nums text-white">{money(Math.abs(tx.valor))}</span>
              </li>
            ))}
            {items.length > MAX_ITEMS && <li className="text-xs text-slate-300">{t('dashboard.map.more_items', { count: items.length - MAX_ITEMS })}</li>}
          </ul>
        )}
      </div>
    </section>
  );
}

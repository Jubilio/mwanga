const { getCycleComparison, formatCycleAnswer } = require('./advisor/cycleComparison');
const { loadSnapshot } = require('./advisor/advisorData');
const { todayMz, forecastBalance } = require('./advisor/advisorRules');
const { detectQuickTransaction } = require('./binthActions');

const INCREASE = /\b(?:subir|subiu|subiram|aumentar|aumentou|aumentaram|mais|rose|risen|increased?|went up|more)\b/;
const CHANGE = /\b(?:mudou|mudaram|variou|variaram|baixou|baixaram|desceu|desceram|diminuiu|diminuiram|menos|diferenca|compara(?:r|cao)?|changed?|fell|dropped|less|difference|compar(?:e|ison))\b/;
const CYCLE_QUESTION = /\b(?:o que mudou (?:neste|no meu) (?:ciclo|mes)|what changed (?:in )?this (?:cycle|month))\b/;
const INCOME = /\b(?:proxim[ao] (?:entrada|salario|receita)|payday|pay day|next (?:income|salary|paycheck))\b/;
const BALANCE = /\b(?:saldo|dinheiro|balance|money|cash)\b/;
const BALANCE_FORECAST = /\b(?:(?:previsao|projec{1,2}ao) (?:de|do) (?:meu )?saldo|balance forecast|forecast (?:my|the) balance)$/;
const UNTIL_INCOME = /\b(?:chego|chega[rs]?|sobrar?|make it|get by|run out|will i have enough)\b/;
const ACTION_REQUEST = /(?:^|[.!?]\s*|\be\s+|\band\s+)(?:por favor\s+|please\s+)?(?:regist[ae]|adicion[ae]|anot[ae]|cri[ae]|apag[ae]|elimin[ae]|record|add|create|delete)\b/;

function asksAboutCycle(clause) {
  if (CYCLE_QUESTION.test(clause)) return true;
  return (INCREASE.test(clause) || CHANGE.test(clause))
    && /\b(?:ciclo|mes|cycle|month)\b/.test(clause)
    && /\b(?:despesas?|gastos?|gastei|spend(?:ing)?|spent|expenses?)\b/.test(clause);
}

function asksForForecast(clause) {
  return BALANCE_FORECAST.test(clause) || (INCOME.test(clause) && (BALANCE.test(clause) || UNTIL_INCOME.test(clause)));
}

function financialRoute(message) {
  const text = message.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  const clauses = text.split(/[.!?;]+|\b(?:e|and)\b/).map(clause => clause.trim());
  const cycleClause = clauses.find(asksAboutCycle);
  const forecast = clauses.some(asksForForecast);
  if ((!cycleClause && !forecast) || ACTION_REQUEST.test(text) || detectQuickTransaction(message)) return null;
  return { comparison: Boolean(cycleClause), forecast, increase: Boolean(cycleClause && INCREASE.test(cycleClause)) };
}

const unavailable = {
  cycleComparison: {
    pt: 'Não consegui consultar a comparação de ciclos agora.',
    en: 'I could not retrieve the cycle comparison right now.',
  },
  forecastBalance: {
    pt: 'Não consegui consultar a previsão de saldo agora.',
    en: 'I could not retrieve the balance forecast right now.',
  },
};

async function getForecastAnswer(householdId, userId, today, language) {
  const snapshot = await loadSnapshot(householdId, userId, today, { strict: true });
  const en = language === 'en';
  if (!snapshot.hasRecordedBalance) return { message: en
    ? 'Add or confirm a balance in Mwanga so I can forecast whether it will last until your next income.'
    : 'Regista ou confirma um saldo no Mwanga para eu poder calcular se chega até à próxima entrada.' };

  const forecast = forecastBalance(snapshot, today);
  if (!forecast.nextIncome) return { message: en
    ? 'Add your next income date in Today so I can forecast whether your balance will last until then.'
    : 'Indica a data da próxima entrada no ecrã Hoje para eu poder prever se o saldo chega até lá.' };

  const date = day => day.split('-').reverse().join('/');
  const money = amount => amount.toLocaleString(en ? 'en-GB' : 'pt-MZ', { maximumFractionDigits: 2 }) + ' MT';
  const estimated = forecast.incomeDateSource === 'estimated';
  const horizon = en
    ? `before your ${estimated ? 'estimated ' : ''}next income (${date(forecast.nextIncome)})`
    : `antes da próxima entrada${estimated ? ' estimada' : ''} (${date(forecast.nextIncome)})`;
  const { shortfall } = forecast;
  if (!shortfall) return { message: en
    ? `Your projected balance is ${money(forecast.endBalance)} ${horizon}.`
    : `A previsão é de sobrarem ${money(forecast.endBalance)} ${horizon}.` };

  const [payment] = shortfall.commitments;
  const cause = shortfall.commitments.length === 1 && payment.label
    ? (en ? ` after paying ${payment.label}` : ` após o pagamento de ${payment.label}`) : '';
  return {
    message: en
      ? `The forecast shows a shortfall of ${money(shortfall.amount)} on ${date(shortfall.date)}${cause}, ${horizon}.`
      : `A previsão indica que podem faltar ${money(shortfall.amount)} em ${date(shortfall.date)}${cause}, ${horizon}.`,
    warning: true,
  };
}

async function answerFinancialQuestion({ message, householdId, userId, language }) {
  const route = financialRoute(message);
  if (!route) return null;

  const today = todayMz();
  const work = [];
  if (route.comparison) {
    const answer = getCycleComparison(householdId, today)
      .then(result => ({ message: formatCycleAnswer(result, language, route.increase) }));
    work.push({ tool: 'cycleComparison', answer });
  }
  if (route.forecast) work.push({ tool: 'forecastBalance', answer: getForecastAnswer(householdId, userId, today, language) });

  const results = await Promise.allSettled(work.map(item => item.answer));
  const errors = [];
  const answers = results.map((result, i) => {
    if (result.status === 'fulfilled') return result.value;
    const { tool } = work[i];
    errors.push(`${tool}:unavailable`);
    return { message: unavailable[tool][language] };
  });
  return {
    message: answers.map(answer => answer.message).join('\n\n'),
    warning: answers.some(answer => answer.warning),
    tool: work.map(item => item.tool).join('+'),
    errors,
  };
}

module.exports = { answerFinancialQuestion };

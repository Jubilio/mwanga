jest.mock('../config/db', () => ({ db: { execute: jest.fn().mockResolvedValue({ rows: [] }) } }));
jest.mock('../services/notificationRead.service', () => ({ getNotificationReadValue: jest.fn().mockResolvedValue(false) }));
jest.mock('../config/redis', () => ({ redis: null }));
jest.mock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), debug: jest.fn(), error: jest.fn() }));
jest.mock('../services/toolRegistry', () => ({ getToolsSchema: jest.fn().mockReturnValue([]), executeTool: jest.fn().mockResolvedValue({ data: { balance: 100 } }) }));
const { callBinth } = require('../services/binthService');
const tools = require('../services/toolRegistry');
const response = parts => ({ ok: true, json: async () => ({ candidates: [{ content: { parts } }] }) });
beforeEach(() => { jest.clearAllMocks(); global.fetch = jest.fn(); });
afterEach(() => { delete global.fetch; });
test('keeps tool calls in the authenticated household despite model arguments', async () => {
  fetch.mockResolvedValueOnce(response([{ functionCall: { name: 'calculateLiquidityRisk', args: { householdId: 999 } } }]))
    .mockResolvedValueOnce(response([{ text: '{"message":"Hello!","quick_actions":[]}' }]));
  await callBinth({ messages: [{ role: 'user', content: 'Review spending' }], householdId: 7, userId: 3, apiKey: 'test-key', provider: 'gemini', language: 'en' });
  expect(tools.executeTool).toHaveBeenCalledWith('calculateLiquidityRisk', { householdId: 7 });
  const payload = JSON.parse(fetch.mock.calls[0][1].body);
  expect(payload.system_instruction.parts[0].text).toContain('OUTPUT LANGUAGE: English');
});
const keyOf = call => JSON.stringify(call[1].headers);
const ownerEnv = ['NODE_ENV', 'GEMINI_API_KEY', 'GROQ_API_KEY', 'OPENROUTER_API_KEY', 'AI_CREDENTIALS_ENCRYPTION_KEY'];
let savedEnv;
beforeEach(() => { savedEnv = Object.fromEntries(ownerEnv.map(k => [k, process.env[k]])); });
afterEach(() => { for (const k of ownerEnv) { if (savedEnv[k] === undefined) delete process.env[k]; else process.env[k] = savedEnv[k]; } });
function savePersonal(provider, key = 'personal-secret-key') {
  const { db } = require('../config/db');
  const settings = require('../services/aiSettings.service');
  process.env.AI_CREDENTIALS_ENCRYPTION_KEY = 'ab'.repeat(32);
  db.execute.mockResolvedValueOnce({ rows: [{ value: JSON.stringify(settings.encrypt(key, 7, 3, provider)) }] });
}
const failing = (status, text) => ({ ok: false, status, text: async () => text });
const groqOk = text => ({ ok: true, json: async () => ({ choices: [{ message: { content: text } }] }) });

test('answers the financial-cycle comparison directly from household data', async () => {
  const { db } = require('../config/db');
  db.execute.mockResolvedValueOnce({ rows: [{ value: '25' }] }).mockResolvedValueOnce({ rows: [] });
  const result = await callBinth({ messages: [{ role: 'user', content: 'O que mudou neste ciclo?' }],
    householdId: 7, userId: 3, language: 'pt', apiKey: 'test-key' });
  expect(result.message).toContain('histórico suficiente');
  expect(db.execute.mock.calls[0][0].args).toEqual([7]);
  expect(fetch).not.toHaveBeenCalled();
});

describe('Binth financial router', () => {
  const { db } = require('../config/db');
  const { getToday } = require('../services/advisor/advisor.service');
  const question = 'O que fez subir as minhas despesas neste ciclo e corro o risco de ficar sem saldo antes da próxima entrada?';
  const transactions = [
    { date: '2026-11-02', type: 'renda', category: 'rent', amount: 800 },
    { date: '2026-11-04', type: 'despesa', category: 'food', amount: 100 },
    { date: '2026-11-05', type: 'despesa', category: 'transport', amount: 100 },
    { date: '2026-12-04', type: 'despesa', category: 'food', amount: 600 },
    { date: '2026-12-05', type: 'despesa', category: 'transport', amount: 500 },
  ];

  const ask = (content = question, language = 'pt') => callBinth({
    messages: [{ role: 'user', content }], householdId: 7, userId: 3, language, countTowardsQuota: true,
  });

  function setHousehold({ balance = 1000, nextIncome = '2026-12-20', history = true, fail = null } = {}) {
    db.execute.mockImplementation(async ({ sql }) => {
      if (sql.startsWith('SELECT 1 FROM transactions')) {
        if (fail === 'comparison') throw new Error('Unavailable');
        return { rows: history ? [{}] : [] };
      }
      if (sql.includes('CAST(date AS TEXT) AS date')) return { rows: transactions };
      if (sql.includes('ORDER BY date ASC, id ASC')) {
        if (fail === 'forecast') throw new Error('Unavailable');
        return { rows: transactions };
      }
      if (sql.includes('current_balance FROM accounts')) return { rows: balance === null ? [] : [{ current_balance: balance }] };
      if (sql.includes('FROM xitique_contributions')) return { rows: [{ due_date: '2026-12-14', amount: 1200, name: 'Xitique do bairro' }] };
      if (sql.includes("'next_income_date'")) return { rows: nextIncome ? [{ key: 'next_income_date', value: nextIncome }] : [] };
      return { rows: [] };
    });
  }

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-10T07:00:00Z'));
  });
  afterEach(() => {
    jest.useRealTimers();
    db.execute.mockReset().mockResolvedValue({ rows: [] });
  });

  test('combines the largest increase with the shortfall shown in Today using the session household', async () => {
    setHousehold();
    const result = await ask(question + ' O meu agregado é 999.');
    const reads = db.execute.mock.calls.map(([query]) => query).filter(query => query.sql?.startsWith('SELECT'));
    expect(reads).not.toHaveLength(0);
    expect(reads.every(({ args }) => args.includes(7) && !args.includes(999))).toBe(true);
    const { forecast } = await getToday(7, 3);
    const amount = forecast.shortfall.amount.toLocaleString('pt-MZ', { maximumFractionDigits: 2 });

    const [cycle, balance] = result.message.split('\n\n');
    expect(cycle).toContain('Comparei 10 dias');
    expect(cycle).toContain('maior aumento foi Alimentação');
    expect(cycle).toContain('500,00 MT');
    expect(balance).toContain(amount + ' MT em 14/12/2026');
    expect(balance).toContain('Xitique do bairro');
    expect(balance).toContain('20/12/2026');
    expect(result.insight_type).toBe('warning');
    expect(result.pending_action).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  test('keeps a forecast in English when there is no comparison history', async () => {
    setHousehold({ history: false, balance: 5000 });
    const result = await ask('What changed this cycle, and will my balance last until my next income?', 'en');
    expect(result.message).toContain('not enough transaction history');
    expect(result.message).toContain('Your projected balance is');
    expect(result.message).toContain('20/12/2026');
    expect(fetch).not.toHaveBeenCalled();
  });

  test('keeps the forecast when the comparison query fails', async () => {
    setHousehold({ fail: 'comparison' });
    const result = await ask();
    expect(result.message).toContain('Não consegui consultar a comparação');
    expect(result.message).toContain('14/12/2026');
    expect(fetch).not.toHaveBeenCalled();
  });

  test.each([
    [{ nextIncome: null }, 'Indica a data da próxima entrada'],
    [{ balance: null }, 'Regista ou confirma um saldo'],
    [{ fail: 'forecast' }, 'Não consegui consultar a previsão'],
  ])('keeps the comparison when the forecast needs data or fails (%j)', async (fixture, notice) => {
    setHousehold(fixture);
    const result = await ask();
    expect(result.message).toContain('Comparei 10 dias');
    expect(result.message).toContain(notice);
    expect(result.insight_type).toBe('info');
    expect(fetch).not.toHaveBeenCalled();
  });

  test('can answer the forecast alone without reading the cycle comparison', async () => {
    setHousehold();
    const result = await ask('O saldo chega até ao próximo salário?');
    expect(result.message).toContain('14/12/2026');
    expect(db.execute.mock.calls.some(([query]) => query.sql?.startsWith('SELECT 1 FROM transactions'))).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });

  test('can combine an explicit cycle comparison and forecast without a date in the prompt', async () => {
    setHousehold();
    const result = await ask('Compara os gastos deste ciclo e dá-me a previsão de saldo.');
    expect(result.message).toContain('Comparei 10 dias');
    expect(result.message).toContain('20/12/2026');
    expect(fetch).not.toHaveBeenCalled();
  });

  test('lets the existing chat flow handle a transaction report that also asks about the balance', async () => {
    fetch.mockRejectedValue(new Error('Unavailable'));
    const result = await ask('Gastei 500 no chapa. O saldo chega até ao próximo salário?');
    expect(result.pending_action?.action).toBe('add_transaction');
    expect(db.execute.mock.calls.some(([query]) => query.sql?.includes("'next_income_date'"))).toBe(false);
  });
});

test('never forwards a personal key to another provider on failure', async () => {
  fetch.mockRejectedValue(new Error('Unavailable'));
  const result = await callBinth({ messages: [{ role: 'user', content: 'Review spending' }], householdId: 7, userId: 3, apiKey: 'test-key', provider: 'gemini', language: 'en' });
  const withKey = fetch.mock.calls.filter(call => keyOf(call).includes('test-key'));
  expect(withKey).toHaveLength(1);
  expect(withKey[0][0]).toContain('generativelanguage.googleapis.com');
  expect(result.data.local_intelligence).toBe(true);
  expect(result.message).toContain('Record income');
});
test('automatically uses the saved personal provider and never forwards it elsewhere', async () => {
  savePersonal('groq');
  fetch.mockRejectedValue(new Error('Unavailable'));
  await callBinth({ messages: [{ role: 'user', content: 'Review spending' }], householdId: 7, userId: 3, language: 'en' });
  expect(fetch.mock.calls[0][0]).toBe('https://api.groq.com/openai/v1/chat/completions');
  expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer personal-secret-key');
  const leaked = fetch.mock.calls.slice(1).filter(call => keyOf(call).includes('personal-secret-key'));
  expect(leaked).toHaveLength(0);
});
test('falls back to Mwanga keys when the personal key runs out of credits, and says so', async () => {
  process.env.NODE_ENV = 'production'; process.env.GROQ_API_KEY = 'owner-groq';
  delete process.env.GEMINI_API_KEY; delete process.env.OPENROUTER_API_KEY;
  savePersonal('gemini');
  fetch.mockResolvedValueOnce(failing(429, '{"error":{"status":"RESOURCE_EXHAUSTED","message":"quota exceeded"}}'))
    .mockResolvedValueOnce(groqOk('{"message":"Resposta da Binth","quick_actions":[]}'));
  const result = await callBinth({ messages: [{ role: 'user', content: 'Oi' }], householdId: 7, userId: 3 });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer owner-groq');
  expect(result.message).toBe('Resposta da Binth');
  expect(result.data.ai_notice).toBe('personal_no_credits');
});
test('an OpenRouter personal key without credits retries the free model with the same key', async () => {
  process.env.NODE_ENV = 'production';
  delete process.env.GEMINI_API_KEY; delete process.env.GROQ_API_KEY; delete process.env.OPENROUTER_API_KEY;
  savePersonal('openrouter');
  fetch.mockResolvedValueOnce(failing(402, '{"error":{"message":"Insufficient credits"}}'))
    .mockResolvedValueOnce(groqOk('{"message":"Free!","quick_actions":[]}'));
  const result = await callBinth({ messages: [{ role: 'user', content: 'Oi' }], householdId: 7, userId: 3 });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(JSON.parse(fetch.mock.calls[1][1].body).models).toContain('openrouter/free');
  expect(fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer personal-secret-key');
  expect(result.message).toBe('Free!');
  expect(result.data.ai_notice).toBeUndefined();
});
test('reports service_no_credits when Mwanga keys are out of credits and no personal key exists', async () => {
  process.env.NODE_ENV = 'production'; process.env.OPENROUTER_API_KEY = 'owner-or';
  delete process.env.GEMINI_API_KEY; delete process.env.GROQ_API_KEY;
  fetch.mockResolvedValue(failing(402, 'Insufficient credits'));
  const result = await callBinth({ messages: [{ role: 'user', content: 'Oi' }], householdId: 7, userId: 3 });
  expect(result.data.ai_status).toEqual({ state: 'offline', reason: 'service_no_credits', has_personal_key: false });
});
test('classifies provider errors', () => {
  const { classifyProviderError } = require('../services/binthService');
  expect(classifyProviderError(402, '')).toBe('no_credits');
  expect(classifyProviderError(429, 'RESOURCE_EXHAUSTED')).toBe('no_credits');
  expect(classifyProviderError(401, '')).toBe('rejected');
  expect(classifyProviderError(429, 'slow down')).toBe('rate_limited');
  expect(classifyProviderError(500, 'boom')).toBe('unavailable');
});
test('sends the tool result back inside the user turn and returns the final answer', async () => {
  fetch.mockResolvedValueOnce(response([{ functionCall: { name: 'calculateLiquidityRisk', args: {} } }]))
    .mockResolvedValueOnce(response([{ text: '{"message":"Tens 2 meses de folga.","quick_actions":[]}' }]));
  const result = await callBinth({ messages: [{ role: 'user', content: 'Estou bem?' }], householdId: 7, userId: 3, apiKey: 'test-key', provider: 'gemini' });
  const second = JSON.parse(fetch.mock.calls[1][1].body);
  const last = second.contents[second.contents.length - 1];
  expect(last.role).toBe('user');
  expect(last.parts[0].text).toContain('Estou bem?');
  expect(last.parts[0].text).toContain('"balance":100');
  expect(second.contents.some(c => c.role === 'model' && !c.parts[0].text)).toBe(false);
  expect(result.message).toBe('Tens 2 meses de folga.');
});
test('an empty AI answer moves on instead of showing a placeholder', async () => {
  fetch.mockResolvedValueOnce(response([{ text: '' }]));
  fetch.mockRejectedValue(new Error('Unavailable'));
  const result = await callBinth({ messages: [{ role: 'user', content: 'Oi' }], householdId: 7, userId: 3, apiKey: 'test-key', provider: 'gemini' });
  expect(result.message).not.toContain('Estou a processar');
  expect(result.data.local_intelligence).toBe(true);
});
test('a proposal tool goes straight to a confirmation card without a second AI call', async () => {
  tools.executeTool.mockResolvedValueOnce({ success: true, proposal: { action: 'add_transaction', payload: { tipo: 'despesa', valor: 500, desc: 'Chapa', cat: 'transport', data: '2026-11-03' } } });
  fetch.mockResolvedValueOnce(response([{ functionCall: { name: 'proposeTransaction', args: { type: 'despesa', amount: 500, description: 'Chapa' } } }]));
  const result = await callBinth({ messages: [{ role: 'user', content: 'gastei 500 no chapa' }], householdId: 7, userId: 3, apiKey: 'test-key', provider: 'gemini' });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(result.pending_action.action).toBe('add_transaction');
  expect(result.message).toContain('Chapa');
});
test('without AI, "gastei 500 no chapa" still gets a confirmation card', async () => {
  fetch.mockRejectedValue(new Error('Unavailable'));
  const result = await callBinth({ messages: [{ role: 'user', content: 'gastei 500 no chapa' }], householdId: 7, userId: 3, apiKey: 'test-key', provider: 'gemini' });
  expect(result.pending_action.payload).toMatchObject({ valor: 500, cat: 'transport' });
});
test('a personal key whose model rejects tools still answers (retries without tools)', async () => {
  tools.getToolsSchema.mockReturnValue([{ type: 'function', function: { name: 'calculateLiquidityRisk', description: 'x', parameters: { type: 'object', properties: { periodDays: { type: 'number' } } } } }]);
  savePersonal('openrouter');
  fetch.mockResolvedValueOnce(failing(404, '{"error":{"message":"No endpoints found that support tool use"}}'))
    .mockResolvedValueOnce(groqOk('{"message":"Resposta com a tua chave","quick_actions":[]}'));
  const result = await callBinth({ messages: [{ role: 'user', content: 'Oi' }], householdId: 7, userId: 3 });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer personal-secret-key');
  expect(JSON.parse(fetch.mock.calls[1][1].body).tools).toBeUndefined();
  expect(result.message).toBe('Resposta com a tua chave');
  expect(result.data?.ai_notice).toBeUndefined();
  tools.getToolsSchema.mockReturnValue([]);
});
test('when the personal key fails, the reason from the provider is shown and Mwanga still answers', async () => {
  process.env.NODE_ENV = 'production'; process.env.GROQ_API_KEY = 'owner-groq';
  delete process.env.GEMINI_API_KEY; delete process.env.OPENROUTER_API_KEY;
  savePersonal('openrouter', 'sk-or-v1-secretsecret');
  fetch.mockResolvedValueOnce(failing(400, '{"error":{"message":"google/gemini-3.5-flash-lite is not a valid model ID"}}'))
    .mockResolvedValueOnce(failing(400, '{"error":{"message":"google/gemini-3.5-flash is not a valid model ID"}}'))
    .mockResolvedValueOnce(failing(404, '{"error":{"message":"No endpoints found for meta-llama/llama-3.3-70b-instruct:free"}}'))
    .mockResolvedValueOnce(groqOk('{"message":"Resposta","quick_actions":[]}'));
  const result = await callBinth({ messages: [{ role: 'user', content: 'Oi' }], householdId: 7, userId: 3 });
  expect(result.message).toBe('Resposta');
  expect(result.data.ai_notice).toBe('personal_unavailable');
  expect(result.data.ai_detail).toContain('not a valid model ID');
  expect(result.data.ai_detail).not.toContain('secret');
});
test('a withdrawn ":free" slug in OPENROUTER_MODEL is ignored for the paid attempt', async () => {
  process.env.OPENROUTER_MODEL = 'qwen/qwen-2.5-7b-instruct:free';
  savePersonal('openrouter');
  fetch.mockResolvedValueOnce(groqOk('{"message":"Ok","quick_actions":[]}'));
  await callBinth({ messages: [{ role: 'user', content: 'Oi' }], householdId: 7, userId: 3 });
  expect(JSON.parse(fetch.mock.calls[0][1].body).model).toBe('google/gemini-3.5-flash-lite');
  delete process.env.OPENROUTER_MODEL;
});
test('a shut-down model left in an env var is ignored', async () => {
  process.env.OPENROUTER_MODEL = 'google/gemini-2.5-flash';
  savePersonal('openrouter');
  fetch.mockResolvedValueOnce(groqOk('{"message":"Ok","quick_actions":[]}'));
  await callBinth({ messages: [{ role: 'user', content: 'Oi' }], householdId: 7, userId: 3 });
  const body = JSON.parse(fetch.mock.calls[0][1].body);
  expect(body.model).toBe('google/gemini-3.5-flash-lite');
  expect(body.reasoning).toEqual({ effort: 'low', exclude: true });
  delete process.env.OPENROUTER_MODEL;
});
test('a withdrawn OpenRouter model is retried once with the next model', async () => {
  process.env.NODE_ENV = 'production';
  delete process.env.GEMINI_API_KEY; delete process.env.GROQ_API_KEY; delete process.env.OPENROUTER_API_KEY;
  savePersonal('openrouter');
  fetch.mockResolvedValueOnce(failing(404, '{"error":{"message":"google/gemini-3.5-flash-lite is no longer available on OpenRouter: no provider serves this model anymore."}}'))
    .mockResolvedValueOnce(groqOk('{"message":"Ok 3.5","quick_actions":[]}'));
  const result = await callBinth({ messages: [{ role: 'user', content: 'Oi' }], householdId: 7, userId: 3 });
  expect(JSON.parse(fetch.mock.calls[1][1].body).model).toBe('google/gemini-3.5-flash');
  expect(result.message).toBe('Ok 3.5');
});
test('Groq uses gpt-oss even if GROQ_MODEL still names the retired Llama', async () => {
  process.env.GROQ_MODEL = 'llama-3.1-8b-instant';
  savePersonal('groq');
  fetch.mockResolvedValueOnce(groqOk('{"message":"Ok","quick_actions":[]}'));
  await callBinth({ messages: [{ role: 'user', content: 'Oi' }], householdId: 7, userId: 3 });
  expect(JSON.parse(fetch.mock.calls[0][1].body).model).toBe('openai/gpt-oss-20b');
  delete process.env.GROQ_MODEL;
});
test('a missing model is not retried as a tools problem', async () => {
  tools.getToolsSchema.mockReturnValue([{ type: 'function', function: { name: 'x', description: 'x', parameters: { type: 'object', properties: { a: { type: 'string' } } } } }]);
  process.env.NODE_ENV = 'production';
  delete process.env.GEMINI_API_KEY; delete process.env.GROQ_API_KEY; delete process.env.OPENROUTER_API_KEY;
  savePersonal('groq');
  fetch.mockResolvedValue(failing(404, '{"error":{"message":"The model llama-x does not exist"}}'));
  const result = await callBinth({ messages: [{ role: 'user', content: 'Oi' }], householdId: 7, userId: 3 });
  // One call per model (gpt-oss-20b, then gpt-oss-120b); never a tools-less retry.
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(JSON.parse(fetch.mock.calls[1][1].body).tools).toBeDefined();
  fetch.mockReset();
  expect(result.data.ai_status.detail).toContain('does not exist');
  tools.getToolsSchema.mockReturnValue([]);
});
test('Gemini "high demand" retries once with the fallback model', async () => {
  fetch.mockResolvedValueOnce(failing(503, '{"error":{"message":"The model is overloaded"}}'))
    .mockResolvedValueOnce(response([{ text: '{"message":"Ok 3.5","quick_actions":[]}' }]));
  const result = await callBinth({ messages: [{ role: 'user', content: 'Oi' }], householdId: 7, userId: 3, apiKey: 'test-key', provider: 'gemini' });
  expect(fetch.mock.calls[0][0]).toContain('gemini-3.5-flash-lite:');
  expect(fetch.mock.calls[1][0]).toContain('gemini-3.5-flash:');
  expect(JSON.parse(fetch.mock.calls[1][1].body).generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'low' });
  expect(result.message).toBe('Ok 3.5');
});

describe('absolute deadline', () => {
  let now;
  beforeEach(() => { now = 1_800_000_000_000; jest.spyOn(Date, 'now').mockImplementation(() => now); });
  afterEach(() => { Date.now.mockRestore(); });

  test('the second call after a tool never runs past the 25 s deadline', async () => {
    process.env.NODE_ENV = 'production'; process.env.GEMINI_API_KEY = 'owner-gemini';
    delete process.env.GROQ_API_KEY; delete process.env.OPENROUTER_API_KEY;
    fetch.mockImplementationOnce(async () => { now += 23_500; return response([{ functionCall: { name: 'calculateLiquidityRisk', args: {} } }]); });
    const result = await callBinth({ messages: [{ role: 'user', content: 'Oi' }], householdId: 7, userId: 3 });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(result.data.ai_status.state).toBe('offline');
  });

  test('a slow personal key leaves time for Mwanga keys, and the total stays within 25 s', async () => {
    process.env.NODE_ENV = 'production'; process.env.GROQ_API_KEY = 'owner-groq';
    delete process.env.GEMINI_API_KEY; delete process.env.OPENROUTER_API_KEY;
    savePersonal('gemini');
    const timeouts = [];
    const realTimeout = AbortSignal.timeout;
    AbortSignal.timeout = (ms) => { timeouts.push(ms); return realTimeout.call(AbortSignal, 60_000); };
    try {
      fetch.mockImplementationOnce(async () => { now += 12_000; throw new Error('timeout'); })
        .mockImplementationOnce(async () => groqOk('{"message":"Mwanga","quick_actions":[]}'));
      const result = await callBinth({ messages: [{ role: 'user', content: 'Oi' }], householdId: 7, userId: 3 });
      expect(result.message).toBe('Mwanga');
      expect(timeouts[0]).toBeLessThanOrEqual(12_000);
      expect(timeouts[1]).toBeLessThanOrEqual(13_000);
    } finally {
      AbortSignal.timeout = realTimeout;
    }
  });
});

test('chat history and tool results sent to the provider are masked', async () => {
  tools.executeTool.mockResolvedValueOnce({ data: { creditor: 'Ana 841234567' } });
  fetch.mockResolvedValueOnce(response([{ functionCall: { name: 'calculateLiquidityRisk', args: {} } }]))
    .mockResolvedValueOnce(response([{ text: '{"message":"Ok","quick_actions":[]}' }]));
  await callBinth({ messages: [{ role: 'user', content: 'paguei a ana 845556677 ana@mail.com' }], householdId: 7, userId: 3, apiKey: 'test-key', provider: 'gemini', language: 'en' });
  const sent = fetch.mock.calls.map(c => c[1].body).join('\n');
  expect(sent).not.toMatch(/845556677|841234567|ana@mail\.com/);
  expect(sent).toContain('[telefone]');
});

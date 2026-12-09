jest.mock('../config/db', () => ({ db: { execute: jest.fn().mockResolvedValue({ rows: [] }) } }));
jest.mock('../services/notificationRead.service', () => ({ getNotificationReadValue: jest.fn().mockResolvedValue(false) }));
jest.mock('../config/redis', () => ({ redis: null }));
jest.mock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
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
  fetch.mockResolvedValueOnce(failing(400, '{"error":{"message":"google/gemini-2.5-flash is not a valid model ID"}}'))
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
  expect(JSON.parse(fetch.mock.calls[0][1].body).model).toBe('google/gemini-2.5-flash');
  delete process.env.OPENROUTER_MODEL;
});
test('a missing model is not retried as a tools problem', async () => {
  tools.getToolsSchema.mockReturnValue([{ type: 'function', function: { name: 'x', description: 'x', parameters: { type: 'object', properties: { a: { type: 'string' } } } } }]);
  process.env.NODE_ENV = 'production';
  delete process.env.GEMINI_API_KEY; delete process.env.GROQ_API_KEY; delete process.env.OPENROUTER_API_KEY;
  savePersonal('groq');
  fetch.mockResolvedValueOnce(failing(404, '{"error":{"message":"The model llama-x does not exist"}}'));
  const result = await callBinth({ messages: [{ role: 'user', content: 'Oi' }], householdId: 7, userId: 3 });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(result.data.ai_status.detail).toContain('does not exist');
  tools.getToolsSchema.mockReturnValue([]);
});
test('Gemini "high demand" retries once with the fallback model', async () => {
  fetch.mockResolvedValueOnce(failing(503, '{"error":{"message":"The model is overloaded"}}'))
    .mockResolvedValueOnce(response([{ text: '{"message":"Ok 2.0","quick_actions":[]}' }]));
  const result = await callBinth({ messages: [{ role: 'user', content: 'Oi' }], householdId: 7, userId: 3, apiKey: 'test-key', provider: 'gemini' });
  expect(fetch.mock.calls[1][0]).toContain('gemini-2.0-flash');
  expect(JSON.parse(fetch.mock.calls[1][1].body).generationConfig.thinkingConfig).toBeUndefined();
  expect(result.message).toBe('Ok 2.0');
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

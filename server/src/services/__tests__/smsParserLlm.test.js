jest.mock('axios', () => ({ post: jest.fn() }));
const axios = require('axios');
const { parseSMS, parseWithLLM, mergeLlmResult, DEFAULT_SMS_MODEL } = require('../smsParserService');

const SMS = 'Transferiste 500.00MT para Maria (841234567) da conta 1234567890123. Saldo 2000MT';

const reply = (json) => ({ data: { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(json) }] } });

beforeEach(() => {
  axios.post.mockReset();
  delete process.env.SMS_PARSER_MODEL;
  process.env.ANTHROPIC_API_KEY = 'test-key';
});
afterAll(() => { delete process.env.ANTHROPIC_API_KEY; });

describe('SMS AI fallback', () => {
  test('uses a current model, not the retired claude-3-5-sonnet-20241022', async () => {
    axios.post.mockResolvedValueOnce(reply({ is_financial: true, amount: 500 }));
    await parseWithLLM(SMS);
    const body = axios.post.mock.calls[0][1];
    expect(body.model).toBe(DEFAULT_SMS_MODEL);
    expect(body.model).not.toMatch(/3-5-sonnet/);
  });

  test('SMS_PARSER_MODEL picks another model without a release', async () => {
    process.env.SMS_PARSER_MODEL = 'claude-haiku-5-5';
    axios.post.mockResolvedValueOnce(reply({ is_financial: true, amount: 500 }));
    await parseWithLLM(SMS);
    expect(axios.post.mock.calls[0][1].model).toBe('claude-haiku-5-5');
  });

  test('masks phone and account numbers before the SMS leaves the server', async () => {
    axios.post.mockResolvedValueOnce(reply({ is_financial: true, amount: 500 }));
    await parseWithLLM(SMS);
    const sent = axios.post.mock.calls[0][1].messages[0].content;
    expect(sent).not.toContain('841234567');
    expect(sent).not.toContain('1234567890123');
    expect(sent).toContain('[telefone]');
    // Amounts stay readable.
    expect(sent).toContain('500.00MT');
  });

  test('reads only the text blocks of the answer', async () => {
    axios.post.mockResolvedValueOnce(reply({ is_financial: true, amount: 500, currency: 'MZN' }));
    await expect(parseWithLLM(SMS)).resolves.toMatchObject({ amount: 500, currency: 'MZN' });
  });

  test('a refusal or an API error falls back to the regex reading and says so', async () => {
    axios.post.mockResolvedValueOnce({ data: { stop_reason: 'refusal', content: [] } });
    const result = await parseSMS('Movimento de 100MT na conta');
    expect(result).toMatchObject({ parsed_by: 'regex', ai_unavailable: true });

    axios.post.mockRejectedValueOnce(Object.assign(new Error('Request failed with status code 404'), { response: { status: 404 } }));
    await expect(parseSMS('Movimento de 100MT na conta')).resolves.toMatchObject({ ai_unavailable: true });
  });

  test('fields the AI only saw masked come from the original text', () => {
    const merged = mergeLlmResult(
      { recipient_account: '[telefone]', account_number: '[número]', amount: 500 },
      { recipient_account: '841234567', account_number: '1234567890123' },
    );
    expect(merged).toMatchObject({ recipient_account: '841234567', account_number: '1234567890123', amount: 500 });
  });
});

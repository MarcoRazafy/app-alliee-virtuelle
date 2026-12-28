const test = require('node:test');
const assert = require('node:assert/strict');
const env = require('../src/config/env');

env.geminiApiKey = 'test-key';
env.geminiModel = '';
const { pickModel, rankModels, toGeminiPayload, extractText, askGemini, onUsage } = require('../src/config/gemini');

const chat = (name) => ({ name: `models/${name}`, supportedGenerationMethods: ['generateContent', 'countTokens'] });

test('classe les modèles stables : Flash-Lite, puis Flash, puis Pro, version la plus récente d’abord', () => {
  const models = [
    { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
    chat('gemini-2.5-flash'),
    chat('gemini-2.5-pro'),
    chat('gemini-3.8-flash'),
    chat('gemini-3.5-flash-lite'),
    chat('gemini-3.1-flash-lite'),
    chat('gemini-flash-latest'),
    chat('gemini-flash-lite-latest'),
    chat('gemini-3-flash-preview'),
    chat('gemini-3.1-flash-image'),
    chat('gemini-3.8-flash-tts'),
    chat('gemini-4-argon'),
    chat('gemma-4-31b-it'),
    chat('gemini-omni-1.2-flash'),
  ];
  assert.deepEqual(rankModels(models), [
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-3.8-flash',
    'gemini-2.5-flash',
    'gemini-2.5-pro',
  ]);
  assert.equal(pickModel(models), 'gemini-3.5-flash-lite');
});

test('aucun modèle utilisable', () => {
  assert.equal(pickModel([{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['embedContent'] }]), null);
  assert.equal(pickModel([chat('gemini-flash-latest')]), null);
  assert.equal(pickModel(undefined), null);
});

test('convertit les messages : système à part, rôles Gemini, messages du même rôle fusionnés', () => {
  const payload = toGeminiPayload([
    { role: 'system', content: 'Consignes' },
    { role: 'user', content: 'Q1' },
    { role: 'assistant', content: 'R1' },
    { role: 'assistant', content: 'R1 bis' },
    { role: 'user', content: '' },
    { role: 'user', content: 'Q2' },
  ]);
  assert.deepEqual(payload.systemInstruction, { parts: [{ text: 'Consignes' }] });
  assert.deepEqual(payload.contents, [
    { role: 'user', parts: [{ text: 'Q1' }] },
    { role: 'model', parts: [{ text: 'R1\n\nR1 bis' }] },
    { role: 'user', parts: [{ text: 'Q2' }] },
  ]);
  assert.equal(payload.generationConfig.temperature, 0.3);
});

test('lit la réponse, ignore les « pensées », signale un blocage', () => {
  const data = {
    candidates: [{ content: { parts: [{ text: 'réflexion', thought: true }, { text: 'Bonjour ' }, { text: 'Marco' }] } }],
  };
  assert.equal(extractText(data), 'Bonjour Marco');
  assert.throws(() => extractText({ candidates: [{ finishReason: 'SAFETY' }] }), (err) => err.status === 422);
  assert.throws(() => extractText({ promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } }), (err) => err.status === 422);
  assert.throws(() => extractText({}), (err) => err.status === 502);
});

function fakeFetch(handlers) {
  const calls = [];
  global.fetch = async (url, init = {}) => {
    calls.push(url);
    const handler = handlers.find(([pattern]) => url.includes(pattern));
    if (!handler) throw new Error(`URL inattendue ${url}`);
    return handler[1](init);
  };
  return calls;
}
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const answer = (text) => json(200, { candidates: [{ content: { parts: [{ text }] } }] });
const MESSAGES = [{ role: 'system', content: 'S' }, { role: 'user', content: 'Q' }];

test('askGemini : passe au modèle suivant si le premier est surchargé, puis le garde en mémoire', async () => {
  const realFetch = global.fetch;
  try {
    const calls = fakeFetch([
      ['/models?', () => json(200, { models: [chat('gemini-3.5-flash-lite'), chat('gemini-3.8-flash')] })],
      ['gemini-3.5-flash-lite:generateContent', () => json(503, { error: { message: 'high demand' } })],
      ['gemini-3.8-flash:generateContent', () => answer('Réponse de secours')],
    ]);
    assert.equal(await askGemini(MESSAGES), 'Réponse de secours');
    assert.equal(calls.filter((u) => u.includes(':generateContent')).length, 2);

    const second = fakeFetch([
      ['/models?', () => json(200, { models: [] })],
      ['gemini-3.8-flash:generateContent', () => answer('Encore')],
    ]);
    assert.equal(await askGemini(MESSAGES), 'Encore');
    assert.ok(second[0].includes('gemini-3.8-flash'), 'le dernier modèle qui a marché est essayé en premier');
  } finally {
    global.fetch = realFetch;
  }
});

test('askGemini : une clé invalide ne fait pas essayer les autres modèles', async () => {
  const realFetch = global.fetch;
  try {
    const calls = fakeFetch([
      ['/models?', () => json(200, { models: [chat('gemini-3.5-flash-lite')] })],
      [':generateContent', () => json(400, { error: { message: 'API key not valid. Please pass a valid API key.' } })],
    ]);
    await assert.rejects(askGemini(MESSAGES), /Clé API Gemini invalide/);
    assert.equal(calls.filter((u) => u.includes(':generateContent')).length, 1);
  } finally {
    global.fetch = realFetch;
  }
});

test('askGemini : tous les modèles saturés → message clair', async () => {
  const realFetch = global.fetch;
  try {
    fakeFetch([
      ['/models?', () => json(200, { models: [chat('gemini-3.5-flash-lite')] })],
      [':generateContent', () => json(429, { error: { message: 'quota' } })],
    ]);
    await assert.rejects(askGemini(MESSAGES), (err) => err.status === 429 && /saturé/.test(err.message));
  } finally {
    global.fetch = realFetch;
  }
});

test('askGemini : signale chaque essai (modèle, jetons, erreur) aux écouteurs', async () => {
  const realFetch = global.fetch;
  const entries = [];
  const stop = onUsage((entry) => entries.push(entry));
  let attempt = 0;
  try {
    fakeFetch([
      ['/models?', () => json(200, { models: [chat('gemini-3.5-flash-lite'), chat('gemini-3.8-flash')] })],
      [
        ':generateContent',
        () => {
          attempt += 1;
          if (attempt === 1) return json(429, { error: { message: 'quota' } });
          return json(200, {
            candidates: [{ content: { parts: [{ text: 'OK' }] } }],
            usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 30, thoughtsTokenCount: 5, totalTokenCount: 155 },
          });
        },
      ],
    ]);
    assert.equal(await askGemini(MESSAGES, { usage: { userId: 'u-1', feature: 'assistant_admin' } }), 'OK');
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(entries.length, 2);
    assert.deepEqual(entries.map(({ ok, errorKind, status }) => ({ ok, errorKind, status })), [
      { ok: false, errorKind: 'quota', status: 429 },
      { ok: true, errorKind: null, status: 200 },
    ]);
    assert.notEqual(entries[0].model, entries[1].model);
    assert.equal(entries[1].userId, 'u-1');
    assert.equal(entries[1].feature, 'assistant_admin');
    assert.equal(entries[1].promptTokens, 120);
    assert.equal(entries[1].outputTokens, 35);
    assert.equal(entries[1].totalTokens, 155);
    assert.ok(entries[1].latencyMs >= 0);
  } finally {
    stop();
    global.fetch = realFetch;
  }
});

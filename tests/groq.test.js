import test from 'node:test';
import assert from 'node:assert/strict';
import { askModels } from '../lib/groq.js';
import { chatModels, handleChat } from '../lib/handlers.js';
import { getConfig } from '../lib/config.js';

const ok = () => new Response('{"choices":[]}', { status: 200 });
const limited = (message, headers = {}) =>
  new Response(JSON.stringify({ error: { message } }), { status: 429, headers });
const quiet = async (run) => {
  const real = console.error;
  console.error = () => {};
  try { return await run(); } finally { console.error = real; }
};

test('groq: a model without quota hands over to the next one', () => quiet(async () => {
  const asked = [];
  const { model } = await askModels(['a', 'b', 'c'], async (m) => {
    asked.push(m);
    return m === 'a' ? limited('Please try again in 6m50.8s') : ok();
  });
  assert.equal(model, 'b');
  assert.deepEqual(asked, ['a', 'b']);
}));

test('groq: a short wait is absorbed and the soonest model is retried', () => quiet(async () => {
  const waits = [];
  const asked = [];
  const { model } = await askModels(['a', 'b'], async (m) => {
    asked.push(m);
    if (asked.length === 3) return ok();
    return m === 'a' ? limited('', { 'retry-after': '40' }) : limited('try again in 2.5s');
  }, { wait: async (ms) => waits.push(ms) });
  assert.equal(model, 'b');
  assert.deepEqual(asked, ['a', 'b', 'b']);
  assert.deepEqual(waits, [3000]);
}));

test('groq: when every model is out, it says when to come back', () => quiet(async () => {
  const answer = await askModels(['a', 'b'], async (m) =>
    limited(m === 'a' ? 'try again in 1h2m3s' : 'try again in 6m50.832s'));
  assert.deepEqual(answer, { limited: { retryAfter: 411 } });
}));

test('groq: a wrong key is not retried with other models', () => quiet(async () => {
  let calls = 0;
  const answer = await askModels(['a', 'b'], async () => {
    calls++;
    return new Response('{"error":{"message":"Invalid API Key"}}', { status: 401 });
  });
  assert.equal(calls, 1);
  assert.deepEqual(answer, { status: 401, message: 'Invalid API Key' });
}));

test('chat: text can move to another model, images stay with the vision one', () => {
  const cfg = getConfig();
  const text = { model: 'openai/gpt-oss-20b', messages: [{ role: 'user', content: 'hi' }] };
  assert.deepEqual(chatModels(text, cfg), ['openai/gpt-oss-20b', 'openai/gpt-oss-120b', cfg.visionModel]);
  const image = { model: cfg.visionModel, messages: [{ role: 'user', content: [{ type: 'text', text: 'x' }] }] };
  assert.deepEqual(chatModels(image, cfg), [cfg.visionModel]);
});

test('chat: the fallback model gets its own options and the student gets the answer', () => quiet(async () => {
  process.env.GROQ_API_KEY = 'server-key';
  const realFetch = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (_url, init) => {
    sent.push(JSON.parse(init.body));
    return sent.length < 3 ? limited('try again in 9m') : ok();
  };
  const res = { headers: {}, statusCode: 200, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  try {
    await handleChat({ method: 'POST', headers: {}, ip: '3.3.3.3', body: { model: 'openai/gpt-oss-120b', messages: [{ role: 'user', content: 'hi' }] } }, res);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(res.statusCode, 200);
  assert.equal(sent[2].model, 'qwen/qwen3.8-27b');
  assert.equal(sent[2].reasoning_effort, 'none');
  assert.equal(sent[2].include_reasoning, undefined);
}));

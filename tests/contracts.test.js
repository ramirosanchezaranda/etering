// Unit tests for src/domain/contracts.js
// Run with:  node --test tests/contracts.test.js

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractFirstJsonObject,
  normalizeTurnOutput,
  validateTurnOutput,
  normalizeSummaryOutput,
  validateSummaryOutput,
} from '../src/domain/contracts.js';

// ── extractFirstJsonObject ────────────────────────────────────────────────
test('extractFirstJsonObject returns null for non-strings', () => {
  assert.equal(extractFirstJsonObject(null), null);
  assert.equal(extractFirstJsonObject(''), null);
  assert.equal(extractFirstJsonObject(42), null);
});

test('extractFirstJsonObject handles fenced or noisy output', () => {
  const input = 'Sure! Here is the JSON:\n```json\n{"a":1,"b":"x"}\n```';
  assert.deepEqual(extractFirstJsonObject(input), { a: 1, b: 'x' });
});

test('extractFirstJsonObject returns null on malformed JSON', () => {
  assert.equal(extractFirstJsonObject('{"a": }'), null);
});

// ── normalizeTurnOutput ───────────────────────────────────────────────────
test('normalizeTurnOutput fills every required field from a minimal input', () => {
  const out = normalizeTurnOutput({ reply: 'Hello there.' });
  assert.equal(out.version, '1.0');
  assert.equal(out.type, 'turn_output');
  assert.equal(out.reply, 'Hello there.');
  assert.ok(out.echo_phrase.text);
  assert.ok(Array.isArray(out.echo_phrase.chunks));
  assert.ok(out.pause_repeat.text);
  assert.ok(out.mini_challenge.prompt);
  assert.ok(['1_sentence','2_sentences','30_seconds','free'].includes(out.mini_challenge.prompt ? out.mini_challenge.expectedFormat : 'free'));
  assert.equal(out.soft_correction, null);
});

test('normalizeTurnOutput accepts legacy shapes (phrase / pause string / challenge)', () => {
  const out = normalizeTurnOutput({
    reply: 'Nice.',
    echo_phrase: { phrase: 'Go for it', chunks: 'go | for | it', tip: 'Stress GO' },
    pause_repeat: 'You got this',
    challenge: 'Say it twice',
    nudge: 'You could also say "I\'m on it"',
    new_words: [{ word: 'ace', meaning: 'nail it' }],
  });
  assert.equal(out.echo_phrase.text, 'Go for it');
  assert.deepEqual(out.echo_phrase.chunks, ['go', 'for', 'it']);
  assert.equal(out.pause_repeat.text, 'You got this');
  assert.equal(out.mini_challenge.prompt, 'Say it twice');
  assert.ok(out.soft_correction); // legacy nudge becomes soft_correction
  assert.equal(out.new_words[0].term, 'ace');
  assert.equal(out.new_words[0].meaning_es, 'nail it');
});

test('normalizeTurnOutput clamps invalid expectedFormat to "free"', () => {
  const out = normalizeTurnOutput({
    reply: 'x',
    mini_challenge: { prompt: 'Do it', expectedFormat: 'rap_battle' },
  });
  assert.equal(out.mini_challenge.expectedFormat, 'free');
});

test('normalizeTurnOutput returns soft_correction=null when both original and recast are empty', () => {
  const out = normalizeTurnOutput({
    reply: 'x',
    soft_correction: { original: '', recast: '', reason: 'clarity' },
  });
  assert.equal(out.soft_correction, null);
});

test('normalizeTurnOutput caps new_words at 6 items', () => {
  const out = normalizeTurnOutput({
    reply: 'x',
    new_words: Array.from({ length: 20 }, (_, i) => ({ term: `w${i}` })),
  });
  assert.equal(out.new_words.length, 6);
});

test('normalizeTurnOutput defaults pronunciation_help to null', () => {
  const out = normalizeTurnOutput({ reply: 'x' });
  assert.equal(out.pronunciation_help, null);
});

test('normalizeTurnOutput preserves a fully populated pronunciation_help', () => {
  const out = normalizeTurnOutput({
    reply: 'Let me help you.',
    pronunciation_help: {
      word_or_phrase: 'through',
      ipa: '/θruː/',
      spanish_approximation: 'zrú, aire entre los dientes',
      common_mistake: 'muchos dicen "trú" — la TH no es T',
      practice_drill: 'thin thread, through the tree',
    },
  });
  assert.equal(out.pronunciation_help.word_or_phrase, 'through');
  assert.equal(out.pronunciation_help.ipa, '/θruː/');
  assert.ok(out.pronunciation_help.spanish_approximation.length > 0);
  assert.ok(out.pronunciation_help.practice_drill.length > 0);
});

test('normalizeTurnOutput drops pronunciation_help when the target word is missing', () => {
  const out = normalizeTurnOutput({
    reply: 'x',
    pronunciation_help: { ipa: '/xx/', spanish_approximation: 'foo' },
  });
  assert.equal(out.pronunciation_help, null);
});

// ── validateTurnOutput ────────────────────────────────────────────────────
test('validateTurnOutput accepts a normalized turn', () => {
  const normalized = normalizeTurnOutput({ reply: 'Hello.' });
  const result = validateTurnOutput(normalized);
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
});

test('validateTurnOutput rejects a totally empty object', () => {
  const result = validateTurnOutput({});
  assert.equal(result.ok, false);
  assert.ok(result.errors.length > 0);
});

// ── normalizeSummaryOutput ────────────────────────────────────────────────
test('normalizeSummaryOutput produces required defaults', () => {
  const s = normalizeSummaryOutput({});
  assert.equal(s.type, 'session_summary');
  assert.ok(Array.isArray(s.communication_wins) && s.communication_wins.length > 0);
  assert.ok(Array.isArray(s.next_session_plan) && s.next_session_plan.length > 0);
});

test('normalizeSummaryOutput supports legacy keys (echo_highlights, new_vocabulary, next_session)', () => {
  const s = normalizeSummaryOutput({
    echo_highlights: ['phrase 1', 'phrase 2'],
    new_vocabulary: [{ word: 'ace', meaning: 'nail it', context: 'you aced it' }],
    next_session: 'Practice small talk.',
  });
  assert.deepEqual(s.phrases_to_replay, ['phrase 1', 'phrase 2']);
  assert.equal(s.vocabulary[0].term, 'ace');
  assert.deepEqual(s.next_session_plan, ['Practice small talk.']);
});

test('validateSummaryOutput accepts a normalized summary', () => {
  const s = normalizeSummaryOutput({});
  const r = validateSummaryOutput(s);
  assert.equal(r.ok, true);
});

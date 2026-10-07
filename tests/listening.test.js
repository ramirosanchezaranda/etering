import { test } from 'node:test';
import assert from 'node:assert/strict';

import { normalizeDictation, normalizeStory } from '../src/domain/lessons-contracts.js';
import { scoreDictation } from '../src/ui/listening.js';
import { buildDictationMessages, buildStoryMessages } from '../src/lessons/prompts.js';

test('dictation normalizer keeps sentences with text', () => {
  const d = normalizeDictation({ sentences: [{ text: 'I would like a coffee.', translation_es: 'Quisiera un café.' }, { text: '' }, 'Where is the station?'] });
  assert.deepEqual(d.sentences.map(s => s.text), ['I would like a coffee.', 'Where is the station?']);
});

test('story normalizer drops invalid questions', () => {
  const s = normalizeStory({
    title: 'The lost key',
    sentences: [{ text: 'Ana lost her key.' }],
    words: [{ term: 'key', translation_es: 'llave' }],
    questions: [
      { question: 'What did Ana lose?', options: ['A key', 'A cat', 'A bag'], answer: 0, explanation_es: 'Perdió la llave.' },
      { question: 'Bad index', options: ['a', 'b'], answer: 5 },
      { question: 'Too few options', options: ['a'], answer: 0 },
    ],
  });
  assert.equal(s.questions.length, 1);
  assert.equal(s.questions[0].answer, 0);
  assert.equal(s.words[0].term, 'key');
});

test('dictation: accents count, case and punctuation do not', () => {
  const s = { text: 'Je voudrais un café.' };
  assert.equal(scoreDictation(s, 'je voudrais un café', 'fr').score, 100);
  assert.equal(scoreDictation(s, 'je voudrais un cafe', 'fr').score, 75);
});

test('dictation: Japanese can be typed in romaji', () => {
  const s = { text: 'ありがとう', reading: 'arigatou' };
  assert.equal(scoreDictation(s, 'ありがとう', 'ja').score, 100);
  assert.equal(scoreDictation(s, 'arigatou', 'ja').score, 100);
});

test('listening prompts carry topic, language and reading rules', () => {
  const d = buildDictationMessages({ topic: 'airport', level: 'beginner', target: 'French' })[1].content;
  assert.match(d, /French dictation about "airport"/);
  const st = buildStoryMessages({ level: 'beginner', target: 'Japanese', reading: 'romaji' })[1].content;
  assert.match(st, /romaji/);
  assert.match(st, /"answer" is the index/);
});

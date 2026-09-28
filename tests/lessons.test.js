import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeTinyLesson,
  isTinyLessonUsable,
  normalizeSlangHang,
  isSlangHangUsable,
  normalizeWordCam,
  segmentSlang,
} from '../src/domain/lessons-contracts.js';
import { buildWordCamMessages } from '../src/lessons/prompts.js';

test('tiny lesson: keeps well-formed items and drops junk', () => {
  const lesson = normalizeTinyLesson({
    title: ' Booking a table ',
    vocabulary: [{ term: 'reservation', translation_es: 'reserva' }, { term: '' }, null, 'x'],
    phrases: ['Table for four, please.', { text: 'Do you have a booth?', translation_es: '¿Tienen un reservado?' }],
    tips: [{ tip_es: 'Usá "for" con el número de personas.', example: 'A table for four' }, {}],
  });
  assert.equal(lesson.title, 'Booking a table');
  assert.deepEqual(lesson.vocabulary.map(v => v.term), ['reservation']);
  assert.equal(lesson.phrases.length, 2);
  assert.equal(lesson.tips.length, 1);
  assert.equal(isTinyLessonUsable(lesson), true);
  assert.equal(isTinyLessonUsable(normalizeTinyLesson({})), false);
});

const convo = {
  scene: 'Dos amigos',
  speakers: ['Sam', 'Alex'],
  messages: [
    { speaker: 'Sam', text: "What's up? I'm so beat.", translation_es: '¿Qué onda? Estoy re cansado.',
      slang: [{ expression: "what's up", meaning_es: 'saludo' }, { expression: 'beat', meaning_es: 'agotado' }] },
    { speaker: 'Alex', text: 'Same. Wanna grab a bite?', slang: [{ expression: 'grab a bite', meaning_es: 'comer algo' }] },
    { speaker: 'Sam', text: "I'm down.", slang: [{ expression: 'totally not here', meaning_es: 'x' }] },
    { speaker: 'Alex', text: 'Cool, my treat.', slang: [] },
    { speaker: 'Sam', text: 'No way!', slang: [] },
    { speaker: 'Alex', text: 'Way.', slang: [] },
  ],
};

test('slang hang: drops expressions that do not appear in the message', () => {
  const out = normalizeSlangHang(convo);
  assert.equal(out.messages[0].slang.length, 2);
  assert.equal(out.messages[2].slang.length, 0);
  assert.deepEqual(out.speakers, ['Sam', 'Alex']);
  assert.equal(isSlangHangUsable(out), true);
});

test('slang hang: a single line with one idiom is not a usable conversation', () => {
  const single = normalizeSlangHang({
    messages: [{ speaker: 'Sam', text: 'Break a leg!', slang: [{ expression: 'break a leg', meaning_es: 'suerte' }] }],
  });
  assert.equal(isSlangHangUsable(single), false);
});

test('slang hang: infers speakers when missing', () => {
  const out = normalizeSlangHang({ messages: convo.messages });
  assert.deepEqual(out.speakers, ['Sam', 'Alex']);
});

test('segmentSlang: splits text around case-insensitive, non-overlapping matches', () => {
  const segs = segmentSlang("What's up? I'm so beat.", [
    { expression: "what's up" }, { expression: 'beat' }, { expression: "up? I'm" },
  ]);
  assert.deepEqual(segs, [
    { text: "What's up", slangIndex: 0 },
    { text: "? I'm so " },
    { text: 'beat', slangIndex: 1 },
    { text: '.' },
  ]);
  assert.equal(segs.map(s => s.text).join(''), "What's up? I'm so beat.");
});

test('word cam: normalizes objects and tolerates empty results', () => {
  const out = normalizeWordCam({
    scene: 'Una cocina',
    objects: [{ name: 'kettle', translation_es: 'pava', words: [{ term: 'boil' }], phrases: ['Put the kettle on.'] }, { name: '' }],
  });
  assert.equal(out.objects.length, 1);
  assert.equal(out.objects[0].words[0].term, 'boil');
  assert.equal(out.objects[0].phrases[0].text, 'Put the kettle on.');
  assert.deepEqual(normalizeWordCam(null).objects, []);
});

test('word cam prompt sends exactly one inline image', () => {
  const msgs = buildWordCamMessages({ imageDataUrl: 'data:image/jpeg;base64,AAAA', level: 'beginner' });
  const parts = msgs[1].content;
  assert.equal(parts.filter(p => p.type === 'image_url').length, 1);
  assert.equal(parts.find(p => p.type === 'image_url').image_url.url, 'data:image/jpeg;base64,AAAA');
});

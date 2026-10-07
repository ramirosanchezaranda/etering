import { test } from 'node:test';
import assert from 'node:assert/strict';

import { weeklyMinutes, vocabularyStats, pronunciationAverage, goalProgress, DEFAULT_GOAL } from '../src/domain/progress.js';

const TODAY = new Date(2026, 9, 1, 18, 0); // Oct 1, local time
const at = (daysAgo, hour = 10) => new Date(2026, 9, 1 - daysAgo, hour).toISOString();

test('weekly minutes: 7 local days ending today, summed per day', () => {
  const days = weeklyMinutes([
    { startAt: at(0), durationSeconds: 300 },
    { startAt: at(0, 20), durationSeconds: 240 },
    { startAt: at(3), durationSeconds: 600 },
    { startAt: at(9), durationSeconds: 900 }, // outside the week
  ], TODAY);
  assert.equal(days.length, 7);
  assert.equal(days[6].minutes, 9);
  assert.equal(days[3].minutes, 10);
  assert.equal(days.reduce((a, d) => a + d.minutes, 0), 19);
});

test('vocabulary stats split new, learning, mastered and due', () => {
  const s = vocabularyStats([
    { word: 'a' },
    { word: 'b', srs: { interval: 3, due: new Date(2026, 8, 30).toISOString() } },
    { word: 'c', srs: { interval: 30, due: new Date(2026, 10, 1).toISOString() } },
  ], TODAY);
  assert.deepEqual(s, { total: 3, learning: 1, mastered: 1, due: 2 });
});

test('pronunciation average uses the last 7 days only', () => {
  const avg = pronunciationAverage([
    { startAt: at(1), practiceAttempts: [{ score: 80 }, { score: 60 }] },
    { startAt: at(10), practiceAttempts: [{ score: 0 }] },
    { startAt: at(2) },
  ], TODAY);
  assert.deepEqual(avg, { average: 70, attempts: 2 });
  assert.equal(pronunciationAverage([], TODAY), null);
});

test('goal progress caps the ratio and falls back to the default goal', () => {
  assert.deepEqual(goalProgress(15, 10), { goal: 10, minutes: 15, ratio: 1, reached: true });
  assert.equal(goalProgress(3, 7).goal, DEFAULT_GOAL);
  assert.equal(goalProgress(5, 20).ratio, 0.25);
});

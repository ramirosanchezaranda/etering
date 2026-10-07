// ── Progress stats for the Progress tab ────────────────────────────────────
// Pure functions over saved sessions and vocabulary so they can be tested.

import { toDateKey } from './streak.js';

export const GOAL_OPTIONS = [5, 10, 15, 20, 30];
export const DEFAULT_GOAL = 10;
// A word counts as mastered once the review interval reaches three weeks.
export const MASTERED_INTERVAL_DAYS = 21;

function sessionMinutes(s) {
  return (Number(s?.durationSeconds) || 0) / 60;
}

function sessionDateKey(s) {
  const when = s?.startAt || s?.startTime || s?.date;
  return when ? toDateKey(when) : null;
}

/** Minutes practiced on each of the last 7 days, oldest first, ending today. */
export function weeklyMinutes(sessions, today = new Date()) {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    days.push({ dateKey: toDateKey(d), date: d, minutes: 0 });
  }
  const byKey = new Map(days.map(d => [d.dateKey, d]));
  for (const s of sessions) {
    const day = byKey.get(sessionDateKey(s));
    if (day) day.minutes += sessionMinutes(s);
  }
  return days.map(d => ({ ...d, minutes: Math.round(d.minutes) }));
}

export function vocabularyStats(words, now = new Date()) {
  let learning = 0;
  let mastered = 0;
  let due = 0;
  for (const w of words) {
    if (!w.srs) {
      due += 1;
      continue;
    }
    if (w.srs.interval >= MASTERED_INTERVAL_DAYS) mastered += 1;
    else learning += 1;
    if (new Date(w.srs.due) <= now) due += 1;
  }
  return { total: words.length, learning, mastered, due };
}

/** Average "Say it" score over sessions of the last `days` days, or null. */
export function pronunciationAverage(sessions, today = new Date(), days = 7) {
  const since = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1));
  const scores = sessions
    .filter(s => new Date(s.startAt || s.startTime || 0) >= since)
    .flatMap(s => (Array.isArray(s.practiceAttempts) ? s.practiceAttempts : []))
    .map(a => Number(a.score))
    .filter(Number.isFinite);
  if (!scores.length) return null;
  return { average: Math.round(scores.reduce((a, b) => a + b, 0) / scores.length), attempts: scores.length };
}

export function goalProgress(minutesToday, goal = DEFAULT_GOAL) {
  const g = GOAL_OPTIONS.includes(Number(goal)) ? Number(goal) : DEFAULT_GOAL;
  const minutes = Math.max(0, Math.round(minutesToday));
  return { goal: g, minutes, ratio: Math.min(1, minutes / g), reached: minutes >= g };
}

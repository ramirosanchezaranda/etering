// ── 21-Day challenge tab — progress grid ────────────────────────────────────
import { getChallengeDays } from '../db.js';

const CHALLENGE_ID = 'default_21_day';
const TOTAL_DAYS = 21;

function byDayNumber(a, b) {
  return (Number(a.dayNumber) || 0) - (Number(b.dayNumber) || 0);
}

/**
 * Render a 21-day grid highlighting completed days and today's day.
 */
export async function renderChallenge(gridEl, summaryEl) {
  if (!gridEl) return;

  let days = [];
  try {
    days = await getChallengeDays(CHALLENGE_ID);
  } catch (err) {
    console.warn('challenge: could not read days', err);
  }

  const byDay = new Map();
  for (const d of (days || []).slice().sort(byDayNumber)) {
    byDay.set(Number(d.dayNumber), d);
  }

  const completed = [...byDay.values()].filter(d => d.status === 'completed');
  const currentDay = completed.length >= TOTAL_DAYS
    ? TOTAL_DAYS
    : Math.min(TOTAL_DAYS, completed.length + 1);

  const cells = [];
  for (let n = 1; n <= TOTAL_DAYS; n++) {
    const d = byDay.get(n);
    const classes = ['challenge-day'];
    if (d?.status === 'completed') classes.push('completed');
    if (n === currentDay && d?.status !== 'completed') classes.push('today');
    cells.push(`<div class="${classes.join(' ')}">${n}</div>`);
  }
  gridEl.innerHTML = cells.join('');

  if (summaryEl) {
    const done = completed.length;
    const pct = Math.round((done / TOTAL_DAYS) * 100);
    summaryEl.textContent = done === 0
      ? 'Start your first day — complete a session to unlock day 1.'
      : `${done} / ${TOTAL_DAYS} days done (${pct}%). Keep the streak alive.`;
  }
}

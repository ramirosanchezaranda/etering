// ── 21-Day challenge tab — streak grid based on calendar days ───────────────
import { getPracticeDates } from '../db.js';
import { CHALLENGE_DAYS, computeStreak, challengeProgress, toDateKey } from '../domain/streak.js';

/**
 * Render the 21-day grid: filled cells are the current run of consecutive
 * practice days, the highlighted cell is the day to earn today.
 */
export async function renderChallenge(gridEl, summaryEl) {
  if (!gridEl) return;

  let dates = [];
  try {
    dates = await getPracticeDates(toDateKey);
  } catch (err) {
    console.warn('challenge: could not read practice days', err);
  }

  const streak = computeStreak(dates);
  const progress = challengeProgress(streak);

  const cells = [];
  for (let n = 1; n <= CHALLENGE_DAYS; n++) {
    const classes = ['challenge-day'];
    if (n <= progress.filled) classes.push('completed');
    if (n === progress.nextDay) classes.push('today');
    cells.push(`<div class="${classes.join(' ')}">${n}</div>`);
  }
  gridEl.innerHTML = cells.join('');

  if (summaryEl) {
    const lines = [];
    if (streak.current === 0) {
      lines.push(streak.total === 0
        ? 'Practice today to start your 21-day streak.'
        : 'Your streak reset — practice today to start a new one.');
    } else {
      lines.push(`🔥 ${streak.current}-day streak.`);
      lines.push(streak.practicedToday ? 'Today is done — see you tomorrow!' : "You haven't practiced today yet — keep it alive!");
    }
    if (progress.completedRuns > 0) lines.push(`🏆 Challenge completed ${progress.completedRuns}×.`);
    lines.push(`Best streak: ${streak.best} · Days practiced: ${streak.total}`);
    lines.push(`A day counts after a session with 3+ turns or 5+ minutes, or after reviewing 5+ words.`);
    summaryEl.innerHTML = lines.map(l => `<div>${l}</div>`).join('');
  }
}

// ── Progress tab — daily goal, key stats and the last 7 days ───────────────
import { t, getUiLang } from '../i18n.js';
import { escapeHtml } from './messages.js';
import { getSessions, getVocabulary, getSetting, setSetting, getPracticeDates } from '../db.js';
import { computeStreak, toDateKey } from '../domain/streak.js';
import {
  GOAL_OPTIONS,
  DEFAULT_GOAL,
  weeklyMinutes,
  vocabularyStats,
  pronunciationAverage,
  goalProgress,
} from '../domain/progress.js';

function tile(value, label, sub = '') {
  return `
    <div class="progress-tile">
      <div class="progress-tile-value">${escapeHtml(String(value))}</div>
      <div class="progress-tile-label">${escapeHtml(label)}</div>
      ${sub ? `<div class="progress-tile-sub">${escapeHtml(sub)}</div>` : ''}
    </div>`;
}

function weekChart(days, goal) {
  const max = Math.max(goal, ...days.map(d => d.minutes), 1);
  const locale = getUiLang();
  const fmtDay = (d) => d.date.toLocaleDateString(locale, { weekday: 'short' });
  const fmtFull = (d) => d.date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'short' });
  const goalPct = (goal / max) * 100;

  return `
    <figure class="week-chart">
      <figcaption class="week-chart-title">
        ${t('Minutes practiced, last 7 days')}
        <span class="week-legend"><span class="week-legend-line"></span>${t('daily goal ({n} min)', { n: goal })}</span>
      </figcaption>
      <div class="week-chart-plot" role="img" aria-label="${escapeHtml(t('Minutes practiced per day over the last 7 days; daily goal {n} minutes', { n: goal }))}">
        <div class="week-goal" style="bottom:${goalPct}%"></div>
        ${days.map((d, i) => {
          const today = i === days.length - 1;
          const h = d.minutes ? Math.max(3, (d.minutes / max) * 100) : 0;
          return `
            <button type="button" class="week-col" data-tip="${escapeHtml(t('{day}: {n} min', { day: fmtFull(d), n: d.minutes }))}" aria-label="${escapeHtml(t('{day}: {n} minutes', { day: fmtFull(d), n: d.minutes }))}">
              ${today && d.minutes ? `<span class="week-value" style="bottom:${h}%">${d.minutes}</span>` : ''}
              <span class="week-bar" style="height:${h}%"></span>
            </button>`;
        }).join('')}
        <div class="week-tip" hidden></div>
      </div>
      <div class="week-axis">${days.map((d, i) => `<span class="${i === days.length - 1 ? 'today' : ''}">${escapeHtml(i === days.length - 1 ? t('Today') : fmtDay(d))}</span>`).join('')}</div>
      <table class="sr-only">
        <caption>${t('Minutes practiced per day')}</caption>
        <tr><th>${t('Day')}</th><th>${t('Minutes')}</th></tr>
        ${days.map(d => `<tr><td>${escapeHtml(fmtFull(d))}</td><td>${d.minutes}</td></tr>`).join('')}
      </table>
    </figure>`;
}

function wireTooltip(root) {
  const plot = root.querySelector('.week-chart-plot');
  const tip = root.querySelector('.week-tip');
  if (!plot || !tip) return;
  const show = (col) => {
    tip.textContent = col.dataset.tip;
    tip.hidden = false;
    const plotBox = plot.getBoundingClientRect();
    const box = col.getBoundingClientRect();
    const x = box.left - plotBox.left + box.width / 2;
    tip.style.left = `${Math.min(Math.max(x, 60), plotBox.width - 60)}px`;
  };
  const hide = () => { tip.hidden = true; };
  plot.querySelectorAll('.week-col').forEach(col => {
    col.addEventListener('mouseenter', () => show(col));
    col.addEventListener('focus', () => show(col));
    col.addEventListener('mouseleave', hide);
    col.addEventListener('blur', hide);
  });
}

/** Render the stats area of the Progress tab into `root`. */
export async function renderProgress(root) {
  if (!root) return;

  let sessions = [];
  let words = [];
  let dates = [];
  let goal = DEFAULT_GOAL;
  try {
    [sessions, words, dates, goal] = await Promise.all([
      getSessions(),
      getVocabulary(),
      getPracticeDates(toDateKey),
      getSetting('daily_goal').then(v => v ?? DEFAULT_GOAL),
    ]);
  } catch (err) {
    console.warn('progress: could not read data', err);
  }

  const days = weeklyMinutes(sessions);
  const today = goalProgress(days[days.length - 1].minutes, goal);
  const vocab = vocabularyStats(words);
  const pron = pronunciationAverage(sessions);
  const streak = computeStreak(dates);
  const weekTotal = days.reduce((a, d) => a + d.minutes, 0);

  root.innerHTML = `
    <div class="goal-card ${today.reached ? 'reached' : ''}">
      <div class="goal-head">
        <span class="goal-title">${today.reached ? t('Daily goal reached 🎉') : t("Today's goal")}</span>
        <label class="goal-select">
          <select id="goal-select" aria-label="${t('Daily goal in minutes')}">
            ${GOAL_OPTIONS.map(g => `<option value="${g}" ${g === today.goal ? 'selected' : ''}>${t('{n} min/day', { n: g })}</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="goal-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${today.goal}" aria-valuenow="${Math.min(today.minutes, today.goal)}" aria-label="${t('Minutes practiced today')}">
        <span style="width:${today.ratio * 100}%"></span>
      </div>
      <div class="goal-text">${t('{n} / {goal} min in voice sessions today', { n: today.minutes, goal: today.goal })}</div>
    </div>

    <div class="progress-tiles">
      ${tile(`🔥 ${streak.current}`, t('day streak'), t('best {n}', { n: streak.best }))}
      ${tile(weekTotal, t('minutes this week'))}
      ${tile(vocab.total, t('words saved'), t('{mastered} mastered · {due} due', { mastered: vocab.mastered, due: vocab.due }))}
      ${tile(pron ? `${pron.average}%` : '—', t('pronunciation'), pron ? (pron.attempts === 1 ? t('1 try this week') : t('{n} tries this week', { n: pron.attempts })) : t('use "Say it" in sessions'))}
    </div>

    ${weekChart(days, today.goal)}`;

  wireTooltip(root);
  root.querySelector('#goal-select')?.addEventListener('change', async (e) => {
    await setSetting('daily_goal', Number(e.target.value)).catch(() => {});
    renderProgress(root);
  });
}

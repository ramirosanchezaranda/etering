// ── History tab — renders past sessions from IndexedDB ─────────────────────
import { t } from '../i18n.js';
import { getSessions } from '../db.js';

const MODE_NAMES = {
  conversation: 'Free Talk',
  interview: 'Interview',
  echoing: 'Echo Drills',
  shadowing: 'Shadowing',
  work: 'Tech',
};

function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function fmtDuration(seconds) {
  const s = Number(seconds) || 0;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}m ${r}s`;
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Render the list of past sessions into the given element.
 * Pulls from IndexedDB and sorts newest-first.
 */
export async function renderHistory(containerEl) {
  if (!containerEl) return;

  let sessions = [];
  try {
    sessions = await getSessions();
  } catch (err) {
    console.warn('history: could not read sessions', err);
  }

  if (!sessions.length) {
    containerEl.innerHTML = `
      <div class="history-empty">
        ${t('No sessions yet. Complete one to see it here.')}
      </div>`;
    return;
  }

  const sorted = [...sessions].sort((a, b) => {
    const da = new Date(a.date || a.startTime || a.startAt || 0).getTime();
    const db = new Date(b.date || b.startTime || b.startAt || 0).getTime();
    return db - da;
  });

  const rows = sorted.slice(0, 30).map((s) => {
    const modeLabel = t(MODE_NAMES[s.mode] || MODE_NAMES.conversation);
    const title = s.topic ? s.topic : t('{mode} session', { mode: modeLabel });
    const when = fmtDate(s.date || s.startTime || s.startAt);
    const turns = s.totalTurns ?? (Array.isArray(s.turns) ? s.turns.length : 0);
    const dur = fmtDuration(s.durationSeconds);
    const level = s.levelRaw || s.level || '';

    return `
      <div class="history-item">
        <div class="h-meta">
          <div class="h-title">${escapeHtml(title)}</div>
          <div class="h-sub">${escapeHtml(when)} • ${escapeHtml(modeLabel)} • ${escapeHtml(level)}</div>
        </div>
        <div class="h-stats">${turns} turns • ${dur}</div>
      </div>`;
  }).join('');

  containerEl.innerHTML = rows;
}

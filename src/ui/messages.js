// ── messages.js — render chat bubbles in the messages list ─────────────────

export function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function escapeAttr(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Render an assistant turn into a DOM bubble and append it to `messagesEl`.
 * Accepts both the legacy shape (echo_phrase.phrase, pause_repeat as string)
 * and the v1.0 normalized shape. Labels adapt per practice mode.
 */
export function renderAssistantMessage(messagesEl, parsed, labels) {
  const el = document.createElement('div');
  el.className = 'message assistant';

  let html = `<div class="reply">${escapeHtml(parsed.reply)}</div>`;

  if (parsed.echo_phrase) {
    const ep = parsed.echo_phrase;
    const phraseText = ep.phrase || ep.text || '';
    const chunksText = Array.isArray(ep.chunks) ? ep.chunks.join(' | ') : (ep.chunks || '');
    const tipText = ep.tip || ep.deliveryTip || '';

    html += `
      <div class="echo-block">
        <span class="section-label" style="color:var(--accent)">${escapeHtml(labels.echo)}</span>
        <div class="echo-main">"${escapeHtml(phraseText)}"</div>
        ${chunksText ? `<div class="echo-chunks">${escapeHtml(chunksText)}</div>` : ''}
        ${tipText ? `<div class="echo-tip">${escapeHtml(tipText)}</div>` : ''}
        <button class="speak-btn" onclick="window.__speakPhrase(this)" data-text="${escapeAttr(phraseText)}">
          <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="4,2 14,8 4,14"/></svg>
          Listen & Echo
        </button>
      </div>`;
  }

  if (parsed.pause_repeat) {
    const pauseText = typeof parsed.pause_repeat === 'string'
      ? parsed.pause_repeat
      : (parsed.pause_repeat?.text || '');
    if (pauseText) {
      html += `
        <div class="pause-block">
          <span class="section-label" style="color:var(--challenge-color)">${escapeHtml(labels.pause)}</span>
          <div class="pause-main">"${escapeHtml(pauseText)}"</div>
          <button class="speak-btn" onclick="window.__speakPhrase(this)" data-text="${escapeAttr(pauseText)}">
            <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="4,2 14,8 4,14"/></svg>
            Listen, Pause, Repeat
          </button>
        </div>`;
    }
  }

  if (parsed.nudge) {
    html += `
      <div class="nudge-block">
        <span class="section-label" style="color:var(--text-dim)">Btw</span>
        ${escapeHtml(parsed.nudge)}
      </div>`;
  }

  if (parsed.challenge) {
    html += `
      <div class="challenge">
        <span class="section-label" style="color:var(--success)">${escapeHtml(labels.challenge)}</span>
        ${escapeHtml(parsed.challenge)}
      </div>`;
  }

  if (parsed.pronunciation_help) {
    const p = parsed.pronunciation_help;
    const word = p.word_or_phrase || '';
    if (word) {
      html += `
        <div class="pronunciation-block">
          <span class="section-label" style="color:var(--accent)">Pronunciation</span>
          <div class="pron-word">
            <strong>"${escapeHtml(word)}"</strong>
            ${p.ipa ? ` <code>${escapeHtml(p.ipa)}</code>` : ''}
            <button class="speak-btn-inline" onclick="window.__speakPhrase(this)" data-text="${escapeAttr(word)}">
              <svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="4,2 14,8 4,14"/></svg>
            </button>
          </div>
          ${p.spanish_approximation ? `<div class="pron-row"><span class="pron-tag">ES</span> ${escapeHtml(p.spanish_approximation)}</div>` : ''}
          ${p.common_mistake ? `<div class="pron-row pron-mistake"><span class="pron-tag">⚠</span> ${escapeHtml(p.common_mistake)}</div>` : ''}
          ${p.practice_drill ? `
            <div class="pron-drill">
              <span class="pron-tag">Drill</span> ${escapeHtml(p.practice_drill)}
              <button class="speak-btn-inline" onclick="window.__speakPhrase(this)" data-text="${escapeAttr(p.practice_drill)}">
                <svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="4,2 14,8 4,14"/></svg>
              </button>
            </div>` : ''}
        </div>`;
    }
  }

  html += `
    <button class="speak-btn" onclick="window.__speakReply(this)" data-text="${escapeAttr(parsed.reply)}">
      <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 5h2.5L8 2v12L4.5 11H2a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><path d="M11 5a4 4 0 0 1 0 6"/></svg>
      Listen
    </button>`;

  el.innerHTML = html;
  messagesEl.appendChild(el);
  return el;
}

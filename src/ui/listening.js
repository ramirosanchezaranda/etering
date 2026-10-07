// ── Listening tools in the Lessons tab: Dictation and graded Stories ───────
// Both live inside the Lessons root, so generic buttons (data-speak, data-save)
// are handled by lessons.js; this module handles its own data-dict-* and
// data-story-* buttons.

import { t } from '../i18n.js';
import { escapeHtml, escapeAttr } from './messages.js';
import { generateDictation, generateStory } from '../lessons/service.js';
import { scoreAttempt } from '../domain/pronunciation.js';
import { upsertWord } from '../db.js';

const PLAY_ICON = '<svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="4,2 14,8 4,14"/></svg>';

function loading(label) {
  return `<div class="lesson-status"><div class="dots"><span></span><span></span><span></span></div>${escapeHtml(label)}</div>`;
}

function errorBox(message) {
  return `<div class="lesson-status lesson-error">${escapeHtml(message)}</div>`;
}

/**
 * Score a typed dictation answer. Spelling counts (accents included), case
 * and punctuation don't. Japanese can also be typed in romaji.
 */
export function scoreDictation(sentence, typed, lang) {
  const byText = scoreAttempt(sentence.text, typed, lang, { strictAccents: true });
  if (lang !== 'ja' || !sentence.reading) return byText;
  const byReading = scoreAttempt(sentence.reading, typed, 'en');
  return byReading.score > byText.score ? byReading : byText;
}

// ── Dictation ────────────────────────────────────────

export function initDictation(panel, { speak, getLevel, getLang, onWordSaved = () => {} }) {
  if (!panel) return;
  const topic = panel.querySelector('#dict-topic');
  const startBtn = panel.querySelector('#btn-dict');
  const out = panel.querySelector('#dict-output');
  let state = null; // { sentences, index, results: [] , checked }

  function play(slow = false) {
    const s = state?.sentences[state.index];
    if (s) speak(s.text, slow);
  }

  function renderSentence() {
    const { sentences, index, checked } = state;
    const s = sentences[index];
    const result = state.results[index];
    out.innerHTML = `
      <div class="dict-meta">${t('Sentence {n} / {total}', { n: index + 1, total: sentences.length })}</div>
      <div class="lesson-actions dict-play">
        <button type="button" class="btn-secondary" data-dict-play>${PLAY_ICON} ${t('Play')}</button>
        <button type="button" class="btn-secondary" data-dict-slow>🐢 ${t('Slower')}</button>
      </div>
      <textarea id="dict-answer" class="work-draft dict-answer" rows="2" placeholder="${t('Type what you hear…')}" ${checked ? 'disabled' : ''}>${escapeHtml(result?.typed || '')}</textarea>
      ${checked ? `
        <div class="practice-result">
          <div class="practice-score ${result.score >= 90 ? 'great' : result.score >= 70 ? 'good' : 'low'}"><strong>${result.score}%</strong> ${escapeHtml(t(result.label))}</div>
          <div class="practice-words">${result.words.map(w => `<span class="${w.ok ? 'pw-ok' : 'pw-miss'}">${escapeHtml(w.text)}</span>`).join(getLang() === 'ja' && !/\s/.test(s.text) ? '' : ' ')}</div>
          ${s.reading ? `<div class="phrase-reading">${escapeHtml(s.reading)}</div>` : ''}
          ${s.translation_es ? `<div class="lesson-tr">${escapeHtml(s.translation_es)}</div>` : ''}
        </div>
        <button type="button" class="btn-primary" data-dict-next>${index + 1 < sentences.length ? t('Next sentence') : t('See results')}</button>`
      : `<button type="button" class="btn-primary" data-dict-check>${t('Check')}</button>`}`;
    if (!checked) {
      const answer = out.querySelector('#dict-answer');
      answer.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          check();
        }
      });
      answer.focus();
    }
  }

  function renderResults() {
    const avg = Math.round(state.results.reduce((a, r) => a + r.score, 0) / state.results.length);
    const missed = [...new Set(state.results.flatMap((r, i) => r.words
      .filter(w => !w.ok)
      .map(w => JSON.stringify({ term: w.text.replace(/[^\p{L}\p{N}'’-]/gu, ''), context: state.sentences[i].text }))))]
      .map(j => JSON.parse(j))
      .filter(m => m.term);
    out.innerHTML = `
      <div class="dict-summary">
        <div class="practice-score ${avg >= 90 ? 'great' : avg >= 70 ? 'good' : 'low'}"><strong>${avg}%</strong> ${t('average')}</div>
        <ul class="lesson-list">
          ${state.sentences.map((s, i) => `
            <li class="lesson-row">
              <div class="lesson-row-main">
                <span class="lesson-phrase">${escapeHtml(s.text)}</span>
                <span class="lesson-note">${t('{score}% — you wrote: {text}', { score: state.results[i].score, text: escapeHtml(state.results[i].typed || '—') })}</span>
              </div>
              <button type="button" class="speak-btn-inline" data-speak="${escapeAttr(s.text)}" title="${t('Listen')}">${PLAY_ICON}</button>
            </li>`).join('')}
        </ul>
        ${missed.length ? `
          <p class="lesson-hint">${t('Words you missed:')} ${missed.map(m => `<strong>${escapeHtml(m.term)}</strong>`).join(', ')}</p>
          <button type="button" class="btn-secondary" data-dict-save-missed>${t('Save missed words to Review')}</button>` : ''}
        <button type="button" class="btn-primary" data-dict-again>${t('New dictation')}</button>
      </div>`;
    state.missed = missed;
  }

  function check() {
    const typed = out.querySelector('#dict-answer')?.value.trim() || '';
    if (!typed) return;
    const s = state.sentences[state.index];
    state.results[state.index] = { ...scoreDictation(s, typed, getLang()), typed };
    state.checked = true;
    renderSentence();
  }

  async function start() {
    startBtn.disabled = true;
    out.innerHTML = loading(t('Preparing your dictation...'));
    try {
      const { sentences } = await generateDictation({ topic: topic.value.trim(), level: getLevel(), lang: getLang() });
      state = { sentences, index: 0, results: [], checked: false };
      renderSentence();
      play();
    } catch (err) {
      console.error('[dictation]', err);
      out.innerHTML = errorBox(t(err?.message || 'Something went wrong. Try again.'));
    } finally {
      startBtn.disabled = false;
    }
  }

  startBtn.addEventListener('click', start);

  panel.addEventListener('click', async (e) => {
    const el = e.target.closest('button');
    if (!el || !state) return;
    if (el.dataset.dictPlay !== undefined) return play(false);
    if (el.dataset.dictSlow !== undefined) return play(true);
    if (el.dataset.dictCheck !== undefined) return check();
    if (el.dataset.dictNext !== undefined) {
      if (state.index + 1 < state.sentences.length) {
        state.index += 1;
        state.checked = false;
        renderSentence();
        play();
      } else {
        renderResults();
      }
      return;
    }
    if (el.dataset.dictAgain !== undefined) return start();
    if (el.dataset.dictSaveMissed !== undefined) {
      for (const m of state.missed || []) {
        await upsertWord(m.term, m.context, '', { lang: getLang() }).catch(() => {});
      }
      el.textContent = t('Saved ✓');
      el.disabled = true;
      onWordSaved();
    }
  });
}

// ── Graded story ─────────────────────────────────────

export function initStory(panel, { speak, stop, getLevel, getLang }) {
  if (!panel) return;
  const topic = panel.querySelector('#story-topic');
  const startBtn = panel.querySelector('#btn-story');
  const out = panel.querySelector('#story-output');
  let story = null;
  let playing = false;
  let translationShown = false;

  function render() {
    out.innerHTML = `
      <h3 class="lesson-title">${escapeHtml(story.title)}</h3>
      ${story.title_es ? `<p class="lesson-scene">${escapeHtml(story.title_es)}</p>` : ''}
      <div class="lesson-actions story-actions">
        <button type="button" class="btn-secondary" data-story-play>${PLAY_ICON} ${t('Play story')}</button>
        <button type="button" class="lesson-link" data-story-translate>${t('Show translation')}</button>
      </div>
      <div class="story-text">
        ${story.sentences.map((s, i) => `
          <span class="story-sentence" data-story-sentence="${i}" role="button" tabindex="0" title="${t('Tap to listen')}">${escapeHtml(s.text)}</span>
          ${s.reading ? `<span class="phrase-reading story-reading">${escapeHtml(s.reading)}</span>` : ''}
          <span class="story-tr hidden">${escapeHtml(s.translation_es)}</span>`).join(' ')}
      </div>
      ${story.words.length ? `
        <span class="section-label">${t('Words from the story')}</span>
        <ul class="lesson-list">
          ${story.words.map(w => `
            <li class="lesson-row">
              <div class="lesson-row-main">
                <span class="lesson-term">${escapeHtml(w.term)}</span>
                ${w.reading ? `<span class="phrase-reading">${escapeHtml(w.reading)}</span>` : ''}
                ${w.translation_es ? `<span class="lesson-tr">${escapeHtml(w.translation_es)}</span>` : ''}
              </div>
              <button type="button" class="speak-btn-inline" data-speak="${escapeAttr(w.term)}" title="${t('Listen')}">${PLAY_ICON}</button>
              <button type="button" class="lesson-save" data-save="${escapeAttr(w.term)}" data-translation="${escapeAttr(w.translation_es)}" data-context="${escapeAttr(story.title)}" data-reading="${escapeAttr(w.reading || '')}">${t('+ Save')}</button>
            </li>`).join('')}
        </ul>` : ''}
      ${story.questions.length ? `
        <span class="section-label">${t('Did you understand?')}</span>
        ${story.questions.map((q, qi) => `
          <div class="story-q" data-q="${qi}">
            <div class="story-q-text">${escapeHtml(q.question)}</div>
            <div class="story-options">
              ${q.options.map((o, oi) => `<button type="button" class="story-option" data-story-answer="${qi}:${oi}">${escapeHtml(o)}</button>`).join('')}
            </div>
            <div class="story-feedback"></div>
          </div>`).join('')}` : ''}`;
  }

  function sentenceEl(i) {
    return out.querySelector(`[data-story-sentence="${i}"]`);
  }

  async function playAll(button) {
    if (playing) {
      playing = false;
      stop();
      button.innerHTML = `${PLAY_ICON} ${t('Play story')}`;
      return;
    }
    playing = true;
    button.textContent = t('■ Stop');
    for (let i = 0; i < story.sentences.length && playing; i++) {
      const el = sentenceEl(i);
      el?.classList.add('speaking');
      await speak(story.sentences[i].text);
      el?.classList.remove('speaking');
    }
    playing = false;
    button.innerHTML = `${PLAY_ICON} ${t('Play story')}`;
  }

  async function start() {
    startBtn.disabled = true;
    playing = false;
    out.innerHTML = loading(t('Writing your story...'));
    try {
      translationShown = false;
      story = await generateStory({ topic: topic.value.trim(), level: getLevel(), lang: getLang() });
      render();
    } catch (err) {
      console.error('[story]', err);
      out.innerHTML = errorBox(t(err?.message || 'Something went wrong. Try again.'));
    } finally {
      startBtn.disabled = false;
    }
  }

  startBtn.addEventListener('click', start);

  const playSentence = (el) => {
    const s = story?.sentences[Number(el.dataset.storySentence)];
    if (s) speak(s.text);
  };
  out.addEventListener('keydown', (e) => {
    const el = e.target.closest('[data-story-sentence]');
    if (el && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      playSentence(el);
    }
  });

  out.addEventListener('click', (e) => {
    if (!story) return;
    const sentence = e.target.closest('[data-story-sentence]');
    if (sentence) return playSentence(sentence);
    const el = e.target.closest('button');
    if (!el) return;
    if (el.dataset.storyPlay !== undefined) return playAll(el);
    if (el.dataset.storyTranslate !== undefined) {
      translationShown = !translationShown;
      out.querySelectorAll('.story-tr').forEach(tr => tr.classList.toggle('hidden', !translationShown));
      el.textContent = translationShown ? t('Hide translation') : t('Show translation');
      return;
    }
    if (el.dataset.storyAnswer) {
      const [qi, oi] = el.dataset.storyAnswer.split(':').map(Number);
      const q = story.questions[qi];
      const box = out.querySelector(`[data-q="${qi}"]`);
      box.querySelectorAll('.story-option').forEach((b, i) => {
        b.disabled = true;
        if (i === q.answer) b.classList.add('correct');
        else if (i === oi) b.classList.add('wrong');
      });
      box.querySelector('.story-feedback').innerHTML = `${oi === q.answer ? t('✅ Correct!') : t('❌ Not quite.')} ${escapeHtml(q.explanation_es)}`;
    }
  });
}

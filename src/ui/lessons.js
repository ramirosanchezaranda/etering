// ── Lessons tab — Tiny Lesson, Slang Hang and Word Cam ─────────────────────
// Rendering is string-based like the rest of the UI (always escaped), and all
// clicks go through one delegated listener on the tab container.

import { t } from '../i18n.js';
import { escapeHtml, escapeAttr } from './messages.js';
import { generateTinyLesson, generateSlangHang, analyzePhoto } from '../lessons/service.js';
import { fileToJpegDataUrl } from '../lessons/image.js';
import { segmentSlang } from '../domain/lessons-contracts.js';
import { upsertWord, saveLesson, getSavedLessons, deleteSavedLesson } from '../db.js';
import { initDictation, initStory } from './listening.js';

const SPEAKER_ICON = '<svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="4,2 14,8 4,14"/></svg>';

function speakButton(textToSay, title = t('Listen')) {
  return `<button type="button" class="speak-btn-inline" data-speak="${escapeAttr(textToSay)}" title="${escapeAttr(title)}">${SPEAKER_ICON}</button>`;
}

function saveButton(term, translation, context, reading = '') {
  return `<button type="button" class="lesson-save" data-save="${escapeAttr(term)}" data-translation="${escapeAttr(translation)}" data-context="${escapeAttr(context)}" data-reading="${escapeAttr(reading)}" title="${t('Save to your vocabulary')}">${t('+ Save')}</button>`;
}

function readingLine(reading) {
  return reading ? `<span class="phrase-reading">${escapeHtml(reading)}</span>` : '';
}

function loading(label) {
  return `<div class="lesson-status"><div class="dots"><span></span><span></span><span></span></div>${escapeHtml(label)}</div>`;
}

function errorBox(message) {
  return `<div class="lesson-status lesson-error">${escapeHtml(message)}</div>`;
}

function wordRow(w, context = '') {
  return `
    <li class="lesson-row">
      <div class="lesson-row-main">
        <span class="lesson-term">${escapeHtml(w.term)}</span>
        ${readingLine(w.reading)}
        ${w.translation_es ? `<span class="lesson-tr">${escapeHtml(w.translation_es)}</span>` : ''}
        ${w.note_es ? `<span class="lesson-note">${escapeHtml(w.note_es)}</span>` : ''}
      </div>
      ${speakButton(w.term)}
      ${saveButton(w.term, w.translation_es, context, w.reading)}
    </li>`;
}

function phraseRow(p) {
  return `
    <li class="lesson-row">
      <div class="lesson-row-main">
        <span class="lesson-phrase">${escapeHtml(p.text)}</span>
        ${readingLine(p.reading)}
        ${p.translation_es ? `<span class="lesson-tr">${escapeHtml(p.translation_es)}</span>` : ''}
      </div>
      ${speakButton(p.text)}
    </li>`;
}

// ── Tiny Lesson ──────────────────────────────────────

function renderTinyLesson(lesson, situation, { saved = false } = {}) {
  return `
    <div class="tiny-head">
      ${lesson.title ? `<h3 class="lesson-title">${escapeHtml(lesson.title)}</h3>` : '<span></span>'}
      <button type="button" class="lesson-save" data-save-lesson ${saved ? 'disabled' : ''}>${saved ? t('Saved offline ✓') : t('⬇ Save for offline')}</button>
    </div>
    ${lesson.vocabulary.length ? `
      <span class="section-label">${t('Vocabulary')}</span>
      <ul class="lesson-list">${lesson.vocabulary.map(w => wordRow(w, situation)).join('')}</ul>` : ''}
    ${lesson.phrases.length ? `
      <span class="section-label">${t('Phrases')}</span>
      <ul class="lesson-list">${lesson.phrases.map(phraseRow).join('')}</ul>` : ''}
    ${lesson.tips.length ? `
      <span class="section-label">${t('Tips')}</span>
      <ul class="lesson-tips">${lesson.tips.map(t => `
        <li>${escapeHtml(t.tip_es)}${t.example ? `<div class="lesson-example">${escapeHtml(t.example)} ${speakButton(t.example)}</div>` : ''}</li>`).join('')}
      </ul>` : ''}`;
}

function renderSavedList(lessons) {
  if (!lessons.length) return '';
  return `
    <span class="section-label">${t('Saved for offline')}</span>
    <div class="lesson-chips">
      ${lessons.map(l => `
        <span class="saved-chip">
          <button type="button" class="lesson-chip" data-open-lesson="${escapeAttr(l.id)}">${escapeHtml(l.lesson.title || l.situation)}</button>
          <button type="button" class="saved-remove" data-delete-lesson="${escapeAttr(l.id)}" title="${t('Remove')}" aria-label="${t('Remove saved lesson')}">×</button>
        </span>`).join('')}
    </div>`;
}

// ── Slang Hang ───────────────────────────────────────

function renderSlangMessage(m, i, speakers) {
  const side = m.speaker === speakers[0] ? 'left' : 'right';
  const body = segmentSlang(m.text, m.slang).map(seg => seg.slangIndex === undefined
    ? escapeHtml(seg.text)
    : `<button type="button" class="slang-term" data-slang="${i}:${seg.slangIndex}">${escapeHtml(seg.text)}</button>`).join('');

  return `
    <div class="slang-msg ${side}" data-msg="${i}">
      <div class="slang-speaker">${escapeHtml(m.speaker)}</div>
      <div class="slang-bubble">${body}${m.reading ? `<div class="phrase-reading">${escapeHtml(m.reading)}</div>` : ''}</div>
      <div class="slang-actions">
        ${speakButton(m.text)}
        ${m.translation_es ? `<button type="button" class="lesson-link" data-translate="${i}">${t('Translate')}</button>` : ''}
      </div>
      <div class="slang-translation hidden" data-translation-for="${i}">${escapeHtml(m.translation_es)}</div>
      <div class="slang-explain hidden" data-explain-for="${i}"></div>
    </div>`;
}

function renderSlangHang(state) {
  const { convo, shown } = state;
  const more = shown < convo.messages.length;
  return `
    ${convo.scene ? `<p class="lesson-scene">${escapeHtml(convo.scene)}</p>` : ''}
    <p class="lesson-hint">${t('Tap the highlighted expressions to see what they mean.')}</p>
    <div class="slang-thread">
      ${convo.messages.slice(0, shown).map((m, i) => renderSlangMessage(m, i, convo.speakers)).join('')}
    </div>
    ${more ? `
      <div class="lesson-actions">
        <button type="button" class="btn-secondary" data-next>${t('Next message')}</button>
        <button type="button" class="lesson-link" data-show-all>${t('Show all')}</button>
      </div>` : ''}`;
}

// ── Word Cam ─────────────────────────────────────────

function renderWordCam(result, selected) {
  if (!result.objects.length) {
    return errorBox(t("I couldn't recognize objects in this photo. Try one with clearer, closer objects."));
  }
  const obj = result.objects[selected] || result.objects[0];
  return `
    ${result.scene ? `<p class="lesson-scene">${escapeHtml(result.scene)}</p>` : ''}
    <div class="cam-objects">
      ${result.objects.map((o, i) => `
        <button type="button" class="cam-object ${i === selected ? 'active' : ''}" data-object="${i}">
          ${escapeHtml(o.name)}
        </button>`).join('')}
    </div>
    <div class="cam-detail">
      <div class="lesson-row">
        <div class="lesson-row-main">
          <span class="lesson-title">${escapeHtml(obj.name)}</span>
          ${readingLine(obj.reading)}
          ${obj.translation_es ? `<span class="lesson-tr">${escapeHtml(obj.translation_es)}</span>` : ''}
        </div>
        ${speakButton(obj.name)}
        ${saveButton(obj.name, obj.translation_es, result.scene, obj.reading)}
      </div>
      ${obj.words.length ? `
        <span class="section-label">${t('Related words')}</span>
        <ul class="lesson-list">${obj.words.map(w => wordRow(w, obj.name)).join('')}</ul>` : ''}
      ${obj.phrases.length ? `
        <span class="section-label">${t('Example phrases')}</span>
        <ul class="lesson-list">${obj.phrases.map(phraseRow).join('')}</ul>` : ''}
    </div>`;
}

// ── Wiring ───────────────────────────────────────────

/**
 * @param {HTMLElement} root  the Lessons tab container
 * @param {{ speak: (text: string) => void, getLevel: () => string, getVisionModel: () => string, getLang?: () => string, onWordSaved?: () => void }} deps
 */
export function initLessons(root, { speak, stop = () => {}, getLevel, getVisionModel, getLang = () => 'en', onWordSaved = () => {} }) {
  if (!root) return { refresh() {} };

  const $ = (sel) => root.querySelector(sel);
  const tiny = { input: $('#tiny-situation'), btn: $('#btn-tiny'), out: $('#tiny-output'), saved: $('#tiny-saved'), current: null, list: [] };

  async function refreshSaved() {
    try {
      tiny.list = (await getSavedLessons()).filter(l => l.lang === getLang());
    } catch {
      tiny.list = [];
    }
    tiny.saved.innerHTML = renderSavedList(tiny.list);
  }
  refreshSaved();

  initDictation(root.querySelector('[data-panel="dictation"]'), { speak, getLevel, getLang, onWordSaved });
  initStory(root.querySelector('[data-panel="story"]'), { speak, stop, getLevel, getLang });
  const slang = { input: $('#slang-setting'), btn: $('#btn-slang'), out: $('#slang-output'), state: null };
  const cam = { file: $('#cam-file'), preview: $('#cam-preview'), btn: $('#btn-cam'), out: $('#cam-output'), dataUrl: '', result: null };

  async function run(button, out, label, task) {
    button.disabled = true;
    out.innerHTML = loading(label);
    try {
      await task();
    } catch (err) {
      console.error('[lessons]', err);
      out.innerHTML = errorBox(t(err?.message || 'Something went wrong. Try again.'));
    } finally {
      button.disabled = false;
    }
  }

  function generateTiny() {
    const situation = tiny.input.value.trim();
    if (!situation) {
      tiny.input.focus();
      return;
    }
    run(tiny.btn, tiny.out, t('Preparing your lesson...'), async () => {
      const lesson = await generateTinyLesson({ situation, level: getLevel(), lang: getLang() });
      tiny.current = { id: `${getLang()}:${situation.toLowerCase()}`, lang: getLang(), situation, lesson };
      tiny.out.innerHTML = renderTinyLesson(lesson, situation);
    });
  }

  function generateSlang() {
    run(slang.btn, slang.out, t('Writing a conversation...'), async () => {
      const convo = await generateSlangHang({ setting: slang.input.value.trim(), level: getLevel(), lang: getLang() });
      slang.state = { convo, shown: 1 };
      slang.out.innerHTML = renderSlangHang(slang.state);
    });
  }

  function analyze() {
    if (!cam.dataUrl) {
      cam.file.click();
      return;
    }
    run(cam.btn, cam.out, t('Looking at your photo...'), async () => {
      cam.result = await analyzePhoto({ imageDataUrl: cam.dataUrl, level: getLevel(), visionModel: getVisionModel(), lang: getLang() });
      cam.out.innerHTML = renderWordCam(cam.result, 0);
    });
  }

  tiny.btn.addEventListener('click', generateTiny);
  tiny.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') generateTiny(); });
  slang.btn.addEventListener('click', generateSlang);
  cam.btn.addEventListener('click', analyze);

  cam.file.addEventListener('change', async () => {
    const file = cam.file.files?.[0];
    if (!file) return;
    cam.result = null;
    cam.out.innerHTML = '';
    try {
      cam.dataUrl = await fileToJpegDataUrl(file);
      cam.preview.src = cam.dataUrl;
      cam.preview.classList.remove('hidden');
      cam.btn.textContent = t('Find words in this photo');
    } catch (err) {
      cam.dataUrl = '';
      cam.preview.classList.add('hidden');
      cam.out.innerHTML = errorBox(t(err.message));
    }
  });

  root.addEventListener('click', async (e) => {
    const el = e.target.closest('button');
    if (!el || !root.contains(el)) return;

    // Tool switcher
    if (el.dataset.tool) {
      root.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('active', b === el));
      root.querySelectorAll('.lesson-panel').forEach(p => p.classList.toggle('hidden', p.dataset.panel !== el.dataset.tool));
      return;
    }

    // Saved-for-offline Tiny Lessons
    if (el.dataset.saveLesson !== undefined && tiny.current) {
      await saveLesson(tiny.current).catch(err => console.error('[lessons] save lesson failed', err));
      el.textContent = t('Saved offline ✓');
      el.disabled = true;
      refreshSaved();
      return;
    }
    if (el.dataset.openLesson) {
      const item = tiny.list.find(l => l.id === el.dataset.openLesson);
      if (item) {
        tiny.current = item;
        tiny.out.innerHTML = renderTinyLesson(item.lesson, item.situation, { saved: true });
        tiny.out.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }
    if (el.dataset.deleteLesson) {
      await deleteSavedLesson(el.dataset.deleteLesson).catch(() => {});
      refreshSaved();
      return;
    }

    // Suggested situations
    if (el.dataset.situation) {
      tiny.input.value = el.dataset.situation;
      generateTiny();
      return;
    }

    if (el.dataset.speak) {
      speak(el.dataset.speak);
      return;
    }

    if (el.dataset.save !== undefined) {
      try {
        await upsertWord(el.dataset.save, el.dataset.context || '', el.dataset.translation || '', {
          lang: getLang(),
          reading: el.dataset.reading || '',
        });
        el.textContent = t('Saved ✓');
        el.disabled = true;
        onWordSaved();
      } catch (err) {
        console.error('[lessons] save failed', err);
        el.textContent = t('Error');
      }
      return;
    }

    // Slang Hang interactions
    if (slang.state) {
      const { convo } = slang.state;
      if (el.dataset.next !== undefined || el.dataset.showAll !== undefined) {
        slang.state.shown = el.dataset.showAll !== undefined
          ? convo.messages.length
          : Math.min(convo.messages.length, slang.state.shown + 1);
        slang.out.innerHTML = renderSlangHang(slang.state);
        const last = slang.out.querySelector('.slang-msg:last-of-type');
        last?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        return;
      }
      if (el.dataset.translate !== undefined) {
        slang.out.querySelector(`[data-translation-for="${el.dataset.translate}"]`)?.classList.toggle('hidden');
        return;
      }
      if (el.dataset.slang) {
        const [mi, si] = el.dataset.slang.split(':').map(Number);
        const item = convo.messages[mi]?.slang[si];
        const box = slang.out.querySelector(`[data-explain-for="${mi}"]`);
        if (!item || !box) return;
        const same = !box.classList.contains('hidden') && box.dataset.current === String(si);
        box.dataset.current = String(si);
        box.classList.toggle('hidden', same);
        box.innerHTML = `
          <strong>${escapeHtml(item.expression)}</strong> ${speakButton(item.expression)}
          ${item.register ? `<span class="lesson-note">${escapeHtml(item.register)}</span>` : ''}
          <div>${escapeHtml(item.meaning_es)}</div>
          ${saveButton(item.expression, item.meaning_es, convo.messages[mi].text)}`;
        return;
      }
    }

    // Word Cam object picker
    if (el.dataset.object !== undefined && cam.result) {
      cam.out.innerHTML = renderWordCam(cam.result, Number(el.dataset.object));
    }
  });

  return {
    /** Re-read saved lessons (they are per language). */
    refresh: refreshSaved,
  };
}

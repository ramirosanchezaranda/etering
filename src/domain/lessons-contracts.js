// ── Normalizers for the Lessons tools' JSON ────────────────────────────────
// The model output is untrusted: keep only well-formed items, trim strings
// and cap list sizes so the UI can render whatever comes back.

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function list(value, mapItem, max) {
  if (!Array.isArray(value)) return [];
  return value.map(mapItem).filter(Boolean).slice(0, max);
}

function word(raw) {
  const term = text(raw?.term || raw?.word);
  if (!term) return null;
  return {
    term,
    translation_es: text(raw.translation_es || raw.translation),
    note_es: text(raw.note_es || raw.note),
    reading: text(raw.reading),
  };
}

function phrase(raw) {
  const t = text(typeof raw === 'string' ? raw : raw?.text);
  if (!t) return null;
  return { text: t, translation_es: text(raw?.translation_es || raw?.translation), reading: text(raw?.reading) };
}

export function normalizeTinyLesson(raw) {
  return {
    title: text(raw?.title),
    vocabulary: list(raw?.vocabulary, word, 12),
    phrases: list(raw?.phrases, phrase, 10),
    tips: list(raw?.tips, (t) => {
      const tip = text(typeof t === 'string' ? t : t?.tip_es || t?.tip);
      return tip ? { tip_es: tip, example: text(t?.example) } : null;
    }, 4),
  };
}

export function isTinyLessonUsable(lesson) {
  return lesson.vocabulary.length + lesson.phrases.length > 0;
}

function slangItem(messageText) {
  const lower = messageText.toLowerCase();
  return (raw) => {
    const expression = text(raw?.expression);
    const meaning = text(raw?.meaning_es || raw?.meaning);
    // Only keep expressions we can actually highlight in the message.
    if (!expression || !meaning || !lower.includes(expression.toLowerCase())) return null;
    return { expression, meaning_es: meaning, register: text(raw?.register) };
  };
}

export function normalizeSlangHang(raw) {
  const messages = list(raw?.messages, (m) => {
    const t = text(m?.text);
    if (!t) return null;
    return {
      speaker: text(m.speaker) || '?',
      text: t,
      translation_es: text(m.translation_es || m.translation),
      reading: text(m.reading),
      slang: list(m.slang, slangItem(t), 4),
    };
  }, 16);

  const speakers = list(raw?.speakers, (s) => text(s) || null, 2);
  for (const m of messages) {
    if (speakers.length < 2 && !speakers.includes(m.speaker)) speakers.push(m.speaker);
  }

  return { scene: text(raw?.scene), speakers, messages };
}

/**
 * A known failure mode of these generators is a single line with one idiom
 * instead of a conversation. Require a real exchange before showing it.
 */
export function isSlangHangUsable(convo) {
  const slangCount = convo.messages.reduce((n, m) => n + m.slang.length, 0);
  const distinctSpeakers = new Set(convo.messages.map(m => m.speaker)).size;
  return convo.messages.length >= 6 && distinctSpeakers >= 2 && slangCount >= 2;
}

export function normalizeWordCam(raw) {
  return {
    scene: text(raw?.scene),
    objects: list(raw?.objects, (o) => {
      const name = text(o?.name);
      if (!name) return null;
      return {
        name,
        translation_es: text(o.translation_es || o.translation),
        reading: text(o.reading),
        words: list(o.words, word, 6),
        phrases: list(o.phrases, phrase, 4),
      };
    }, 8),
  };
}

/**
 * Split a message into plain-text and slang segments so the UI can render
 * each expression as a tappable element. Matches are case-insensitive and
 * non-overlapping; earlier matches win.
 */
export function segmentSlang(messageText, slang) {
  const ranges = [];
  const lower = messageText.toLowerCase();
  slang.forEach((item, index) => {
    const at = lower.indexOf(item.expression.toLowerCase());
    if (at < 0) return;
    const end = at + item.expression.length;
    if (ranges.some(r => at < r.end && end > r.start)) return;
    ranges.push({ start: at, end, index });
  });
  ranges.sort((a, b) => a.start - b.start);

  const segments = [];
  let pos = 0;
  for (const r of ranges) {
    if (r.start > pos) segments.push({ text: messageText.slice(pos, r.start) });
    segments.push({ text: messageText.slice(r.start, r.end), slangIndex: r.index });
    pos = r.end;
  }
  if (pos < messageText.length) segments.push({ text: messageText.slice(pos) });
  return segments;
}

export function normalizeDictation(raw) {
  return { sentences: list(raw?.sentences, phrase, 8) };
}

export function normalizeStory(raw) {
  const questions = list(raw?.questions, (q) => {
    const question = text(q?.question);
    const options = Array.isArray(q?.options) ? q.options.map(o => text(String(o ?? ''))).filter(Boolean).slice(0, 4) : [];
    const answer = Number(q?.answer);
    if (!question || options.length < 2 || !Number.isInteger(answer) || answer < 0 || answer >= options.length) return null;
    return { question, options, answer, explanation_es: text(q?.explanation_es) };
  }, 5);

  return {
    title: text(raw?.title),
    title_es: text(raw?.title_es),
    sentences: list(raw?.sentences, phrase, 24),
    words: list(raw?.words, word, 8),
    questions,
  };
}

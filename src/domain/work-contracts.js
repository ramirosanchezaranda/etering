// ── Normalizer for the writing coach JSON (Tech tab) ──────────────────────

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export function normalizeWritingFeedback(raw) {
  const changes = Array.isArray(raw?.changes) ? raw.changes : [];
  const phrases = Array.isArray(raw?.phrases) ? raw.phrases : [];
  return {
    improved: text(raw?.improved),
    tone_es: text(raw?.tone_es || raw?.tone),
    changes: changes
      .map(c => ({ before: text(c?.before), after: text(c?.after), why_es: text(c?.why_es || c?.why) }))
      .filter(c => c.after && (c.before || c.why_es))
      .slice(0, 6),
    phrases: phrases
      .map(p => ({ text: text(typeof p === 'string' ? p : p?.text), translation_es: text(p?.translation_es) }))
      .filter(p => p.text)
      .slice(0, 6),
  };
}

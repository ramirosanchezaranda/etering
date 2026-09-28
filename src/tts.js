// ── Text-to-Speech module ────────────────────────────

let synth = null;
let currentUtterance = null;
let preferredVoice = null;

/**
 * Clean text before feeding it to the SpeechSynthesis engine.
 * Browser TTS verbalizes emojis as their Unicode names ("smiling face",
 * "headphones") which is terrible in a language-learning app. We strip
 * pictographs, variation selectors and zero-width joiners, then collapse
 * the whitespace left behind. Regular punctuation is preserved.
 */
export function stripForTts(text) {
  if (!text) return '';
  const s = String(text);

  // Use Unicode property escapes — Extended_Pictographic covers every
  // pictographic emoji across all blocks, including supplementals and
  // later additions. Regional indicators (flags) are handled by
  // \p{Regional_Indicator}. Variation selectors (FE00-FE0F) and ZWJ
  // (200D) glue multi-codepoint emojis together, so we drop them too.
  return s
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\p{Regional_Indicator}/gu, '')
    .replace(/[\uFE00-\uFE0F\u200D]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Initialize TTS and pick the best English voice */
export function initTTS() {
  synth = window.speechSynthesis;

  // Voices may load async
  const pickVoice = () => {
    const voices = synth.getVoices();
    // Prefer: Google UK English > Google US > any en-US > any en
    preferredVoice =
      voices.find(v => v.name.includes('Google UK English Female')) ||
      voices.find(v => v.name.includes('Google US English')) ||
      voices.find(v => v.lang === 'en-US' && v.localService) ||
      voices.find(v => v.lang.startsWith('en')) ||
      voices[0];
  };

  pickVoice();
  if (synth.onvoiceschanged !== undefined) {
    synth.onvoiceschanged = pickVoice;
  }
}

/** Speak text aloud (rate: 0.5–1.5, default 0.9) */
export function speak(text, rate = 0.9) {
  if (!synth) initTTS();

  // Cancel any ongoing speech
  stop();

  const clean = stripForTts(text);
  if (!clean) return Promise.resolve();

  return new Promise((resolve) => {
    // Some engines never fire onend (e.g. Chrome on long utterances), which
    // would leave the turn loop waiting forever. Resolve after a generous
    // estimate of the speaking time instead.
    const maxMs = 4000 + (clean.length * 90) / Math.max(0.5, rate);
    const guard = setTimeout(() => finish(), maxMs);
    const finish = () => {
      clearTimeout(guard);
      currentUtterance = null;
      resolve();
    };

    currentUtterance = new SpeechSynthesisUtterance(clean);
    currentUtterance.voice = preferredVoice;
    currentUtterance.lang = 'en-US';
    currentUtterance.rate = rate;
    currentUtterance.pitch = 1;

    currentUtterance.onend = finish;
    currentUtterance.onerror = finish;

    synth.speak(currentUtterance);
  });
}

/** Stop speaking */
export function stop() {
  if (synth) synth.cancel();
  currentUtterance = null;
}

/** Check if currently speaking */
export function isSpeaking() {
  return synth?.speaking ?? false;
}

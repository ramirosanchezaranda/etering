// ── Text-to-Speech module ────────────────────────────

let synth = null;
let currentUtterance = null;
let preferredVoice = null;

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

  return new Promise((resolve) => {
    currentUtterance = new SpeechSynthesisUtterance(text);
    currentUtterance.voice = preferredVoice;
    currentUtterance.lang = 'en-US';
    currentUtterance.rate = rate;
    currentUtterance.pitch = 1;

    currentUtterance.onend = () => {
      currentUtterance = null;
      resolve();
    };
    currentUtterance.onerror = () => {
      currentUtterance = null;
      resolve();
    };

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

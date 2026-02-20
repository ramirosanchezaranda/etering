// ── Session management ───────────────────────────────

let timerInterval = null;
let seconds = 0;
let sessionData = null;

/** Start a new session */
export function startSession(level, topic) {
  seconds = 0;
  sessionData = {
    level,
    topic,
    startTime: new Date().toISOString(),
    messages: [],
    errors: [],
    vocabulary: [],
  };

  // Start the timer
  const timerEl = document.getElementById('session-timer');
  timerInterval = setInterval(() => {
    seconds++;
    const m = String(Math.floor(seconds / 60)).padStart(2, '0');
    const s = String(seconds % 60).padStart(2, '0');
    timerEl.textContent = `${m}:${s}`;
  }, 1000);

  return sessionData;
}

/** Add a message exchange to the session */
export function addExchange(userText, aiResponse) {
  if (!sessionData) return;

  sessionData.messages.push(
    { role: 'user', content: userText },
    { role: 'assistant', content: JSON.stringify(aiResponse) },
  );

  // Track errors
  if (aiResponse.corrections?.length) {
    sessionData.errors.push(...aiResponse.corrections.map(c => ({
      original: c.original,
      corrected: c.corrected,
      explanation: c.explanation,
      category: categorizeError(c),
    })));
  }

  // Track vocabulary
  if (aiResponse.new_words?.length) {
    sessionData.vocabulary.push(...aiResponse.new_words);
  }
}

/** End the session and return data for summary */
export function endSession() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }

  if (!sessionData) return null;

  sessionData.endTime = new Date().toISOString();
  sessionData.durationSeconds = seconds;

  const data = { ...sessionData };
  sessionData = null;
  seconds = 0;

  return data;
}

/** Get current session data */
export function getCurrentSession() {
  return sessionData;
}

/** Simple error categorization */
function categorizeError(correction) {
  const text = (correction.explanation || '').toLowerCase();
  if (text.includes('tense') || text.includes('verb')) return 'grammar-verb';
  if (text.includes('article') || text.includes('the') || text.includes('a ')) return 'grammar-article';
  if (text.includes('preposition')) return 'preposition';
  if (text.includes('spelling') || text.includes('spell')) return 'spelling';
  if (text.includes('word order') || text.includes('syntax')) return 'syntax';
  if (text.includes('vocabulary') || text.includes('word choice')) return 'vocabulary';
  return 'other';
}

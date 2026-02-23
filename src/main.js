// ── eterIng — Main entry point ───────────────────────

import { initAudio, startRecording, stopRecording, isRecording, transcribe, releaseAudio, setAudioApiKey, isWebSpeechSupported, startWebSpeech, stopWebSpeech, isWebSpeechListening } from './audio.js';
import { initChat, sendMessage, parseResponse, generateSummary, resetChat, setChatConfig } from './chat.js';
import { initTTS, speak, stop as stopTTS } from './tts.js';
import { startSession, addExchange, endSession } from './session.js';
import { saveSession, saveErrors, upsertWord, setSetting, getSetting } from './db.js';

// ── DOM Elements ─────────────────────────────────────
const setupScreen  = document.getElementById('setup-screen');
const chatScreen   = document.getElementById('chat-screen');
const summaryScreen = document.getElementById('summary-screen');

const btnStart       = document.getElementById('btn-start');
const btnEndSession  = document.getElementById('btn-end-session');
const btnRecord      = document.getElementById('btn-record');
const btnSend        = document.getElementById('btn-send');
const btnNewSession  = document.getElementById('btn-new-session');
const btnTheme       = document.getElementById('btn-theme');
const btnSettings    = document.getElementById('btn-settings');

const textInput          = document.getElementById('text-input');
const messagesEl         = document.getElementById('messages');
const recordingIndicator = document.getElementById('recording-indicator');
const summaryContent     = document.getElementById('summary-content');
const levelSelect        = document.getElementById('user-level');
const topicInput         = document.getElementById('session-topic');

// Settings modal elements
const settingsOverlay  = document.getElementById('settings-overlay');
const btnCloseSettings = document.getElementById('btn-close-settings');
const btnSaveSettings  = document.getElementById('btn-save-settings');
const btnToggleKeyVis  = document.getElementById('btn-toggle-key-vis');
const settingsApiKey   = document.getElementById('settings-api-key');
const settingsModel    = document.getElementById('settings-model');
const settingsTtsSpeed = document.getElementById('settings-tts-speed');
const ttsSpeedVal      = document.getElementById('tts-speed-val');
const settingsAutoTts  = document.getElementById('settings-auto-tts');
const settingsProvider = document.getElementById('settings-provider');
const settingsLocalUrl = document.getElementById('settings-local-url');
const groupApiKey      = document.getElementById('group-api-key');
const groupLocalUrl    = document.getElementById('group-local-url');

let isProcessing = false;
let audioReady = false;
let autoTTS = true;
let ttsSpeed = 0.9;
let currentMode = 'conversation';
let useWebSpeech = false;   // true = browser STT, false = Groq Whisper
let webSpeechPromise = null; // holds the Promise from startWebSpeech()

// Mode labels — change block labels based on practice mode
const MODE_LABELS = {
  conversation: {
    echo: 'Echo this',
    pause: 'Pause & Repeat',
    challenge: 'Try this',
  },
  interview: {
    echo: 'You could say',
    pause: 'Another way to answer',
    challenge: 'Bonus question',
  },
  echoing: {
    echo: 'Echo this',
    pause: 'Now from memory',
    challenge: 'One more',
  },
};

// ── Theme ────────────────────────────────────────────
const iconSun  = document.getElementById('icon-sun');
const iconMoon = document.getElementById('icon-moon');

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  if (theme === 'dark') {
    iconSun.classList.add('hidden');
    iconMoon.classList.remove('hidden');
  } else {
    iconSun.classList.remove('hidden');
    iconMoon.classList.add('hidden');
  }
}

async function initTheme() {
  const saved = await getSetting('theme');
  const preferred = saved || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  applyTheme(preferred);
}

async function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'light';
  const next = current === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  await setSetting('theme', next);
}

// ── Settings ─────────────────────────────────────────
function openSettings() {
  settingsOverlay.classList.remove('hidden');
}
function closeSettings() {
  settingsOverlay.classList.add('hidden');
}

async function loadSettings() {
  const key      = await getSetting('groq_api_key');
  const model    = await getSetting('model');
  const speed    = await getSetting('tts_speed');
  const auto     = await getSetting('auto_tts');
  const prov     = await getSetting('provider');
  const lUrl     = await getSetting('local_url');

  if (key) settingsApiKey.value = key;
  if (model) settingsModel.value = model;
  if (prov) {
    settingsProvider.value = prov;
    toggleProviderUI(prov);
  }
  if (lUrl) settingsLocalUrl.value = lUrl;
  if (speed !== null && speed !== undefined) {
    ttsSpeed = parseFloat(speed);
    settingsTtsSpeed.value = ttsSpeed;
    ttsSpeedVal.textContent = ttsSpeed + 'x';
  }
  if (auto !== null && auto !== undefined) {
    autoTTS = !!auto;
    settingsAutoTts.checked = autoTTS;
  }

  // Apply to modules
  applyApiConfig(key || '', model || 'llama-3.3-70b-versatile', prov || 'groq', lUrl || 'http://localhost:1234');
}

async function saveSettingsToDb() {
  const key   = settingsApiKey.value.trim();
  const model = settingsModel.value;
  const prov  = settingsProvider.value;
  const lUrl  = settingsLocalUrl.value.trim() || 'http://localhost:1234';
  ttsSpeed    = parseFloat(settingsTtsSpeed.value);
  autoTTS     = settingsAutoTts.checked;

  await setSetting('groq_api_key', key);
  await setSetting('model', model);
  await setSetting('provider', prov);
  await setSetting('local_url', lUrl);
  await setSetting('tts_speed', ttsSpeed);
  await setSetting('auto_tts', autoTTS);

  applyApiConfig(key, model, prov, lUrl);
  closeSettings();
}

function applyApiConfig(key, model, prov = 'groq', lUrl = 'http://localhost:1234') {
  setChatConfig({ key, model, prov, lUrl });
  setAudioApiKey(key);
}

function toggleProviderUI(prov) {
  if (prov === 'local') {
    groupApiKey.classList.add('hidden');
    groupLocalUrl.classList.remove('hidden');
  } else {
    groupApiKey.classList.remove('hidden');
    groupLocalUrl.classList.add('hidden');
  }
}

// ── Screen management ────────────────────────────────
function showScreen(screen) {
  [setupScreen, chatScreen, summaryScreen].forEach(s => s.classList.remove('active'));
  screen.classList.add('active');
}

// ── Initialize ───────────────────────────────────────
async function init() {
  initTTS();
  await initTheme();
  await loadSettings();

  // Restore last level
  const lastLevel = await getSetting('level');
  if (lastLevel) levelSelect.value = lastLevel;

  // Event listeners
  btnTheme.addEventListener('click', toggleTheme);
  btnSettings.addEventListener('click', openSettings);
  btnCloseSettings.addEventListener('click', closeSettings);
  btnSaveSettings.addEventListener('click', saveSettingsToDb);
  settingsOverlay.addEventListener('click', (e) => {
    if (e.target === settingsOverlay) closeSettings();
  });
  btnToggleKeyVis.addEventListener('click', () => {
    const isPass = settingsApiKey.type === 'password';
    settingsApiKey.type = isPass ? 'text' : 'password';
  });
  settingsTtsSpeed.addEventListener('input', () => {
    ttsSpeedVal.textContent = settingsTtsSpeed.value + 'x';
  });
  settingsProvider.addEventListener('change', () => {
    toggleProviderUI(settingsProvider.value);
  });

  // Mode selector
  const modeSelector = document.getElementById('mode-selector');
  modeSelector.addEventListener('click', (e) => {
    const card = e.target.closest('.mode-card');
    if (!card) return;
    modeSelector.querySelectorAll('.mode-card').forEach(c => c.classList.remove('active'));
    card.classList.add('active');
    currentMode = card.dataset.mode;
  });

  btnStart.addEventListener('click', handleStart);
  btnEndSession.addEventListener('click', handleEndSession);
  btnSend.addEventListener('click', handleSendText);
  btnNewSession.addEventListener('click', () => showScreen(setupScreen));

  textInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendText();
    }
  });

  // PTT (Push to Talk) — mouse & touch
  btnRecord.addEventListener('mousedown', handleRecordStart);
  btnRecord.addEventListener('mouseup', handleRecordStop);
  btnRecord.addEventListener('mouseleave', handleRecordStop);
  btnRecord.addEventListener('touchstart', (e) => { e.preventDefault(); handleRecordStart(); });
  btnRecord.addEventListener('touchend', (e) => { e.preventDefault(); handleRecordStop(); });

  // PTT — spacebar (hold to record)
  let spaceHeld = false;
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space') return;
    // Don't hijack space when typing in an input/textarea
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    // Don't hijack when chat screen isn't active
    if (!chatScreen.classList.contains('active')) return;
    e.preventDefault();
    if (spaceHeld) return; // ignore key repeat
    spaceHeld = true;
    handleRecordStart();
  });
  document.addEventListener('keyup', (e) => {
    if (e.code !== 'Space') return;
    if (!spaceHeld) return;
    spaceHeld = false;
    handleRecordStop();
  });

  // Check if API key is set (only for Groq), if not prompt settings
  const hasKey = await getSetting('groq_api_key');
  const savedProv = await getSetting('provider');
  if (!hasKey && savedProv !== 'local') {
    openSettings();
  }
}

// ── Start session ────────────────────────────────────
async function handleStart() {
  const prov = settingsProvider.value || await getSetting('provider') || 'groq';

  // Check for API key (only for Groq)
  if (prov !== 'local') {
    const key = await getSetting('groq_api_key');
    if (!key) {
      openSettings();
      return;
    }
  }

  const level = levelSelect.value;
  const topic = topicInput.value.trim();
  const mode = currentMode;

  await setSetting('level', level);

  // Init audio on first session (requires user gesture)
  if (!audioReady) {
    try {
      await initAudio();
      audioReady = true;
    } catch (err) {
      console.warn('Microphone not available:', err);
      // Fallback to Web Speech API if mic init fails
      if (isWebSpeechSupported()) {
        useWebSpeech = true;
        console.log('Using Web Speech API for STT (mic init failed)');
      }
    }
  }

  initChat(level, topic, mode);
  startSession(level, topic);
  messagesEl.innerHTML = '';

  showScreen(chatScreen);

  // Welcome message — different per mode, warm and cordial
  const welcomeMessages = {
    conversation: {
      reply: topic
        ? `Hi there! 😊 Great to see you — I'm glad you're here to practice. So you want to talk about "${topic}"? Love that! It's a really interesting topic. Let's jump in — what's the first thing that comes to mind when you think about ${topic}?`
        : `Hi! 😊 Welcome back — it's great to have you here. Today we'll chat like friends, and I'll give you natural phrases to echo along the way. So, what's on your mind? Pick any topic you like — anything goes!`,
      echo_phrase: topic
        ? {
            phrase: `I'd love to talk about ${topic}.`,
            tip: "Stress the topic — say it like you're genuinely interested",
            chunks: `I'd love to | talk about | ${topic}`
          }
        : {
            phrase: "It's great to be here — let's get started.",
            tip: "Warm and natural — smile while you say it",
            chunks: "It's great to be here | let's get started"
          },
      pause_repeat: topic
        ? `${topic} is something I've always found really interesting.`
        : "I'm really looking forward to hearing what you have to say.",
      nudge: '',
      challenge: topic
        ? `Tell me: why does "${topic}" interest you? Try to answer in 2-3 sentences.`
        : 'Try saying: "I want to talk about..." and finish with your own topic.',
      new_words: [],
    },
    interview: {
      reply: topic
        ? `Hi! Welcome, and thanks for coming in today 😊. I'm really happy to meet you. I'll be conducting your interview for the ${topic} position — we're excited about this role and looking for someone special. So let's start easy — could you tell me a little about yourself and your experience with ${topic}?`
        : `Hi! Welcome, and thanks for being here today 😊. I'm looking forward to this conversation. Before we dive in, what kind of role are you interviewing for? Tell me the position or industry, and I'll make this feel like a real interview.`,
      echo_phrase: topic
        ? {
            phrase: `I've been working in ${topic} for a while now, and I really enjoy the challenges it brings.`,
            tip: "Confident but natural — don't rush, let each part land",
            chunks: `I've been working in ${topic} | for a while now | and I really enjoy | the challenges it brings`
          }
        : {
            phrase: "Thanks for having me — I'm really excited to be here.",
            tip: "Say it warmly, with genuine energy — stress EXCITED",
            chunks: "Thanks for having me | I'm really excited | to be here"
          },
      pause_repeat: topic
        ? `What excites me most about this ${topic} role is the opportunity to make a real impact.`
        : "What excites me most about this role is the opportunity to grow and contribute to the team.",
      nudge: '',
      challenge: topic
        ? `Try answering: "What's the biggest challenge you've faced in ${topic}, and how did you handle it?"`
        : 'Try giving a 30-second introduction: your background, what you do, and why you\'re here.',
      new_words: [],
    },
    echoing: {
      reply: topic
        ? `Hey! 😊 Welcome to your echo drill session! Today's theme is "${topic}" — I'll give you real phrases people use when talking about ${topic}. Just listen, repeat, and make them yours. Let's go!`
        : `Hey! 😊 Glad you're here for some echo practice! I'll throw you natural phrases to listen to and repeat. It's all about rhythm and feeling. Ready? Let's warm up:`,
      echo_phrase: topic
        ? {
            phrase: `Let's talk about ${topic} — it's a great topic to practice.`,
            tip: "Say it smoothly — connect 'let's talk' together like one word",
            chunks: `Let's talk about | ${topic} | it's a great topic | to practice`
          }
        : {
            phrase: "I'm ready to get started — let's do this!",
            tip: "Say it with energy and a smile — stress READY and DO THIS",
            chunks: "I'm ready | to get started | let's do this"
          },
      pause_repeat: topic
        ? `I find ${topic} really fascinating — there's so much to explore.`
        : "This is going to be a great practice session — I can feel it.",
      nudge: '',
      challenge: topic
        ? `Now try: "One thing I'd love to learn more about ${topic} is..."`
        : 'Now try: "I can\'t wait to see how much I improve."',
      new_words: [],
    },
  };

  const welcome = welcomeMessages[mode] || welcomeMessages.conversation;
  addAssistantMessage(welcome);

  // Auto-play the welcome greeting
  if (autoTTS && welcome.reply) {
    speak(welcome.reply, ttsSpeed);
  }
}

// ── Recording (PTT) ─────────────────────────────────
async function handleRecordStart() {
  if (isProcessing) return;
  if (!useWebSpeech && !audioReady) return;
  stopTTS();

  if (useWebSpeech) {
    // Web Speech API mode — starts recognition directly
    webSpeechPromise = startWebSpeech();
  } else {
    // Server mode — record audio for Groq Whisper
    startRecording();
  }

  btnRecord.classList.add('recording');
  recordingIndicator.classList.remove('hidden');
  textInput.classList.add('hidden');
}

async function handleRecordStop() {
  // Guard: check the correct recording source
  const wasRecording = useWebSpeech ? isWebSpeechListening() : isRecording();
  if (!wasRecording) return;

  btnRecord.classList.remove('recording');
  recordingIndicator.classList.add('hidden');
  textInput.classList.remove('hidden');

  if (useWebSpeech) {
    // ── Web Speech API path ──
    stopWebSpeech();
    const text = await webSpeechPromise;
    webSpeechPromise = null;

    if (!text || text.trim().length === 0) return; // nothing captured

    isProcessing = true;
    addUserMessage(text);
    await processUserInput(text);
  } else {
    // ── Groq Whisper path ──
    const audioData = await stopRecording();
    if (!audioData) return;

    isProcessing = true;
    addUserMessage('Transcribing...');

    try {
      const text = await transcribe(audioData);
      if (!text || text.trim().length === 0) {
        updateLastUserMessage("(Couldn't catch that — try again)");
        isProcessing = false;
        return;
      }
      updateLastUserMessage(text);
      await processUserInput(text);
    } catch (err) {
      console.error('Transcription error:', err);

      // Auto-fallback: switch to Web Speech API for future recordings
      if (isWebSpeechSupported()) {
        useWebSpeech = true;
        updateLastUserMessage('⚠ Server STT unavailable — switched to browser speech. Press record again!');
        console.log('Auto-switched to Web Speech API for STT');
      } else {
        updateLastUserMessage(`⚠ ${err.message || 'Transcription failed'} — try typing instead`);
      }
      isProcessing = false;
    }
  }
}

// ── Send text ────────────────────────────────────────
async function handleSendText() {
  const text = textInput.value.trim();
  if (!text || isProcessing) return;
  stopTTS();
  textInput.value = '';
  addUserMessage(text);
  await processUserInput(text);
}

// ── Process user input ───────────────────────────────
async function processUserInput(text) {
  isProcessing = true;
  const loadingEl = addLoadingMessage();

  try {
    let fullText = '';
    await sendMessage(text, (chunk, accumulated) => {
      fullText = accumulated;
    });

    loadingEl.remove();
    const parsed = parseResponse(fullText);
    addAssistantMessage(parsed);
    addExchange(text, parsed);

    // TTS — speak the reply
    if (autoTTS && parsed.reply) {
      speak(parsed.reply, ttsSpeed);
    }
  } catch (err) {
    console.error('Chat error:', err);
    loadingEl.remove();

    // Show the actual error so the user knows what happened
    const errMsg = err.message || 'Unknown error';
    const isKeyError = /api.key|unauthorized|401|invalid.*key/i.test(errMsg);

    addAssistantMessage({
      reply: isKeyError
        ? `API key issue: ${errMsg}. Go to Settings (gear icon) and check your Groq API key.`
        : `Error: ${errMsg}`,
      echo_phrase: null,
      pause_repeat: '',
      nudge: '',
      challenge: '',
      new_words: [],
    });
  }

  isProcessing = false;
}

// ── End session ──────────────────────────────────────
async function handleEndSession() {
  stopTTS();
  const sessionData = endSession();
  if (!sessionData) {
    showScreen(setupScreen);
    return;
  }

  summaryContent.innerHTML = '<p style="text-align:center;color:var(--text-dim)">Generating summary...</p>';
  showScreen(summaryScreen);

  try {
    const summary = await generateSummary();

    await saveSession({ ...sessionData, summary });

    if (sessionData.errors.length) {
      await saveErrors(sessionData.errors);
    }
    if (summary?.new_vocabulary) {
      for (const w of summary.new_vocabulary) {
        await upsertWord(w.word, w.context, w.definition);
      }
    }

    renderSummary(summary, sessionData);
  } catch (err) {
    console.error('Summary error:', err);
    summaryContent.innerHTML = '<p style="text-align:center;color:var(--text-dim)">Couldn\'t generate summary, but your session was saved.</p>';
    await saveSession(sessionData);
  }

  resetChat();
}

// ── UI Helpers ───────────────────────────────────────

function addUserMessage(text) {
  const el = document.createElement('div');
  el.className = 'message user';
  el.textContent = text;
  messagesEl.appendChild(el);
  scrollToBottom();
  return el;
}

function updateLastUserMessage(text) {
  const msgs = messagesEl.querySelectorAll('.message.user');
  const last = msgs[msgs.length - 1];
  if (last) last.textContent = text;
}

function addAssistantMessage(parsed) {
  const el = document.createElement('div');
  el.className = 'message assistant';

  const labels = MODE_LABELS[currentMode] || MODE_LABELS.conversation;

  let html = `<div class="reply">${escapeHtml(parsed.reply)}</div>`;

  // Echo phrase — the core
  if (parsed.echo_phrase) {
    const ep = parsed.echo_phrase;
    html += `
      <div class="echo-block">
        <span class="section-label" style="color:var(--accent)">${escapeHtml(labels.echo)}</span>
        <div class="echo-main">"${escapeHtml(ep.phrase)}"</div>
        ${ep.chunks ? `<div class="echo-chunks">${escapeHtml(ep.chunks)}</div>` : ''}
        ${ep.tip ? `<div class="echo-tip">${escapeHtml(ep.tip)}</div>` : ''}
        <button class="speak-btn" onclick="window.__speakPhrase(this)" data-text="${escapeAttr(ep.phrase)}">
          <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="4,2 14,8 4,14"/></svg>
          Listen & Echo
        </button>
      </div>`;
  }

  // Pause & Repeat phrase
  if (parsed.pause_repeat) {
    html += `
      <div class="pause-block">
        <span class="section-label" style="color:var(--challenge-color)">${escapeHtml(labels.pause)}</span>
        <div class="pause-main">"${escapeHtml(parsed.pause_repeat)}"</div>
        <button class="speak-btn" onclick="window.__speakPhrase(this)" data-text="${escapeAttr(parsed.pause_repeat)}">
          <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="4,2 14,8 4,14"/></svg>
          Listen, Pause, Repeat
        </button>
      </div>`;
  }

  // Gentle nudge
  if (parsed.nudge) {
    html += `
      <div class="nudge-block">
        <span class="section-label" style="color:var(--text-dim)">Btw</span>
        ${escapeHtml(parsed.nudge)}
      </div>`;
  }

  // Challenge
  if (parsed.challenge) {
    html += `
      <div class="challenge">
        <span class="section-label" style="color:var(--success)">${escapeHtml(labels.challenge)}</span>
        ${escapeHtml(parsed.challenge)}
      </div>`;
  }

  // Listen to full reply
  html += `
    <button class="speak-btn" onclick="window.__speakReply(this)" data-text="${escapeAttr(parsed.reply)}">
      <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 5h2.5L8 2v12L4.5 11H2a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><path d="M11 5a4 4 0 0 1 0 6"/></svg>
      Listen
    </button>`;

  el.innerHTML = html;
  messagesEl.appendChild(el);
  scrollToBottom();
  return el;
}

function addLoadingMessage() {
  const el = document.createElement('div');
  el.className = 'message loading';
  el.innerHTML = '<div class="dots"><span></span><span></span><span></span></div>';
  messagesEl.appendChild(el);
  scrollToBottom();
  return el;
}

function scrollToBottom() {
  requestAnimationFrame(() => {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  });
}

function renderSummary(summary, sessionData) {
  if (!summary) {
    summaryContent.innerHTML = '<p>No summary available.</p>';
    return;
  }

  const mins = Math.floor((sessionData.durationSeconds || 0) / 60);
  const userMsgCount = sessionData.messages.filter(m => m.role === 'user').length;
  const rating = summary.stats?.fluency_rating || '—';

  let html = `
    <div class="summary-stats">
      <div class="stat-box">
        <div class="stat-num">${mins}</div>
        <div class="stat-label">min</div>
      </div>
      <div class="stat-box">
        <div class="stat-num">${userMsgCount}</div>
        <div class="stat-label">messages</div>
      </div>
      <div class="stat-box">
        <div class="stat-num">${rating}</div>
        <div class="stat-label">fluency</div>
        ${summary.stats?.confidence ? `<div class="stat-sub">${escapeHtml(summary.stats.confidence)}</div>` : ''}
      </div>
    </div>`;

  // Communication wins
  if (summary.communication_wins) {
    html += `<div class="summary-section">
      <h3>What you did well</h3>
      <div class="next-step" style="border-color: rgba(26,138,92,0.2); background: var(--success-soft)">${escapeHtml(summary.communication_wins)}</div>
    </div>`;
  }

  // Echo highlights
  if (summary.echo_highlights?.length) {
    html += `<div class="summary-section">
      <h3>Phrases to echo</h3>
      <ul>${summary.echo_highlights.map(p => `
        <li class="shadow-recap-item">"${escapeHtml(p)}"
          <button class="speak-btn-inline" onclick="window.__speakPhrase(this)" data-text="${escapeAttr(p)}">
            <svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="4,2 14,8 4,14"/></svg>
          </button>
        </li>`).join('')}
      </ul>
    </div>`;
  }

  // Patterns to absorb
  if (summary.patterns_to_absorb?.length) {
    html += `<div class="summary-section">
      <h3>Patterns to absorb</h3>
      <ul>${summary.patterns_to_absorb.map(p => `
        <li><strong>${escapeHtml(p.pattern)}</strong><br>
        <small>${escapeHtml(p.example)}</small>
        ${p.tip ? `<br><small style="color:var(--text-dim)">${escapeHtml(p.tip)}</small>` : ''}</li>`).join('')}
      </ul>
    </div>`;
  }

  // Vocabulary
  if (summary.new_vocabulary?.length) {
    html += `<div class="summary-section">
      <h3>New words</h3>
      <ul>${summary.new_vocabulary.map(w => `
        <li><strong>${escapeHtml(w.word)}</strong> — ${escapeHtml(w.meaning || w.definition)}</li>`).join('')}
      </ul>
    </div>`;
  }

  // Next session
  if (summary.next_session) {
    html += `<div class="summary-section">
      <h3>Next time</h3>
      <div class="next-step">${escapeHtml(summary.next_session)}</div>
    </div>`;
  }

  summaryContent.innerHTML = html;
}

// ── Global helpers ───────────────────────────────────

window.__speakReply = (btn) => {
  const text = btn.getAttribute('data-text');
  if (text) speak(text, ttsSpeed);
};

window.__speakPhrase = (btn) => {
  const text = btn.getAttribute('data-text');
  // Speak shadowing phrases a bit slower for practice
  if (text) speak(text, Math.max(0.5, ttsSpeed - 0.15));
};

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function escapeAttr(str) {
  if (!str) return '';
  return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ── Boot ─────────────────────────────────────────────
init();

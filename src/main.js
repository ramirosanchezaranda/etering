// ── eterIng — Main entry point ───────────────────────

import { initAudio, startRecording, stopRecording, isRecording, transcribe, releaseAudio, setAudioApiKey, isWebSpeechSupported, startWebSpeech, stopWebSpeech, isWebSpeechListening } from './audio.js';
import { initChat, sendMessage, parseResponse, generateSummary, resetChat, setChatConfig } from './chat.js';
import { initTTS, speak, stop as stopTTS } from './tts.js';
import { startSession, addExchange, endSession, addSessionTransition } from './session.js';
import { saveSession, saveExercises, saveErrors, upsertWord, setSetting, getSetting, upsertChallengeDay } from './db.js';
import { createSessionMachine } from './core/session-machine.js';
import { createTurnOrchestrator } from './core/turn-orchestrator.js';
import { encryptSecret, decryptSecret } from './core/secret-store.js';
import { renderHistory } from './ui/history.js';
import { renderChallenge } from './ui/challenge.js';
import { renderAssistantMessage } from './ui/messages.js';
import { renderSummary as renderSummaryView } from './ui/summary.js';
import { initLessons } from './ui/lessons.js';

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
let hasServerKey = false;    // true when the backend has its own Groq key configured
let localProviderEnabled = true; // false when the backend refuses to proxy a local LLM
let visionModel = 'meta-llama/llama-4-scout-17b-16e-instruct'; // overridden by /api/config

// ── Turn metrics ─────────────────────────────────────
// Captured between ptt_down → ptt_up and between TTS.start → TTS.end.
// Consumed by addExchange() so each Turn persists real timings.
let recordingStartedAt = 0;   // ms timestamp at PTT down / text submit
let userSpeakingMs = 0;       // ms spent recording the last user turn
let ttsStartedAt = 0;         // ms timestamp when TTS began speaking
let aiSpeakingMs = 0;         // ms the assistant TTS spoke in last turn

const sessionMachine = createSessionMachine();
const turnOrchestrator = createTurnOrchestrator({ machine: sessionMachine, sendMessage, parseResponse });
sessionMachine.subscribe(addSessionTransition);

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
  shadowing: {
    echo: 'Shadow this (speak along)',
    pause: 'Now on your own',
    challenge: 'Push the pace',
  },
};

function ensureTurnInputReady(source = 'text') {
  const current = sessionMachine.getState();

  if (current === 'practice_loop' && sessionMachine.can('challenge_answered')) {
    sessionMachine.transition('challenge_answered', { source });
  }

  if (sessionMachine.getState() === 'recoverable_error' && sessionMachine.can('retry')) {
    sessionMachine.transition('retry', { source });
  }
}

function toLegacyAssistantShape(output) {
  if (!output || typeof output !== 'object') return output;

  const echoText = output?.echo_phrase?.text || output?.echo_phrase?.phrase || '';
  const pauseText = typeof output?.pause_repeat === 'string'
    ? output.pause_repeat
    : output?.pause_repeat?.text || '';

  return {
    ...output,
    reply_es: output?.reply_es || '',
    echo_phrase: output.echo_phrase
      ? {
          ...output.echo_phrase,
          phrase: echoText,
          tip: output.echo_phrase?.deliveryTip || output.echo_phrase?.tip || '',
          translation_es: output.echo_phrase?.translation_es || '',
        }
      : null,
    pause_repeat: pauseText,
    pause_repeat_translation_es: output?.pause_repeat?.translation_es || '',
    challenge: output?.mini_challenge?.prompt || output?.challenge || '',
    challenge_translation_es: output?.mini_challenge?.translation_es || '',
    nudge: output?.soft_correction?.recast || output?.nudge || '',
    pronunciation_help: output?.pronunciation_help || null,
  };
}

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
  const storedKey = await getSetting('groq_api_key');
  const key      = storedKey ? await decryptSecret(storedKey) : '';
  const model    = await getSetting('model');
  const speed    = await getSetting('tts_speed');
  const auto     = await getSetting('auto_tts');
  const prov     = await getSetting('provider');
  const lUrl     = await getSetting('local_url');

  if (key) settingsApiKey.value = key;
  if (model) settingsModel.value = model;
  // A saved model that is no longer offered (e.g. a retired one) leaves the
  // select empty — fall back to the default.
  if (!settingsModel.value) settingsModel.value = 'llama-3.3-70b-versatile';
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
  applyApiConfig(key || '', settingsModel.value, prov || 'groq', lUrl || 'http://localhost:1234');
}

async function saveSettingsToDb() {
  const key   = settingsApiKey.value.trim();
  const model = settingsModel.value;
  const prov  = settingsProvider.value;
  const lUrl  = settingsLocalUrl.value.trim() || 'http://localhost:1234';
  ttsSpeed    = parseFloat(settingsTtsSpeed.value);
  autoTTS     = settingsAutoTts.checked;

  const encrypted = key ? await encryptSecret(key) : '';
  await setSetting('groq_api_key', encrypted);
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

  // Warn if the user picks "local" on a deployed site — it will fail.
  const warning = document.getElementById('local-prod-warning');
  if (warning) {
    warning.style.display = (prov === 'local' && !localProviderEnabled) ? 'block' : 'none';
  }
}

// ── Screen management ────────────────────────────────
function showScreen(screen) {
  [setupScreen, chatScreen, summaryScreen].forEach(s => s.classList.remove('active'));
  screen.classList.add('active');
}

// ── Initialize ───────────────────────────────────────
async function fetchServerConfig() {
  try {
    const res = await fetch('/api/config', { method: 'GET' });
    if (!res.ok) return;
    const data = await res.json();
    hasServerKey = !!data?.hasServerKey;
    localProviderEnabled = data?.localProviderEnabled !== false;
    if (data?.visionModel) visionModel = data.visionModel;
  } catch {
    // Offline or dev backend down — assume no server key.
    hasServerKey = false;
  }
}

async function init() {
  initTTS();
  await initTheme();
  await fetchServerConfig();
  await loadSettings();

  // Reflect server-key availability in the Settings dialog placeholder / hint.
  const hint = settingsApiKey?.parentElement?.parentElement?.querySelector('.settings-hint');
  if (hasServerKey && settingsApiKey && hint) {
    settingsApiKey.placeholder = 'gsk_... (leave empty to use the shared key)';
    hint.innerHTML = 'A shared Groq key is available on the server — you can leave this blank. Bring your own at <a href="https://console.groq.com/keys" target="_blank">console.groq.com/keys</a> for unlimited usage.';
  }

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

  // Setup tabs: Practice / History / Challenge
  const setupNav = document.getElementById('setup-nav');
  if (setupNav) {
    setupNav.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-tab]');
      if (!btn) return;
      const tab = btn.dataset.tab;
      setupNav.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));

      document.querySelectorAll('.setup-tab').forEach(el => el.classList.add('hidden'));
      const active = document.getElementById(`setup-tab-${tab}`);
      if (active) active.classList.remove('hidden');

      // Lessons render wider content than the setup form.
      document.querySelector('.setup-card')?.classList.toggle('wide', tab === 'lessons');

      if (tab === 'history') {
        await renderHistory(document.getElementById('history-list'));
      } else if (tab === 'challenge') {
        await renderChallenge(
          document.getElementById('challenge-grid'),
          document.getElementById('challenge-summary'),
        );
      }
    });
  }

  initLessons(document.getElementById('setup-tab-lessons'), {
    speak: (text) => speak(text, Math.max(0.5, ttsSpeed - 0.1)),
    getLevel: () => levelSelect.value,
    getVisionModel: () => visionModel,
  });

  btnStart.addEventListener('click', handleStart);
  btnEndSession.addEventListener('click', handleEndSession);
  btnSend.addEventListener('click', handleSendText);
  btnNewSession.addEventListener('click', () => {
    showScreen(setupScreen);
    // Reset to the Practice tab after finishing a session
    const nav = document.getElementById('setup-nav');
    if (nav) {
      nav.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.tab === 'practice'));
    }
    document.querySelectorAll('.setup-tab').forEach(el => el.classList.add('hidden'));
    const practiceTab = document.getElementById('setup-tab-practice');
    if (practiceTab) practiceTab.classList.remove('hidden');
    document.querySelector('.setup-card')?.classList.remove('wide');
  });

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

  // Check if API key is set (only for Groq). If no key is set AND the server
  // doesn't have one either, prompt the Settings dialog on first use.
  const encKey = await getSetting('groq_api_key');
  const hasKey = encKey ? !!(await decryptSecret(encKey)) : false;
  const savedProv = await getSetting('provider');
  if (!hasKey && !hasServerKey && savedProv !== 'local') {
    openSettings();
  }
}

// ── Start session ────────────────────────────────────
async function handleStart() {
  const prov = settingsProvider.value || await getSetting('provider') || 'groq';

  // Check for API key (only for Groq). Accept either a user-provided key
  // stored locally OR a server-side fallback key exposed via /api/config.
  if (prov !== 'local') {
    const encKey = await getSetting('groq_api_key');
    const key = encKey ? await decryptSecret(encKey) : '';
    if (!key && !hasServerKey) {
      openSettings();
      return;
    }
  }

  const level = levelSelect.value;
  const topic = topicInput.value.trim();
  const mode = currentMode;

  sessionMachine.force('setup');
  if (sessionMachine.can('start_session')) {
    sessionMachine.transition('start_session', { level, topic, mode });
  }

  await setSetting('level', level);

  // Init audio on first session (requires user gesture)
  let audioInitFailed = false;
  if (!audioReady) {
    try {
      await initAudio();
      audioReady = true;
    } catch (err) {
      audioInitFailed = true;
      console.warn('Microphone not available:', err);
      // Fallback to Web Speech API if mic init fails
      if (isWebSpeechSupported()) {
        useWebSpeech = true;
        console.log('Using Web Speech API for STT (mic init failed)');
      }
    }
  }

  if (audioInitFailed) {
    if (sessionMachine.can('audio_error')) {
      sessionMachine.transition('audio_error', { fallback: useWebSpeech ? 'web_speech' : 'text_only' });
    }

    if (useWebSpeech && sessionMachine.can('mic_recovered')) {
      sessionMachine.transition('mic_recovered', { via: 'web_speech' });
    }
  } else if (sessionMachine.can('audio_ready')) {
    sessionMachine.transition('audio_ready', { via: useWebSpeech ? 'web_speech' : 'microphone' });
  }

  initChat(level, topic, mode);
  startSession(level, topic, { mode });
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
    shadowing: {
      reply: topic
        ? `Welcome to shadowing practice! 🎧 Today we're working with "${topic}". I'll say a phrase — your job is to speak along WITH me, matching rhythm and melody, not just repeating after. Ready? Listen first, then shadow on the second play.`
        : `Welcome to shadowing practice! 🎧 I'll say a phrase — your job is to speak along WITH me, copying my rhythm and melody, not repeating after. Listen once, then shadow on the replay. Let's begin.`,
      echo_phrase: topic
        ? {
            phrase: `The thing I love most about ${topic} is how much there is to explore.`,
            tip: "Match the rising and falling — don't flatten the sentence",
            chunks: `The thing I love most | about ${topic} | is how much | there is to explore`
          }
        : {
            phrase: "The more I practice, the more natural it starts to feel.",
            tip: "Follow the melody — stress MORE and NATURAL",
            chunks: "The more I practice | the more natural | it starts to feel"
          },
      pause_repeat: topic
        ? `Once you get into it, ${topic} kind of pulls you in.`
        : "Once you get into it, it kind of pulls you in.",
      nudge: '',
      challenge: topic
        ? `Replay and shadow the echo phrase at full speed. Try to start a beat after I begin.`
        : `Replay and shadow the echo phrase at full speed. Start a beat after I begin.`,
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

  ensureTurnInputReady('voice');
  if (sessionMachine.can('ptt_down')) {
    sessionMachine.transition('ptt_down', {
      provider: useWebSpeech ? 'web_speech' : 'server_stt',
    });
  }

  stopTTS();

  recordingStartedAt = Date.now();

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

  if (sessionMachine.can('ptt_up')) {
    sessionMachine.transition('ptt_up', {
      provider: useWebSpeech ? 'web_speech' : 'server_stt',
    });
  }

  btnRecord.classList.remove('recording');
  recordingIndicator.classList.add('hidden');
  textInput.classList.remove('hidden');

  // Capture user speaking duration (PTT down → PTT up)
  userSpeakingMs = recordingStartedAt ? Date.now() - recordingStartedAt : 0;
  recordingStartedAt = 0;

  if (useWebSpeech) {
    // ── Web Speech API path ──
    stopWebSpeech();
    const text = await webSpeechPromise;
    webSpeechPromise = null;

    if (!text || text.trim().length === 0) {
      if (sessionMachine.can('stt_fail')) {
        sessionMachine.transition('stt_fail', { reason: 'empty_web_speech' });
      }
      return; // nothing captured
    }

    if (sessionMachine.can('stt_ok')) {
      sessionMachine.transition('stt_ok', {
        text,
        provider: 'web_speech',
      });
    }

    isProcessing = true;
    addUserMessage(text);
    await processUserInput(text, {
      inputSource: 'voice',
      stt: {
        transcript: text,
      },
    });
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
        if (sessionMachine.can('stt_fail')) {
          sessionMachine.transition('stt_fail', { reason: 'empty_server_stt' });
        }
        isProcessing = false;
        return;
      }

      if (sessionMachine.can('stt_ok')) {
        sessionMachine.transition('stt_ok', {
          text,
          provider: 'server_stt',
        });
      }

      updateLastUserMessage(text);
      await processUserInput(text, {
        inputSource: 'voice',
        stt: {
          transcript: text,
        },
      });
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

      if (sessionMachine.can('stt_fail')) {
        sessionMachine.transition('stt_fail', {
          reason: err?.message || 'stt_failed',
        });
      }
      isProcessing = false;
    }
  }
}

// ── Send text ────────────────────────────────────────
async function handleSendText() {
  const text = textInput.value.trim();
  if (!text || isProcessing) return;

  ensureTurnInputReady('text');
  if (sessionMachine.can('text_submit')) {
    sessionMachine.transition('text_submit', { text });
  }

  stopTTS();
  textInput.value = '';
  addUserMessage(text);
  await processUserInput(text, { inputSource: 'text' });
}

// ── Process user input ───────────────────────────────
async function processUserInput(text, meta = {}) {
  isProcessing = true;
  const loadingEl = addLoadingMessage();
  const inputSource = meta.inputSource || 'text';

  // Stream "reply" progressively so the user sees something typing.
  // We keep the full raw buffer for JSON parsing at the end.
  const streamEl = loadingEl.querySelector('.stream-preview');
  let hasRenderedStream = false;

  try {
    const turnResult = await turnOrchestrator.runTurn(text, (chunk, accumulated) => {
      void chunk;
      const partial = extractPartialReply(accumulated);
      if (partial && streamEl) {
        streamEl.textContent = partial;
        if (!hasRenderedStream) {
          loadingEl.classList.add('streaming');
          hasRenderedStream = true;
        }
        scrollToBottom();
      }
    });

    const parsed = turnResult.output;
    const uiData = toLegacyAssistantShape(parsed);

    loadingEl.remove();
    addAssistantMessage(uiData);

    // TTS — speak the reply (measure AI speaking time)
    aiSpeakingMs = 0;
    if (autoTTS && uiData.reply) {
      if (sessionMachine.can('auto_tts')) {
        sessionMachine.transition('auto_tts');
      }
      ttsStartedAt = Date.now();
      setSpeakingUI(true);
      try {
        await speak(uiData.reply, ttsSpeed);

        // Bilingual bridge: the student wrote in Spanish — play the English
        // recast twice (natural + slower) so they can physically shadow it.
        // This is the core coaching moment; spoken output is where learning
        // actually happens.
        const isBilingualBridge = parsed?.soft_correction?.reason === 'bilingual_bridge';
        const recastText = isBilingualBridge ? (parsed.soft_correction.recast || '') : '';
        if (recastText) {
          await new Promise(r => setTimeout(r, 450));
          await speak(recastText, ttsSpeed);
          await new Promise(r => setTimeout(r, 600));
          await speak(recastText, Math.max(0.55, ttsSpeed - 0.2));
        }

        // In shadowing mode, play the echo phrase twice: once as reference,
        // then at slightly slower pace so the student can shadow along.
        if (currentMode === 'shadowing') {
          const shadowText = uiData?.echo_phrase?.phrase || uiData?.echo_phrase?.text || '';
          if (shadowText) {
            await new Promise(r => setTimeout(r, 400));
            await speak(shadowText, ttsSpeed);
            await new Promise(r => setTimeout(r, 600));
            await speak(shadowText, Math.max(0.55, ttsSpeed - 0.15));
          }
        }
      } finally {
        setSpeakingUI(false);
      }
      aiSpeakingMs = ttsStartedAt ? Date.now() - ttsStartedAt : 0;
      ttsStartedAt = 0;
      if (sessionMachine.can('tts_done')) {
        sessionMachine.transition('tts_done');
      }
    } else if (sessionMachine.can('skip_tts')) {
      sessionMachine.transition('skip_tts');
    }

    addExchange(text, parsed, {
      inputSource,
      stt: meta.stt,
      startedAt: meta.startedAt,
      endedAt: new Date().toISOString(),
      turnLatencyMs: turnResult.turnLatencyMs,
      userSpeakingMs: inputSource === 'voice' ? userSpeakingMs : 0,
      aiSpeakingMs,
      practice: {
        echoDone: false,
        pauseRepeatDone: false,
        challengeAnswered: false,
      },
    });
    // Reset per-turn metrics once consumed
    userSpeakingMs = 0;
  } catch (err) {
    console.error('Chat error:', err);
    loadingEl.remove();

    // Show the actual error so the user knows what happened
    const errMsg = err.message || 'Unknown error';
    const isKeyError = /api.key|unauthorized|401|invalid.*key/i.test(errMsg);
    const isTimeout = /timed out|too long/i.test(errMsg);
    const isLocalReachError = /fetch failed|ECONNREFUSED|connect/i.test(errMsg);
    const isRateLimited = /rate limit|429/i.test(errMsg);

    let friendly;
    if (isKeyError) {
      friendly = `API key issue: ${errMsg}. Open Settings (gear icon) and check your Groq API key.`;
    } else if (isRateLimited) {
      friendly = `The shared key is busy right now. Wait a moment, or add your own Groq key in Settings for unlimited usage.`;
    } else if (isTimeout) {
      friendly = `The model took too long. Try again, or pick the "Llama 3.1 8B (fast)" model in Settings.`;
    } else if (isLocalReachError) {
      friendly = `Can't reach the local LLM server. Is LM Studio / Ollama running on the URL set in Settings?`;
    } else {
      friendly = `Something went wrong: ${errMsg}`;
    }

    addAssistantMessage({
      reply: friendly,
      echo_phrase: null,
      pause_repeat: '',
      nudge: '',
      challenge: '',
      new_words: [],
    });
  } finally {
    isProcessing = false;
  }
}

// ── End session ──────────────────────────────────────
async function handleEndSession() {
  // Only ask for confirmation when there's an active session with real content.
  if (chatScreen.classList.contains('active')) {
    const hasTurns = messagesEl.querySelectorAll('.message.user').length > 0;
    if (hasTurns && !window.confirm('End this session and see your summary?')) {
      return;
    }
  }

  stopTTS();
  if (sessionMachine.can('end_session')) {
    sessionMachine.transition('end_session');
  }

  const sessionData = endSession();
  if (!sessionData) {
    showScreen(setupScreen);
    return;
  }

  // Release the microphone so the browser indicator turns off between sessions.
  try {
    releaseAudio();
    audioReady = false;
  } catch {
    // ignore
  }

  summaryContent.innerHTML = '<p style="text-align:center;color:var(--text-dim)">Generating summary...</p>';
  showScreen(summaryScreen);

  try {
    const summaryResult = await turnOrchestrator.runSummary(generateSummary);
    const summary = summaryResult.summary;

    await saveSession({ ...sessionData, summary });
    await saveExercises(sessionData.exercises || []);

    const today = new Date();
    const dayNumber = Math.max(1, Math.min(21, Math.ceil((sessionData.totalTurns || 1) / 3)));
    await upsertChallengeDay({
      challengeId: 'default_21_day',
      dayNumber,
      date: today.toISOString(),
      status: 'completed',
      required: {
        minMinutes: 5,
        minTurns: 3,
        includeVoiceRecording: false,
      },
      result: {
        sessionId: sessionData.id,
        reflection: (summary.communication_wins && summary.communication_wins[0]) || 'Session completed.',
        streakAfterCompletion: dayNumber,
      },
      focus: {
        topic: sessionData.topic || '',
        microGoalLabel: sessionData.microGoals?.[0]?.label || 'Speak every turn',
      },
    });

    if (sessionData.errors.length) {
      await saveErrors(sessionData.errors);
    }

    const vocab = Array.isArray(summary.vocabulary)
      ? summary.vocabulary
      : Array.isArray(summary.new_vocabulary)
        ? summary.new_vocabulary
        : [];

    for (const w of vocab) {
      const term = w.term || w.word;
      if (term) {
        await upsertWord(term, w.context || w.example || '', w.meaning_es || w.meaning || w.definition || '');
      }
    }

    turnOrchestrator.markPersistDone({
      sessionId: sessionData.id,
      exercises: (sessionData.exercises || []).length,
    });

    if (sessionMachine.can('reset')) {
      sessionMachine.transition('reset');
    }

    renderSummary(summary, sessionData);
  } catch (err) {
    console.error('Summary error:', err);
    summaryContent.innerHTML = '<p style="text-align:center;color:var(--text-dim)">Couldn\'t generate summary, but your session was saved.</p>';
    await saveSession(sessionData);

    if (sessionMachine.can('summary_fail')) {
      sessionMachine.transition('summary_fail', { message: err?.message || 'summary_failed' });
    }
    turnOrchestrator.markPersistDone({
      sessionId: sessionData.id,
      fallback: true,
    });
    if (sessionMachine.can('reset')) {
      sessionMachine.transition('reset');
    }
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
  const labels = MODE_LABELS[currentMode] || MODE_LABELS.conversation;
  const el = renderAssistantMessage(messagesEl, parsed, labels);
  scrollToBottom();
  return el;
}

function addLoadingMessage() {
  const el = document.createElement('div');
  el.className = 'message loading';
  el.innerHTML = `
    <div class="dots"><span></span><span></span><span></span></div>
    <div class="stream-preview"></div>
  `;
  messagesEl.appendChild(el);
  scrollToBottom();
  return el;
}

/**
 * Try to extract the "reply" field from a partial streamed JSON buffer so we
 * can show progressive text to the user instead of three dots forever.
 * Returns empty string while the key hasn't appeared yet.
 */
function extractPartialReply(buffer) {
  if (!buffer || typeof buffer !== 'string') return '';
  const keyIdx = buffer.indexOf('"reply"');
  if (keyIdx < 0) return '';

  // Find the opening quote of the value
  const afterKey = buffer.slice(keyIdx + 7);
  const colonIdx = afterKey.indexOf(':');
  if (colonIdx < 0) return '';

  const tail = afterKey.slice(colonIdx + 1);
  const openQuote = tail.indexOf('"');
  if (openQuote < 0) return '';

  let out = '';
  for (let i = openQuote + 1; i < tail.length; i++) {
    const c = tail[i];
    if (c === '\\') {
      const next = tail[i + 1];
      if (next === 'n') out += '\n';
      else if (next === 't') out += '\t';
      else if (next === '"') out += '"';
      else if (next === '\\') out += '\\';
      else if (next) out += next;
      i++;
      continue;
    }
    if (c === '"') return out; // closing quote reached
    out += c;
  }
  return out; // still streaming — partial string
}

function scrollToBottom() {
  requestAnimationFrame(() => {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  });
}

/**
 * Toggle the "AI is speaking" visual indicator. The chat area gets a subtle
 * border pulse and the recording button is decorated with a hint that holding
 * it interrupts the TTS (barge-in is already wired — this is just feedback).
 */
function setSpeakingUI(speaking) {
  if (speaking) {
    chatScreen.classList.add('tts-speaking');
    btnRecord.setAttribute('title', 'Hold to interrupt and talk');
  } else {
    chatScreen.classList.remove('tts-speaking');
    btnRecord.setAttribute('title', 'Hold to talk');
  }
}

function renderSummary(summary, sessionData) {
  renderSummaryView(summaryContent, summary, sessionData);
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

// ── Boot ─────────────────────────────────────────────
init();

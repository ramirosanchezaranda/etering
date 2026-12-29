# eterIng — Learn English with AI

Practice English by **listening, repeating and absorbing** — not studying grammar.
eterIng is a voice-first web app that gives you natural phrases to echo, a friendly AI partner to converse with, and structured feedback at the end of each session.

- 🎙️ **Push-to-talk** voice input (hold the mic button or the spacebar)
- 🗣️ **Echoing + Pause-and-Repeat** pedagogy baked into every turn
- 🧩 Three modes: **Free Talk**, **Interview**, **Echo Drills**
- 🧠 Works with **Groq** (cloud) or any **local** OpenAI-compatible server (LM Studio, Ollama…)
- 💾 All your sessions, vocabulary and progress stay in your browser (IndexedDB)

---

## Quick start

### 1. Requirements

- Node.js **22+**
- A [Groq API key](https://console.groq.com/keys) (free tier is enough) **or** a local OpenAI-compatible server such as [LM Studio](https://lmstudio.ai/) or [Ollama](https://ollama.com/) with an OpenAI-compatible endpoint

### 2. Install

```bash
git clone <this repo>
cd eterIng
npm install
```

### 3. Configure

Copy the example env file and add your Groq API key (only needed if you'll use the cloud provider and want it on the server side):

```bash
cp .env.example .env
```

Edit `.env`:

```
GROQ_API_KEY=gsk_your_key_here
```

> **Tip:** you don't *have* to put the key in `.env` — the Settings dialog inside the app also accepts a key and stores it locally in your browser. Use `.env` only if you want a shared default.

### 4. Run in development

```bash
npm run dev
```

That starts the Express proxy (port `3001`) and the Vite dev server (port `5173`) in parallel. Open <http://localhost:5173>.

### 5. First use

1. Open the app → click the ⚙️ icon.
2. Choose your provider:
   - **Groq (cloud)** → paste your API key.
   - **LM Studio / Local** → make sure the server is running and exposes `http://localhost:1234` (or whatever URL you use).
3. Pick a model, hit **Save**.
4. Back on the main screen: choose a mode, level and (optional) topic, then **Start Session**.
5. Hold the mic or the **spacebar** to speak — release to send.

---

## Interface language

The interface is in **Spanish by default** (the app is built for Spanish speakers) and can be switched to English in **Settings → Interface language**. UI strings use the English text as the key: JavaScript wraps them in `t('…')` (`src/i18n.js`), static HTML is translated on load, and the Spanish dictionary lives in `src/i18n/es.js`. `tests/i18n.test.js` fails if any `t('…')` call, HTML string or catalog label has no Spanish entry, or if a translation drops a `{placeholder}`.

## Languages

Pick the language to learn on the Practice tab: **English**, **French** or **Japanese**. Explanations and translations are always in Spanish.

**Tutor speaks** controls how much Spanish the tutor uses:

| Option | Behaviour |
| --- | --- |
| **Spanish first** | The tutor talks to you in Spanish and hands you phrases in the target language — *Se dice "I learn English"*. As you start answering in the target language, it gradually switches to it (and goes back to more Spanish if you get lost). Quoted phrases are read with a native voice and the rest with a Spanish voice; speech recognition auto-detects whether you answered in Spanish or the target language. |
| **Only the language** | Full immersion: replies in the target language with Spanish subtitles. |
| **Auto** | Spanish first for Beginner, immersion for Intermediate and Advanced. |

Japanese phrases always come with a **romaji** reading, and the pronunciation coach focuses on the sounds each language is hard at for Spanish speakers (TH and V/B in English; nasal vowels and the French R; long vowels, っ and pitch accent in Japanese). Lessons, the Review deck and saved vocabulary are kept per language. Adding a language means adding one entry to `src/languages.js`.

## Practice modes

| Mode | What it's for |
| --- | --- |
| **Free Talk** | Open conversation. The AI reacts and gives you a phrase to echo, a second one to repeat from memory and a mini challenge. |
| **Interview** | The AI plays a real interviewer for the role/industry you set as topic. The echo + pause-repeat blocks are **sample answers you could give**, not more questions. |
| **Echo Drills** | Intensive repetition. Every turn floods you with three topic-specific phrases to shadow. |
| **Shadowing** | The AI plays the main phrase twice (reference + slower replay) so you can speak *along with* it, copying rhythm and melody in real time. |

## Tech tab — language for tech jobs

For developers, data people and ops engineers who need the language at work. Pick your **role** (Frontend, Backend, Full-stack, Data Analyst, Data Science / ML, Data Engineer, DevOps / SRE, QA, Mobile) and optionally your **stack**; both are remembered.

| Tool | What it does |
| --- | --- |
| **Speak** | Voice sessions in work scenarios: **daily stand-up**, **tech interview**, **mock interview (scored)**, **code review**, **explain to non-tech**, **incident / on-call**, **sprint planning** and **pair programming**. The tutor stays in character (team lead, interviewer, reviewer, PM, incident commander…) and every turn gives you a phrase you could say next, with vocabulary from your role. Add optional context ("we're migrating to Next.js") to shape the situation. Uses the selected language and "Tutor speaks" setting, and counts toward your streak like any session. |
| **Write** | Paste a Slack message, stand-up update, PR description, commit message, bug report or stakeholder email — in English, Spanish or a mix — and get the version a native colleague would write, the main changes explained in Spanish, and reusable phrases you can save to Review. |
| **Say it right** | Tech words Spanish speakers often mispronounce (cache, queue, width, SQL, Kubernetes, Azure…), with a Spanish-style respelling, IPA and the usual mistake; your role's terms come first. Listen and save the tricky ones to Review. (English only.) |

**Mock interview (scored)** asks exactly six questions (intro, STAR, a concept to explain, a past project, a trade-off, motivation) and, when you end the session, shows a scorecard: overall /10, clarity / structure / vocabulary / fluency / relevance /5, strengths, what to improve and stronger versions of your two weakest answers. Paste the **job description** and your **CV** (optional, stored only in the browser) and both interview scenarios ask about your real experience.

Roles, scenarios and terms live in `src/work/catalog.js`, so adding a scenario or a role is a data change.

## Lessons tab

Quick tools for real-life vocabulary, outside a voice session:

| Tool | What it does |
| --- | --- |
| **Tiny Lesson** | Describe a situation ("reservar mesa para cuatro", "perdí el pasaporte") and get vocabulary, ready-to-use phrases and grammar/culture tips for it. |
| **Slang Hang** | A realistic conversation between two native speakers, revealed one message at a time. Tap a highlighted expression to see what it means; translate any message. Replies that come back as a single line are retried automatically. |
| **Word Cam** | Take or pick a photo; the vision model names the objects in it and gives related words and example phrases. Photos are downscaled to 1024 px JPEG in the browser before upload. |
| **Dictation** | Five sentences at your level (optional topic) read aloud — replay or slow them down, type what you hear and get each word checked (spelling and accents count; Japanese can be typed in romaji). At the end, save the words you missed to Review. |
| **Story** | A short graded story: tap any sentence to hear it or play the whole story with the current sentence highlighted, show the Spanish translation, save key words and answer three comprehension questions. |

Every word and phrase can be played with TTS, and words can be saved to your vocabulary (IndexedDB).

## Review (spaced repetition)

Words you save in Lessons, and the new words from each session summary, go into your vocabulary. The **Review** tab turns them into flashcards: you hear the word, try to recall it, check the translation and example, and grade yourself (Again / Hard / Good / Easy). A simplified SM-2 schedule decides when each word comes back — forgotten words return in 10 minutes, known ones after 1, 3, 8… days. Each review session has up to 20 cards (at most 10 new). The tab badge shows how many are due; keyboard: Space to reveal, 1–4 to grade.


## Keyboard shortcuts

- **Space (hold)** — push-to-talk (only when the chat input is not focused)
- **Enter** — send the text in the input field

---

## Deployment

### Vercel

The repo ships with serverless handlers in `api/*.js` and a `vercel.json`. Deploy as usual:

```bash
vercel
```

Environment variables:

| Name | Purpose |
| --- | --- |
| `GROQ_API_KEY` | Default server-side Groq key. If set, **users can use the app without configuring their own key** (see "Sharing one key with many users" below). |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Redis used for the shared-key rate limit. **Required on Vercel** for a real limit: serverless instances don't share memory. The `KV_REST_API_URL` / `KV_REST_API_TOKEN` variables that a Vercel KV / Upstash integration injects also work. |
| `ALLOWED_ORIGINS` | Extra origins allowed to call the API. Same-origin requests are always accepted, so you only need this if the frontend lives on a different domain. |
| `RATE_WINDOW_MS` / `RATE_MAX` | Rate-limit window and max requests per window per IP for anonymous callers of the shared key (defaults: 60 000 ms / 30). Requests that bring their own `X-Api-Key` bypass this limit. |
| `ALLOWED_MODELS` | Comma-separated models the shared key may use (default: `openai/gpt-oss-120b,openai/gpt-oss-20b`). Users with their own key can pick any model. |
| `VISION_MODEL` / `MAX_IMAGE_CHARS` | Model used by Word Cam (default `qwen/qwen3.8-27b`, a preview model on Groq) and the max size of the inline image (default 3 000 000 chars). With the shared key, image requests may only use this model. |
| `MAX_TOKENS` / `MAX_MESSAGES` / `MAX_INPUT_CHARS` | Server-side caps on every chat request (defaults: 2048 / 80 / 120 000). |
| `ALLOW_LOCAL_PROVIDER` / `LOCAL_LLM_HOSTS` | The "local" provider makes the server call a URL sent by the browser. It is **off in production** (Vercel or `NODE_ENV=production`) and only reaches loopback hosts; `LOCAL_LLM_HOSTS` adds more (e.g. a LAN IP). |
| `TRUST_PROXY` | Self-hosting behind nginx/Caddy: set to `1` so the rate limit sees the real client IP. |
| `PORT` | Port for the Express server when self-hosting (defaults to `3001`). |

> **Groq limits:** the free plan caps tokens per minute and requests per day, per model and per organization (every app with a key from the same organization shares them). When a model runs out, the server moves on to the other allowed models; when all of them are out, the app says how long to wait. For steady use, move the key to Groq's Developer plan.

### Sharing one key with many users

If you set `GROQ_API_KEY` on the backend:

1. The client calls `GET /api/config` at boot and learns there is a server key.
2. The Settings dialog shows a hint saying the shared key is available — users can leave the field empty.
3. The onboarding modal does **not** pop up on first use.
4. Requests without `X-Api-Key` are **rate-limited per IP** (`RATE_MAX` / `RATE_WINDOW_MS`) and restricted to `ALLOWED_MODELS`, with `max_tokens` and history size capped server-side.
5. Users who want unlimited usage can always paste their own Groq key in Settings; those requests bypass the rate limit and the model allow-list.

**Security checklist for a public deployment:**
- ✅ Connect Upstash / Vercel KV so the rate limit is shared across serverless instances (without it, each instance counts on its own).
- ✅ Tune `RATE_MAX` to something that matches your Groq plan.
- ✅ Never check `.env` into git (`.gitignore` already excludes it).
- ✅ Monitor your Groq billing dashboard for spikes.

> ⚠️ The **Local** provider only works when you run the app on the same machine as your local LLM. The Settings panel warns about this automatically on deployed sites.

### Custom Node host

```bash
npm run build
npm start
```

`server.js` serves the API on port `3001`. Put a reverse proxy (nginx, Caddy…) in front of it and serve the `dist/` folder statically.

---

## Architecture

```
┌─ index.html
├─ src/
│  ├─ main.js              ← UI glue + event wiring
│  ├─ chat.js              ← LLM client (stream, timeout, history hygiene)
│  ├─ audio.js             ← MediaRecorder + Web Speech fallback
│  ├─ tts.js               ← SpeechSynthesis wrapper
│  ├─ session.js           ← Session data model + timer
│  ├─ db.js                ← IndexedDB persistence
│  ├─ prompts.js           ← Pedagogical prompts + strict v1.0 JSON contract
│  ├─ languages.js         ← Target languages (voice, traps, reading) + guidance
│  ├─ welcome.js           ← Instant English welcome messages
│  ├─ work/                ← Tech tab: roles, scenarios, terms, writing coach
│  ├─ core/
│  │   ├─ session-machine.js  ← Voice session state machine
│  │   └─ turn-orchestrator.js
│  └─ domain/
│      ├─ contracts.js     ← Runtime validators / normalizers
│      └─ types.ts         ← TypeScript reference types
├─ lib/                    ← API logic shared by both backends
│   ├─ handlers.js         ← /api/chat, /api/stt, /api/config + origin check
│   ├─ rate-limit.js       ← Upstash/Vercel KV or in-memory fixed window
│   └─ config.js           ← Env-driven limits and allow-lists
├─ api/                    ← Vercel entry points (thin wrappers over lib/)
└─ server.js               ← Dev/self-host Express entry point (same lib/)
```

The LLM always returns a strict v1.0 JSON contract (see `src/prompts.js`). The frontend normalizes and validates it through `src/domain/contracts.js`, so partial or drifted responses still render something useful.

## Testing

```bash
npm test
```

Runs the Node-native test suite (no extra dependency). Covers the LLM contract normalizers/validators, the voice session state machine, the SSE stream parser, the streak calculation, the Lessons normalizers and the API proxy (origin check, rate limit, model allow-list, local-provider guard, image and audio limits).

GitHub Actions (`.github/workflows/ci.yml`) runs the tests and the production build on every pull request and on pushes to `main`.

## Progress tab

The **Progress** tab shows a **daily goal** (5–30 minutes of voice sessions, your choice), your streak, minutes this week, words saved / mastered / due, your average **"Say it"** pronunciation score for the week, and a bar chart of the minutes practiced on each of the last 7 days (hover or focus a bar for the exact value; the dashed line is your goal). The 21-day grid sits below.

## 21-day challenge

A day counts when you finish a voice session with at least 3 turns or 5 minutes, or review at least 5 words. The grid shows your current run of consecutive days; missing a day resets it, and after 21 days in a row the challenge is completed and a new run starts. Days are local calendar dates, so practicing twice in one day counts once.

## Android app

eterIng es una app nativa de Android (Capacitor, `com.etercore.etering`): la web va **empaquetada dentro del APK**, así que abre sin cargar ningún sitio, el repaso, el progreso y las lecciones guardadas con «Guardar sin conexión» funcionan sin internet, y la app pide el permiso de micrófono de Android. Lo que usa el modelo (sesiones, lecciones nuevas, Slang Hang, Word Cam, corrector) llama al servidor de Vercel y necesita conexión. No es una PWA: no hay manifiesto, service worker ni instalación desde el navegador.

Armar el APK (JDK 17 o 21 y el SDK de Android):

```bash
npm ci
npm run build:android      # build con VITE_API_BASE=https://etering.vercel.app + cap sync
cd android && ./gradlew assembleRelease bundleRelease
```

El APK queda en `android/app/build/outputs/apk/release/app-release-unsigned.apk` y el AAB en `.../bundle/release/`. Se firman con `zipalign` + `apksigner` y la llave `etering-release.keystore`, que **nunca va al repo**: sin ella no se puede actualizar la app instalada. Para cambiar la URL del servidor, editá `build:android` en `package.json`. El servidor acepta el origen de la app (`https://localhost`) sin configurar `ALLOWED_ORIGINS`. Después de cambiar la web hay que volver a armar el APK.

## Backup

Everything lives in the browser, so the **History** tab has **Export backup** (a JSON file with sessions, vocabulary and review state, streak and settings) and **Import backup** (merges into this browser; records with the same id are replaced). The API key is never exported.

## Privacy

- **Everything sensitive lives on your machine.** Sessions, vocabulary, challenge progress and the API key are stored in your browser via IndexedDB.
- **The API key is encrypted at rest** with AES-GCM using a per-device key stored in `localStorage`. Clearing site data invalidates saved secrets.
- **The API only answers its own origin** (plus `ALLOWED_ORIGINS`). Logs never include API keys or transcripts.
- **No third-party analytics.** The only outbound calls are:
  - To your configured LLM provider (Groq or your local server).
  - To Google Fonts (for the `Inter Tight` typeface).
- The backend is a thin proxy that forwards your request + API key to the provider.

## License

ISC — see `package.json`.

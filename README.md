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

- Node.js **18+** (20+ recommended)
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

## Practice modes

| Mode | What it's for |
| --- | --- |
| **Free Talk** | Open conversation. The AI reacts and gives you a phrase to echo, a second one to repeat from memory and a mini challenge. |
| **Interview** | The AI plays a real interviewer for the role/industry you set as topic. The echo + pause-repeat blocks are **sample answers you could give**, not more questions. |
| **Echo Drills** | Intensive repetition. Every turn floods you with three topic-specific phrases to shadow. |
| **Shadowing** | The AI plays the main phrase twice (reference + slower replay) so you can speak *along with* it, copying rhythm and melody in real time. |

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
| `ALLOWED_ORIGINS` | Comma-separated origin allow-list for CORS. In production, **set this** to your deployed origin(s); otherwise the API falls back to a permissive echo of the request origin. |
| `RATE_WINDOW_MS` / `RATE_MAX` | Rate-limit window and max requests per window for anonymous callers of the shared key (defaults: 60 000 ms / 30). Requests that bring their own `X-Api-Key` bypass this limit. |
| `PORT` | Port for the Express server when self-hosting (defaults to `3001`). |

### Sharing one key with many users

If you set `GROQ_API_KEY` on the backend:

1. The client calls `GET /api/config` at boot and learns there is a server key.
2. The Settings dialog shows a hint saying the shared key is available — users can leave the field empty.
3. The onboarding modal does **not** pop up on first use.
4. Requests without `X-Api-Key` are **rate-limited per IP** (`RATE_MAX` / `RATE_WINDOW_MS`) to protect your cuota.
5. Users who want unlimited usage can always paste their own Groq key in Settings; those requests bypass the rate limit.

**Security checklist for a public deployment:**
- ✅ Set `ALLOWED_ORIGINS` to your deployed origin(s) only.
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
│  ├─ core/
│  │   ├─ session-machine.js  ← Voice session state machine
│  │   └─ turn-orchestrator.js
│  └─ domain/
│      ├─ contracts.js     ← Runtime validators / normalizers
│      └─ types.ts         ← TypeScript reference types
├─ api/                    ← Vercel serverless handlers (mirror server.js)
└─ server.js               ← Dev/self-host Express proxy
```

The LLM always returns a strict v1.0 JSON contract (see `src/prompts.js`). The frontend normalizes and validates it through `src/domain/contracts.js`, so partial or drifted responses still render something useful.

## Testing

```bash
npm test
```

Runs the Node-native test suite (no extra dependency). Covers the LLM contract normalizers/validators and the voice session state machine.

## Privacy

- **Everything sensitive lives on your machine.** Sessions, vocabulary, challenge progress and the API key are stored in your browser via IndexedDB.
- **The API key is encrypted at rest** with AES-GCM using a per-device key stored in `localStorage`. Clearing site data invalidates saved secrets.
- **CORS is configurable.** In production set `ALLOWED_ORIGINS` so the API only answers your deployed origins.
- **No third-party analytics.** The only outbound calls are:
  - To your configured LLM provider (Groq or your local server).
  - To Google Fonts (for the `Inter Tight` typeface).
- The backend is a thin proxy that forwards your request + API key to the provider.

## License

ISC — see `package.json`.

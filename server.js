// server.js — Backend proxy para Groq API
import 'dotenv/config';
import express from 'express';
import cors from 'cors';

const app = express();
const PORT = 3001;
const GROQ_KEY_DEFAULT = process.env.GROQ_API_KEY || '';

app.use(cors());
app.use(express.json({ limit: '25mb' }));

// Helper: get API key from header or fallback to .env
function getKey(req) {
  return req.headers['x-api-key'] || GROQ_KEY_DEFAULT;
}

// ── Chat completions proxy ──────────────────────────
app.post('/api/chat', async (req, res) => {
  const provider = req.headers['x-provider'] || 'groq';
  const localUrl = req.headers['x-local-url'] || 'http://localhost:1234';

  let targetUrl, headers;

  if (provider === 'local') {
    // Local LLM (LM Studio, Ollama, etc.) — OpenAI-compatible
    targetUrl = `${localUrl.replace(/\/$/, '')}/v1/chat/completions`;
    headers = { 'Content-Type': 'application/json' };
    console.log(`[Chat] → Local: ${targetUrl}, model: ${req.body.model}`);
  } else {
    // Groq cloud
    const key = getKey(req);
    if (!key) return res.status(401).json({ error: 'No API key configured. Add it in Settings.' });
    targetUrl = 'https://api.groq.com/openai/v1/chat/completions';
    headers = {
      'Authorization': `Bearer ${key}`,
      'Content-Type': 'application/json',
    };
  }

  try {
    const response = await fetch(targetUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(req.body),
    });

    if (!response.ok) {
      const err = await response.text();
      return res.status(response.status).json({ error: err });
    }

    // Stream la respuesta
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(decoder.decode(value, { stream: true }));
    }
    res.end();
  } catch (err) {
    console.error('Chat error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// ── STT proxy (Whisper) ─────────────────────────────
app.post('/api/stt', async (req, res) => {
  const key = getKey(req);
  if (!key) return res.status(401).json({ error: 'No API key configured. Add it in Settings.' });
  try {
    const { audio, mimeType } = req.body; // base64

    if (!audio || audio.length < 100) {
      console.warn('[STT] Audio data too short or empty, length:', audio?.length || 0);
      return res.status(400).json({ error: 'Recording too short — hold the button longer.' });
    }

    // Convertir base64 a buffer
    const audioBuffer = Buffer.from(audio, 'base64');
    console.log(`[STT] Audio buffer: ${audioBuffer.length} bytes, mime: ${mimeType}`);

    const ext = mimeType?.includes('webm') ? 'webm'
              : mimeType?.includes('mp4') ? 'mp4'
              : mimeType?.includes('ogg') ? 'ogg'
              : 'wav';

    // Crear File para Groq Whisper
    const file = new File([audioBuffer], `audio.${ext}`, { type: mimeType || 'audio/webm' });
    const formData = new FormData();
    formData.append('file', file);
    formData.append('model', 'whisper-large-v3');
    formData.append('language', 'en');
    formData.append('response_format', 'json');

    console.log(`[STT] Sending to Groq... key: ${key.slice(0, 8)}...`);

    const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${key}`,
      },
      body: formData,
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error(`[STT] Groq error ${response.status}:`, errText);
      // Parse Groq error for a cleaner message
      let msg = 'Transcription failed';
      try {
        const parsed = JSON.parse(errText);
        msg = parsed?.error?.message || msg;
      } catch {}
      return res.status(response.status).json({ error: msg });
    }

    const data = await response.json();
    console.log('[STT] Success:', data.text?.slice(0, 60));
    res.json(data);
  } catch (err) {
    console.error('[STT] Server error:', err.message || err);
    res.status(500).json({ error: `STT server error: ${err.message}` });
  }
});

app.listen(PORT, () => {
  console.log(`🟢 eterIng server running on http://localhost:${PORT}`);
});

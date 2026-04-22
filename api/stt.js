// ── Vercel Serverless Function — STT (Whisper) proxy ─
// Mirrors server.js /api/stt endpoint for Vercel deployment

const ALLOWED = (process.env.ALLOWED_ORIGINS || '')
  .split(',').map(s => s.trim()).filter(Boolean);

function allowOrigin(req, res) {
  const origin = req.headers.origin || '';
  if (ALLOWED.length === 0) {
    res.setHeader('Access-Control-Allow-Origin', origin || '*');
    res.setHeader('Vary', 'Origin');
    return true;
  }
  if (ALLOWED.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    return true;
  }
  return false;
}

export default async function handler(req, res) {
  if (!allowOrigin(req, res)) {
    return res.status(403).json({ error: 'Origin not allowed' });
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Api-Key');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const key = req.headers['x-api-key'] || process.env.GROQ_API_KEY || '';
  if (!key) return res.status(401).json({ error: 'No API key configured. Add it in Settings.' });

  try {
    const { audio, mimeType } = req.body;

    if (!audio || audio.length < 100) {
      return res.status(400).json({ error: 'Recording too short — hold the button longer.' });
    }

    // Convert base64 to buffer
    const audioBuffer = Buffer.from(audio, 'base64');

    const ext = mimeType?.includes('webm') ? 'webm'
              : mimeType?.includes('mp4') ? 'mp4'
              : mimeType?.includes('ogg') ? 'ogg'
              : 'wav';

    // Create File for Groq Whisper
    const file = new File([audioBuffer], `audio.${ext}`, { type: mimeType || 'audio/webm' });
    const formData = new FormData();
    formData.append('file', file);
    formData.append('model', 'whisper-large-v3');
    formData.append('language', 'en');
    formData.append('response_format', 'json');

    const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${key}`,
      },
      body: formData,
    });

    if (!response.ok) {
      const errText = await response.text();
      let msg = 'Transcription failed';
      try {
        const parsed = JSON.parse(errText);
        msg = parsed?.error?.message || msg;
      } catch {}
      return res.status(response.status).json({ error: msg });
    }

    const data = await response.json();
    res.json(data);
  } catch (err) {
    console.error('[STT] error:', err);
    res.status(500).json({ error: `STT error: ${err.message}` });
  }
}

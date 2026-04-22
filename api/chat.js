// ── Vercel Serverless Function — Chat proxy ──────────
// Mirrors server.js /api/chat endpoint for Vercel deployment

// Comma-separated list of allowed origins, e.g. "https://app.example.com"
// If unset, defaults to allowing the request's origin (permissive for demos).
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
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Api-Key, X-Provider, X-Local-Url');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const provider = req.headers['x-provider'] || 'groq';
  const localUrl = req.headers['x-local-url'] || 'http://localhost:1234';
  const key = req.headers['x-api-key'] || process.env.GROQ_API_KEY || '';

  let targetUrl, headers;

  if (provider === 'local') {
    // Local LLM — won't work on Vercel, but keep for consistency
    targetUrl = `${localUrl.replace(/\/$/, '')}/v1/chat/completions`;
    headers = { 'Content-Type': 'application/json' };
  } else {
    // Groq cloud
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

    // Stream the response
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
    res.status(500).json({ error: 'Server error: ' + err.message });
  }
}

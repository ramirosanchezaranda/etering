// ── Vercel Serverless Function — Public config / capability flags ────────
// Exposes only booleans, never the key itself.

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

export default function handler(req, res) {
  if (!allowOrigin(req, res)) {
    return res.status(403).json({ error: 'Origin not allowed' });
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  res.json({
    hasServerKey: !!process.env.GROQ_API_KEY,
    // Vercel serverless platform enforces its own platform rate limits.
    // This is exposed only as a hint to the client.
    rateLimit: { windowMs: 60_000, max: Number(process.env.RATE_MAX) || 30 },
  });
}

// ── Groq requests that survive the free plan's limits ─────────────────────
// Limits are per model and per organization, so when one model is out of quota
// another one usually still answers. Short waits are absorbed here.

const MAX_WAIT_S = 8; // longer than this, telling the student is better than a frozen screen

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function errorMessage(text) {
  try {
    return JSON.parse(text)?.error?.message || text;
  } catch {
    return text;
  }
}

/** Seconds to wait before a limited model answers again. */
function waitSeconds(res, message) {
  const header = Number(res.headers.get('retry-after'));
  if (Number.isFinite(header) && header > 0) return Math.ceil(header);
  const m = /try again in (?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)s)?/i.exec(message) || [];
  const seconds = Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
  return Math.ceil(seconds) || 60;
}

/** Another model may work: this one is out of quota, down or no longer served. */
const worthAnother = (status) => status === 404 || status === 429 || status >= 498;

/**
 * Try each model in order and return the first good response.
 * When every model is limited: { limited: { retryAfter } }. Any other failure
 * comes back as { status, message } from the first model that failed that way.
 */
export async function askModels(models, send, { label, wait = sleep } = {}) {
  for (let round = 0; ; round++) {
    let soonest = null;
    let failure = null;

    for (const model of models) {
      const res = await send(model);
      if (res.ok) return { res, model };

      const message = errorMessage(await res.text());
      console.error(`[${label}] Groq ${res.status} (${model}): ${String(message).slice(0, 300)}`);
      if (res.status === 429) {
        const seconds = waitSeconds(res, message);
        if (!soonest || seconds < soonest.seconds) soonest = { seconds, model };
      } else {
        failure ||= { status: res.status, message };
        if (!worthAnother(res.status)) return failure;
      }
    }

    if (!soonest) return failure;
    if (round > 0 || soonest.seconds > MAX_WAIT_S) return { limited: { retryAfter: soonest.seconds } };
    await wait(soonest.seconds * 1000);
    models = [soonest.model];
  }
}

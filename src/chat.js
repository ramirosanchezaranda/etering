// ── Chat / LLM module ────────────────────────────────

import { buildSystemPrompt, buildSummaryPrompt } from './prompts.js';
import {
  extractFirstJsonObject,
  normalizeTurnOutput,
  validateTurnOutput,
  normalizeSummaryOutput,
  validateSummaryOutput,
} from './domain/contracts.js';

let conversationHistory = [];
let systemPrompt = '';
let apiKey = '';
let modelId = 'llama-3.3-70b-versatile';
let provider = 'groq';
let localUrl = 'http://localhost:1234';

// Per-request timeout so the UI doesn't hang forever on a stalled upstream.
const REQUEST_TIMEOUT_MS = 45_000;
const SUMMARY_TIMEOUT_MS = 60_000;

// The server caps message count and size, so long sessions send only the
// most recent turns (the system prompt is always kept).
const MAX_CONTEXT_MESSAGES = 40;
const MAX_SUMMARY_MESSAGES = 80;

function messagesForRequest() {
  const [system, ...rest] = conversationHistory;
  return [system, ...rest.slice(-MAX_CONTEXT_MESSAGES)];
}

/** Set API key, model, provider and local URL for requests */
export function setChatConfig({ key, model, prov, lUrl }) {
  if (key !== undefined) apiKey = key;
  if (model) modelId = model;
  if (prov) provider = prov;
  if (lUrl) localUrl = lUrl;
}

/** Get headers including API key and provider info */
function getHeaders() {
  const h = { 'Content-Type': 'application/json' };
  h['X-Provider'] = provider;
  if (provider === 'local') {
    h['X-Local-Url'] = localUrl;
  } else {
    if (apiKey) h['X-Api-Key'] = apiKey;
  }
  return h;
}

/** Initialize a new conversation */
export function initChat(level, topic, mode = 'conversation') {
  systemPrompt = buildSystemPrompt(level, topic, mode);
  conversationHistory = [
    { role: 'system', content: systemPrompt },
  ];
}

/**
 * Extract a human-readable summary of an assistant turn for the LLM history.
 * We never feed raw JSON back into the model — it copies structure and drifts.
 */
function replyForHistory(rawContent) {
  try {
    const parsed = extractFirstJsonObject(rawContent);
    if (parsed && typeof parsed.reply === 'string' && parsed.reply.trim()) {
      return parsed.reply.trim();
    }
  } catch {
    // fall through
  }
  return rawContent;
}

/** Fetch helper with a hard timeout via AbortController */
async function fetchWithTimeout(url, init, timeoutMs) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

/** Send a user message and get the AI response (streamed) */
export async function sendMessage(userText, onChunk) {
  conversationHistory.push({ role: 'user', content: userText });

  let res;
  try {
    res = await fetchWithTimeout('/api/chat', {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        model: modelId,
        messages: messagesForRequest(),
        temperature: 0.7,
        max_tokens: 2048,
        stream: true,
      }),
    }, REQUEST_TIMEOUT_MS);
  } catch (err) {
    // Pop the user message so retry doesn't duplicate it
    conversationHistory.pop();
    if (err?.name === 'AbortError') {
      throw new Error('The model took too long to respond. Try again or switch model.');
    }
    throw new Error(err?.message || 'Network error reaching the chat backend.');
  }

  if (!res.ok) {
    conversationHistory.pop();
    const errText = await res.text();
    // Try to extract a readable error message from Groq's response
    let msg = `Error ${res.status}`;
    try {
      const errJson = JSON.parse(errText);
      const inner = typeof errJson.error === 'string' ? JSON.parse(errJson.error) : errJson.error;
      msg = inner?.error?.message || inner?.message || errJson.error || msg;
    } catch {
      msg = errText.slice(0, 200) || msg;
    }
    throw new Error(msg);
  }

  // Parse SSE stream
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let fullContent = '';
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data: ')) continue;
      const data = trimmed.slice(6);
      if (data === '[DONE]') continue;

      try {
        const parsed = JSON.parse(data);
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) {
          fullContent += delta;
          if (onChunk) onChunk(delta, fullContent);
        }
      } catch {
        // Skip malformed chunks
      }
    }
  }

  // Keep only the natural-language reply in the conversation history.
  // This prevents the model from seeing its own JSON and copying structure.
  conversationHistory.push({ role: 'assistant', content: replyForHistory(fullContent) });
  return fullContent;
}

/** Parse the structured JSON response from the LLM */
export function parseResponse(rawText) {
  const parsed = extractFirstJsonObject(rawText);
  const normalized = normalizeTurnOutput(parsed || { reply: rawText });
  const validation = validateTurnOutput(normalized);

  if (!validation.ok) {
    normalized.validation_errors = validation.errors;
  }

  return normalized;
}

/** Get conversation history (for summary) */
export function getHistory() {
  return conversationHistory.filter(m => m.role !== 'system');
}

/** Generate session summary */
export async function generateSummary() {
  const history = getHistory().slice(-MAX_SUMMARY_MESSAGES);
  if (history.length < 2) return null;

  const summaryMessages = [
    {
      role: 'system',
      content: 'You are an English teaching assistant that analyzes conversations and produces structured JSON summaries.',
    },
    {
      role: 'user',
      content: buildSummaryPrompt(history),
    },
  ];

  let res;
  try {
    res = await fetchWithTimeout('/api/chat', {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        model: modelId,
        messages: summaryMessages,
        temperature: 0.3,
        max_tokens: 1800,
        stream: false,
      }),
    }, SUMMARY_TIMEOUT_MS);
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Summary generation timed out.');
    }
    throw err;
  }

  if (!res.ok) throw new Error('Failed to generate summary');

  // Non-streamed response comes as SSE too from our proxy, let's handle both
  const text = await res.text();

  // Try to parse as regular JSON first
  let rawSummary = null;
  try {
    const json = JSON.parse(text);
    if (json.choices) {
      const content = json.choices[0].message.content;
      rawSummary = extractFirstJsonObject(content);
    } else {
      rawSummary = json;
    }
  } catch {
    // It might be SSE stream
  }

  // Parse SSE chunks
  let fullContent = '';
  const lines = text.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data: ')) continue;
    const data = trimmed.slice(6);
    if (data === '[DONE]') continue;
    try {
      const parsed = JSON.parse(data);
      const delta = parsed.choices?.[0]?.delta?.content || parsed.choices?.[0]?.message?.content || '';
      fullContent += delta;
    } catch {}
  }

  if (!rawSummary) {
    rawSummary = extractFirstJsonObject(fullContent);
  }

  const normalized = normalizeSummaryOutput(rawSummary || {});
  const validation = validateSummaryOutput(normalized);
  if (!validation.ok) {
    normalized.validation_errors = validation.errors;
  }

  return normalized;
}

/** Reset conversation */
export function resetChat() {
  conversationHistory = [];
  systemPrompt = '';
}

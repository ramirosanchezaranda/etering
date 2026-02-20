// ── Chat / LLM module ────────────────────────────────

import { buildSystemPrompt, buildSummaryPrompt } from './prompts.js';

let conversationHistory = [];
let systemPrompt = '';
let apiKey = '';
let modelId = 'llama-3.3-70b-versatile';
let provider = 'groq';
let localUrl = 'http://localhost:1234';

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

/** Send a user message and get the AI response (streamed) */
export async function sendMessage(userText, onChunk) {
  conversationHistory.push({ role: 'user', content: userText });

  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({
      model: modelId,
      messages: conversationHistory,
      temperature: 0.7,
      max_tokens: 1024,
      stream: true,
    }),
  });

  if (!res.ok) {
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

  conversationHistory.push({ role: 'assistant', content: fullContent });
  return fullContent;
}

/** Parse the structured JSON response from the LLM */
export function parseResponse(rawText) {
  const fallback = {
    reply: rawText,
    echo_phrase: null,
    pause_repeat: '',
    nudge: '',
    challenge: '',
    new_words: [],
  };
  try {
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return fallback;
    return JSON.parse(jsonMatch[0]);
  } catch {
    return fallback;
  }
}

/** Get conversation history (for summary) */
export function getHistory() {
  return conversationHistory.filter(m => m.role !== 'system');
}

/** Generate session summary */
export async function generateSummary() {
  const history = getHistory();
  if (history.length < 2) return null;

  const summaryMessages = [
    { role: 'system', content: 'You are an English teaching assistant that analyzes conversations.' },
    { role: 'user', content: buildSummaryPrompt(history) },
  ];

  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({
      model: modelId,
      messages: summaryMessages,
      temperature: 0.3,
      max_tokens: 1500,
      stream: false,
    }),
  });

  if (!res.ok) throw new Error('Failed to generate summary');

  // Non-streamed response comes as SSE too from our proxy, let's handle both
  const text = await res.text();

  // Try to parse as regular JSON first
  try {
    const json = JSON.parse(text);
    if (json.choices) {
      const content = json.choices[0].message.content;
      const match = content.match(/\{[\s\S]*\}/);
      return match ? JSON.parse(match[0]) : null;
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

  const match = fullContent.match(/\{[\s\S]*\}/);
  return match ? JSON.parse(match[0]) : null;
}

/** Reset conversation */
export function resetChat() {
  conversationHistory = [];
  systemPrompt = '';
}

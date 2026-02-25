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

const TURN_CONTRACT_OVERRIDE = `
STRICT CONTRACT OVERRIDE (IGNORE ANY PREVIOUS KEY NAMES):
Return ONLY valid JSON with EXACTLY these keys:
{
  "version": "1.0",
  "type": "turn_output",
  "reply": "string",
  "echo_phrase": {
    "text": "string",
    "chunks": ["string"],
    "deliveryTip": "string"
  },
  "pause_repeat": {
    "text": "string",
    "chunks": ["string"],
    "deliveryTip": "string"
  },
  "mini_challenge": {
    "prompt": "string",
    "expectedFormat": "1_sentence|2_sentences|30_seconds|free",
    "successCriteria": ["string"]
  },
  "soft_correction": {
    "original": "string",
    "recast": "string",
    "reason": "clarity|meaning_ambiguity|high_friction"
  } or null,
  "micro_goal": {
    "goalId": "string",
    "label": "string",
    "progressDelta": 0 or 1,
    "encouragement": "string"
  },
  "new_words": [
    {
      "term": "string",
      "meaning_es": "string",
      "example": "string",
      "object_anchor": "string"
    }
  ]
}

Hard rules:
- echo_phrase, pause_repeat, mini_challenge are ALWAYS required.
- soft_correction MUST be null unless correction improves communication.
- No markdown. No extra keys. JSON only.`;

const SUMMARY_CONTRACT_OVERRIDE = `
Return ONLY valid JSON with EXACTLY these keys:
{
  "version": "1.0",
  "type": "session_summary",
  "communication_wins": ["string"],
  "phrases_to_replay": ["string"],
  "patterns_to_absorb": [
    {
      "pattern": "string",
      "example": "string",
      "tip": "string"
    }
  ],
  "vocabulary": [
    {
      "term": "string",
      "meaning_es": "string",
      "context": "string",
      "object_anchor": "string"
    }
  ],
  "micro_goal_review": [
    {
      "goalId": "string",
      "completion": 0.0,
      "feedback": "string"
    }
  ],
  "next_session_plan": ["string"]
}

No markdown. No extra keys. JSON only.`;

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
  systemPrompt = `${buildSystemPrompt(level, topic, mode)}\n\n${TURN_CONTRACT_OVERRIDE}`;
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
  const history = getHistory();
  if (history.length < 2) return null;

  const summaryMessages = [
    {
      role: 'system',
      content: `You are an English teaching assistant that analyzes conversations. ${SUMMARY_CONTRACT_OVERRIDE}`,
    },
    {
      role: 'user',
      content: `${buildSummaryPrompt(history)}\n\n${SUMMARY_CONTRACT_OVERRIDE}`,
    },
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

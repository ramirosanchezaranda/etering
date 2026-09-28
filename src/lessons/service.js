// ── Lessons service — calls the LLM and returns normalized data ────────────

import { requestJson, getChatConfig } from '../chat.js';
import { buildTinyLessonMessages, buildSlangHangMessages, buildWordCamMessages } from './prompts.js';
import {
  normalizeTinyLesson,
  isTinyLessonUsable,
  normalizeSlangHang,
  isSlangHangUsable,
  normalizeWordCam,
} from '../domain/lessons-contracts.js';

export async function generateTinyLesson({ situation, level }) {
  const raw = await requestJson({
    messages: buildTinyLessonMessages({ situation, level }),
    temperature: 0.5,
    maxTokens: 1800,
  });
  const lesson = normalizeTinyLesson(raw);
  if (!isTinyLessonUsable(lesson)) throw new Error('The lesson came back empty. Try describing the situation differently.');
  return lesson;
}

/**
 * Generate a slang conversation. Models sometimes return a single line with
 * one idiom instead of a dialogue, so retry once before giving up.
 */
export async function generateSlangHang({ setting, level }) {
  let best = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await requestJson({
      messages: buildSlangHangMessages({ setting, level }),
      temperature: 0.9,
      maxTokens: 2048,
    });
    const convo = normalizeSlangHang(raw);
    if (isSlangHangUsable(convo)) return convo;
    if (!best || convo.messages.length > best.messages.length) best = convo;
  }
  if (best?.messages.length) return best;
  throw new Error("Couldn't generate a conversation this time. Try again.");
}

/**
 * Describe the objects in a photo. With the shared/cloud provider we switch
 * to the server's vision model; with a local provider we use the user's model.
 */
export async function analyzePhoto({ imageDataUrl, level, visionModel }) {
  const { provider, model } = getChatConfig();
  const raw = await requestJson({
    messages: buildWordCamMessages({ imageDataUrl, level }),
    model: provider === 'local' ? model : visionModel,
    temperature: 0.3,
    maxTokens: 1800,
  });
  return normalizeWordCam(raw);
}

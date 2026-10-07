// ── Lessons service — calls the LLM and returns normalized data ────────────

import { requestJson, getChatConfig } from '../chat.js';
import { getLanguage } from '../languages.js';
import { buildTinyLessonMessages, buildSlangHangMessages, buildWordCamMessages, buildDictationMessages, buildStoryMessages } from './prompts.js';
import {
  normalizeTinyLesson,
  isTinyLessonUsable,
  normalizeSlangHang,
  isSlangHangUsable,
  normalizeWordCam,
  normalizeDictation,
  normalizeStory,
} from '../domain/lessons-contracts.js';

function languageParams(lang) {
  const L = getLanguage(lang);
  return { target: L.name, reading: L.reading };
}

export async function generateTinyLesson({ situation, level, lang }) {
  const raw = await requestJson({
    messages: buildTinyLessonMessages({ situation, level, ...languageParams(lang) }),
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
export async function generateSlangHang({ setting, level, lang }) {
  let best = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await requestJson({
      messages: buildSlangHangMessages({ setting, level, ...languageParams(lang) }),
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
export async function analyzePhoto({ imageDataUrl, level, visionModel, lang }) {
  const { provider, model } = getChatConfig();
  const raw = await requestJson({
    messages: buildWordCamMessages({ imageDataUrl, level, ...languageParams(lang) }),
    model: provider === 'local' ? model : visionModel,
    temperature: 0.3,
    maxTokens: 1800,
  });
  return normalizeWordCam(raw);
}

export async function generateDictation({ topic, level, lang }) {
  const raw = await requestJson({
    messages: buildDictationMessages({ topic, level, ...languageParams(lang) }),
    temperature: 0.7,
    maxTokens: 1200,
  });
  const dictation = normalizeDictation(raw);
  if (dictation.sentences.length < 3) throw new Error("Couldn't prepare the dictation this time. Try again.");
  return dictation;
}

export async function generateStory({ topic, level, lang }) {
  const raw = await requestJson({
    messages: buildStoryMessages({ topic, level, ...languageParams(lang) }),
    temperature: 0.8,
    maxTokens: 2048,
  });
  const story = normalizeStory(raw);
  if (story.sentences.length < 4) throw new Error("Couldn't write the story this time. Try again.");
  return story;
}

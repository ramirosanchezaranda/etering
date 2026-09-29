// ── Tech tab service — writing coach ───────────────────────────────────────

import { requestJson } from '../chat.js';
import { getLanguage } from '../languages.js';
import { buildWritingMessages } from './prompts.js';
import { getRole, getWritingType } from './catalog.js';
import { normalizeWritingFeedback } from '../domain/work-contracts.js';

export const MAX_DRAFT_CHARS = 4000;

export async function improveWriting({ typeId, text, roleId, stack, level, lang }) {
  const draft = text.trim().slice(0, MAX_DRAFT_CHARS);
  const raw = await requestJson({
    messages: buildWritingMessages({
      type: getWritingType(typeId),
      text: draft,
      role: getRole(roleId),
      stack,
      level,
      target: getLanguage(lang).name,
    }),
    temperature: 0.4,
    maxTokens: 1800,
  });
  const feedback = normalizeWritingFeedback(raw);
  if (!feedback.improved) throw new Error('The coach returned an empty answer. Try again.');
  return feedback;
}

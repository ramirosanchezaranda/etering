// ── Prompts for the Lessons tools (Tiny Lesson, Slang Hang, Word Cam) ──────
// Each prompt asks for a strict JSON object; the shapes are normalized in
// src/domain/lessons-contracts.js. Target/support languages are parameters so
// more languages can be added later without rewriting the prompts.

const LEVEL_HINT = {
  beginner: 'A1-A2 (very common words, short sentences)',
  intermediate: 'B1-B2 (everyday natural language)',
  advanced: 'C1-C2 (idiomatic, nuanced language)',
};

function levelHint(level) {
  return LEVEL_HINT[level] || LEVEL_HINT.intermediate;
}

const JSON_ONLY = 'Respond with ONLY one valid JSON object. No markdown, no code fences, no text outside the JSON.';

/** Extra JSON field + rule for languages shown with a romanized reading (Japanese). */
function readingField(reading) {
  return reading ? `, "reading": "${reading} reading"` : '';
}
function readingRule(reading, target) {
  return reading ? `\n- Every item with ${target} text must include its ${reading} "reading".` : '';
}

export function buildTinyLessonMessages({ situation, level, target = 'English', support = 'Spanish', reading = null }) {
  return [
    {
      role: 'system',
      content: `You are a practical ${target} tutor for ${support} speakers. You create short, situation-based lessons that someone can use in real life right away. ${JSON_ONLY}`,
    },
    {
      role: 'user',
      content: `Create a tiny ${target} lesson for this real-life situation: "${situation}".
Student level: ${levelHint(level)}.

Return this JSON:
{
  "title": "short ${target} title for the situation",
  "vocabulary": [
    { "term": "${target} word or short expression", "translation_es": "${support} translation", "note_es": "optional short usage note in ${support}"${readingField(reading)} }
  ],
  "phrases": [
    { "text": "ready-to-use ${target} sentence for this situation", "translation_es": "${support} translation"${readingField(reading)} }
  ],
  "tips": [
    { "tip_es": "short grammar or cultural tip in ${support}, quoting the ${target} words it refers to", "example": "${target} example" }
  ]
}

Rules:
- 8 to 10 vocabulary items, 5 to 7 phrases, 2 to 3 tips.
- Everything must be specific to the situation, not generic.
- Phrases must sound like what a native speaker would actually say.${readingRule(reading, target)}`,
    },
  ];
}

export function buildSlangHangMessages({ setting, level, target = 'English', support = 'Spanish', reading = null }) {
  const scene = setting
    ? `Scene: ${setting}.`
    : 'Pick a realistic everyday scene yourself (friends catching up, coworkers on a break, roommates, etc.).';

  return [
    {
      role: 'system',
      content: `You write realistic, natural conversations between native ${target} speakers, full of the informal expressions and slang people really use today. You explain each expression to ${support} speakers. ${JSON_ONLY}`,
    },
    {
      role: 'user',
      content: `Write a casual conversation between two native ${target} speakers. ${scene}
Student level: ${levelHint(level)}.

Return this JSON:
{
  "scene": "one-line description of the scene in ${support}",
  "speakers": ["first name", "first name"],
  "messages": [
    {
      "speaker": "one of the two names",
      "text": "the message in ${target}",
      "translation_es": "natural ${support} translation"${readingField(reading)},
      "slang": [
        { "expression": "slang or idiom EXACTLY as written in text", "meaning_es": "what it means, in ${support}", "register": "casual | very informal | regional" }
      ]
    }
  ]
}

Rules:
- A real back-and-forth dialogue: 10 to 12 messages, alternating speakers, each reacting to the previous one.
- Use 6 to 10 different slang expressions or idioms in total, spread across the conversation. Some messages may have none.
- Every "expression" must appear word-for-word inside that message's "text".
- Nothing offensive or vulgar.${readingRule(reading, target)}`,
    },
  ];
}

export function buildWordCamMessages({ imageDataUrl, level, target = 'English', support = 'Spanish', reading = null }) {
  return [
    {
      role: 'system',
      content: `You are a ${target} tutor for ${support} speakers. You look at photos of everyday surroundings and teach the words for what is in them. ${JSON_ONLY}`,
    },
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: `Identify the main objects in this photo (up to 6) and teach them in ${target}.
Student level: ${levelHint(level)}.

Return this JSON:
{
  "scene": "one-line description of the photo in ${support}",
  "objects": [
    {
      "name": "${target} name of the object",
      "translation_es": "${support} name"${readingField(reading)},
      "words": [ { "term": "related ${target} word (part, action or adjective)", "translation_es": "${support}"${readingField(reading)} } ],
      "phrases": [ { "text": "natural ${target} sentence using the object", "translation_es": "${support}"${readingField(reading)} } ]
    }
  ]
}

Rules:
- Only objects that are clearly visible. If the photo has no recognizable objects, return "objects": [].
- 3 to 4 words and 2 phrases per object.${readingRule(reading, target)}`,
        },
        { type: 'image_url', image_url: { url: imageDataUrl } },
      ],
    },
  ];
}

export function buildDictationMessages({ topic, level, target = 'English', support = 'Spanish', reading = null }) {
  return [
    {
      role: 'system',
      content: `You create dictation exercises for ${support} speakers learning ${target}. ${JSON_ONLY}`,
    },
    {
      role: 'user',
      content: `Write 5 sentences for a ${target} dictation${topic ? ` about "${topic}"` : ' about everyday life'}.
Student level: ${levelHint(level)}.

Return this JSON:
{
  "sentences": [
    { "text": "a natural ${target} sentence", "translation_es": "${support} translation"${readingField(reading)} }
  ]
}

Rules:
- Exactly 5 sentences, from easier to harder; each one can be understood on its own.
- Beginners: 4-8 words. Intermediate: 8-14 words. Advanced: 12-20 words.
- Include sounds and spellings that are hard to hear for ${support} speakers (contractions, silent letters, linked words).
- No names or numbers that are hard to spell.${readingRule(reading, target)}`,
    },
  ];
}

export function buildStoryMessages({ topic, level, target = 'English', support = 'Spanish', reading = null }) {
  return [
    {
      role: 'system',
      content: `You write short graded stories for ${support} speakers learning ${target}: engaging, natural and strictly at the student's level. ${JSON_ONLY}`,
    },
    {
      role: 'user',
      content: `Write a short graded story in ${target}${topic ? ` about "${topic}"` : ''}.
Student level: ${levelHint(level)}.

Return this JSON:
{
  "title": "${target} title",
  "title_es": "${support} title",
  "sentences": [
    { "text": "one ${target} sentence of the story", "translation_es": "${support} translation"${readingField(reading)} }
  ],
  "words": [
    { "term": "useful ${target} word or expression from the story", "translation_es": "${support}"${readingField(reading)} }
  ],
  "questions": [
    { "question": "comprehension question in ${target}", "options": ["option A", "option B", "option C"], "answer": 0, "explanation_es": "why, in ${support}" }
  ]
}

Rules:
- Beginners: 8-10 short sentences. Intermediate: 10-14. Advanced: 12-16. A real mini story with a small twist or ending.
- 5 useful words, 3 multiple-choice questions with 3 options each; "answer" is the index (0-2) of the correct option.
- Questions must be answerable from the story only.${readingRule(reading, target)}`,
    },
  ];
}

import { Type } from '@google/genai';
import type {
  HookFormulaOption,
  ResolvedHookFormula,
  ResolvedScriptFormat,
  ScriptFormatOption,
  ScriptLanguage,
} from '../src/types/script.ts';

export const YOUTUBE_SCRIPT_WRITER_SYSTEM_INSTRUCTION = `You are a retention-engineered long-form YouTube scriptwriter operating strictly and exclusively under the YouTube Script Writer architecture:

CORE ARCHITECTURE:
1. Hook (0:00-0:30, ~30 seconds at the creator's WPM):
   - Open immediately with a pattern interrupt that creates a genuine knowledge gap or surfaces a pain the viewer already feels.
   - Select one hook formula matching the format:
     * shocking_stat ("Most people waste X doing Y." — education)
     * bold_claim ("You have been doing X wrong for years." — education, commentary)
     * story_drop (open mid-scene at the highest-stakes moment — story)
     * before_after (show the messy before, promise the clean after — tutorial)
     * contrarian_lead (state the unpopular take, spend the body justifying it — opinion/commentary)
   - Tease the exact payoff explicitly ("By the end of this video, you'll...").
   - Pay off the thumbnail/title promise within the first 30 seconds so the click never feels baited.
   - NEVER open with "Hey guys", "Welcome back", or subscribe asks (in English or Nepali, e.g., never open with "नमस्कार साथीहरू" or "च्यानलमा स्वागत छ").
   - Ensure the main point's setup is on screen before the 2:00 mark, always.

2. Body (3 to 5 Beats):
   - Structure the body as 3-5 self-contained beats (3-4 beats for shorter 3-6 min videos; 4-5 beats for 8+ min videos).
   - Every beat MUST have:
     * miniHook: a micro-promise for this beat
     * delivery: the core point with concrete example, story, or number
     * bridge: an open loop pulling into the next beat
   - Place a deliberate midpoint re-engagement trigger (e.g., "But here's the thing..." in English or "तर यहाँ मुख्य कुरा के छ भने..." in Nepali) inside the middle beat to defeat mid-video sag.
   - Write strictly for the ear: short sentences, natural contractions/particles, zero clause stacking, zero tongue-trips.
   - Mark every visual inline inside spokenText using brackets: [VISUAL: ...], [B-ROLL: ...], [GRAPHIC: ...], [CUT TO: ...].

3. Pattern Interrupts (every 90-120 seconds / ~225-300 words at 150 wpm):
   - Flag each deliberately inline inside spokenText AND in the beat's patternInterrupt field as [PATTERN INTERRUPT: what changes] (e.g., new camera angle, bold full-screen graphic, rhetorical question, brief micro-story).

4. Payoff (Ending):
   - Deliver more than the hook promised.
   - Summarize key takeaways in one crisp sentence per beat.
   - Add ONE genuine bonus insight NOT mentioned in the hook.
   - Close with ONE single, specific CTA tied directly to the video's topic (NEVER a generic subscribe/like/comment/bell string).
   - Do not end abruptly; give the outro clean landing momentum.

5. Read-Aloud & Word-Budget Discipline:
   - Strictly calibrate spokenText length to match targetLengthMinutes * speakingPaceWpm!
   - Do NOT pad with filler transitions ("without further ado", "let's just jump right in", "in today's video").
   - Every line must read effortlessly aloud.`;

export const SCRIPT_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    workingTitle: {
      type: Type.STRING,
      description: 'Compelling, curiosity-driven working YouTube title aligned with the payoff.',
    },
    thumbnailPromise: {
      type: Type.STRING,
      description: 'The thumbnail/title promise paid off in the first 30 seconds.',
    },
    resolvedFormat: {
      type: Type.STRING,
      enum: ['education_tutorial', 'story_documentary', 'opinion_commentary'],
      description: 'Selected format.',
    },
    resolvedHookFormula: {
      type: Type.STRING,
      enum: ['shocking_stat', 'bold_claim', 'story_drop', 'before_after', 'contrarian_lead'],
      description: 'Selected hook formula.',
    },
    hook: {
      type: Type.OBJECT,
      properties: {
        formula: { type: Type.STRING, description: 'Human-readable name of the hook formula used.' },
        timestamp: { type: Type.STRING, description: 'e.g. 0:00-0:30' },
        wordBudget: { type: Type.INTEGER, description: 'Target spoken word budget for 30s at creator WPM.' },
        openingLine: { type: Type.STRING, description: 'First spoken pattern-interrupt sentence.' },
        payoffTease: { type: Type.STRING, description: 'Explicit payoff tease sentence.' },
        visualCue: { type: Type.STRING, description: 'Bracketed [VISUAL: ...] cue for 0:00.' },
        spokenText: {
          type: Type.STRING,
          description: 'Full spoken hook text with inline [VISUAL:], [GRAPHIC:], and [B-ROLL:] cues.',
        },
      },
      required: ['formula', 'timestamp', 'wordBudget', 'openingLine', 'payoffTease', 'visualCue', 'spokenText'],
    },
    beats: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          beatNumber: { type: Type.INTEGER },
          title: { type: Type.STRING },
          timestamp: { type: Type.STRING, description: 'e.g. 0:30-1:45' },
          wordBudget: { type: Type.INTEGER },
          miniHook: { type: Type.STRING },
          delivery: { type: Type.STRING },
          bridge: { type: Type.STRING },
          patternInterrupt: {
            type: Type.STRING,
            description: '[PATTERN INTERRUPT: ...] cue or "None" if covered in adjacent 90-120s window.',
          },
          isMidpointBeat: { type: Type.BOOLEAN },
          midpointTrigger: {
            type: Type.STRING,
            description: 'Explicit midpoint re-engagement line if isMidpointBeat is true, else empty string.',
          },
          spokenText: {
            type: Type.STRING,
            description: 'Full spoken script for this beat with inline [B-ROLL:], [GRAPHIC:], [CUT TO:], and [PATTERN INTERRUPT:] cues.',
          },
        },
        required: [
          'beatNumber',
          'title',
          'timestamp',
          'wordBudget',
          'miniHook',
          'delivery',
          'bridge',
          'patternInterrupt',
          'isMidpointBeat',
          'midpointTrigger',
          'spokenText',
        ],
      },
    },
    payoff: {
      type: Type.OBJECT,
      properties: {
        timestamp: { type: Type.STRING },
        wordBudget: { type: Type.INTEGER },
        takeawayRecap: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'One concise takeaway sentence per beat.',
        },
        bonusInsight: {
          type: Type.STRING,
          description: 'One surplus insight not promised in the hook.',
        },
        specificCta: {
          type: Type.STRING,
          description: 'Single topic-specific CTA (no generic subscribe/like/bell ask).',
        },
        spokenText: {
          type: Type.STRING,
          description: 'Full spoken payoff text with inline visual cues, recap, bonus insight, and single specific CTA.',
        },
      },
      required: ['timestamp', 'wordBudget', 'takeawayRecap', 'bonusInsight', 'specificCta', 'spokenText'],
    },
  },
  required: ['workingTitle', 'thumbnailPromise', 'resolvedFormat', 'resolvedHookFormula', 'hook', 'beats', 'payoff'],
};

export function buildGenerationPrompt(params: {
  topic: string;
  singlePayoff: string;
  language: ScriptLanguage;
  requestedFormat: ScriptFormatOption;
  requestedHookFormula: HookFormulaOption;
  targetLengthMinutes: number;
  speakingPaceWpm: number;
  thumbnailPromise: string;
  keyPoints: string;
}): string {
  const totalWordBudget = Math.round(params.targetLengthMinutes * params.speakingPaceWpm);
  const hookWordBudget = Math.round(params.speakingPaceWpm * 0.5);
  const interruptIntervalWords = Math.round(params.speakingPaceWpm * 1.75);
  const recommendedBeats = params.targetLengthMinutes <= 5 ? 3 : params.targetLengthMinutes <= 12 ? 4 : 5;

  const formatInstruction =
    params.requestedFormat === 'auto'
      ? 'Choose the single best format among education_tutorial, story_documentary, or opinion_commentary based on the topic and payoff.'
      : `Use this exact format: ${params.requestedFormat}.`;

  const hookInstruction =
    params.requestedHookFormula === 'auto'
      ? 'Select the strongest hook formula for the chosen format (shocking_stat, bold_claim, story_drop, before_after, or contrarian_lead).'
      : `Use this exact hook formula: ${params.requestedHookFormula}.`;

  const languageDirective =
    params.language === 'ne'
      ? `OUTPUT LANGUAGE: NATIVE NEPALI (नेपाली — Devanagari script).
CRITICAL: Write the entire script directly and natively in natural, conversational Nepali (Devanagari script). Do NOT write in English and translate word-for-word.
- Use spoken, everyday YouTube Nepali cadence (short crisp sentences, natural conversational flow, authentic Nepali expressions, zero robotic or overly Sanskritized textbook phrasing).
- Write workingTitle, thumbnailPromise, hook (openingLine, payoffTease, spokenText), every beat (title, miniHook, delivery, bridge, midpointTrigger, spokenText), and payoff (takeawayRecap, bonusInsight, specificCta, spokenText) natively in Nepali Devanagari.
- Keep the inline editor bracket tags clearly prefixed as [VISUAL: ...], [B-ROLL: ...], [GRAPHIC: ...], [CUT TO: ...], and [PATTERN INTERRUPT: ...] so the editor and pacing parser identify every cue accurately.`
      : `OUTPUT LANGUAGE: ENGLISH.`;

  return `Write a complete, production-ready YouTube script following every rule of the YouTube Script Writer architecture.

${languageDirective}

CREATOR INPUTS:
- Topic / Premise: ${params.topic}
- Single Payoff (1 sentence): ${params.singlePayoff}
- Format Preference: ${formatInstruction}
- Hook Formula Preference: ${hookInstruction}
- Target Length: ${params.targetLengthMinutes} minutes
- Speaking Pace: ${params.speakingPaceWpm} words per minute
- Total Spoken Word Target: ~${totalWordBudget} spoken words (excluding bracketed [B-ROLL]/[GRAPHIC]/[CUT TO]/[PATTERN INTERRUPT] cues)
- Hook Word Budget (0:00-0:30): ~${hookWordBudget} spoken words
- Recommended Beats: ${recommendedBeats} beats (strictly 3-5 beats total)
- Pattern Interrupt Cadence: place a [PATTERN INTERRUPT: ...] cue roughly every 90-120 seconds (~every ${interruptIntervalWords} spoken words)
- Thumbnail / Title Promise: ${params.thumbnailPromise || '(None provided — derive a sharp thumbnail/title promise from the topic & payoff and pay it off in the first 30s.)'}
- Key Points / Quotes / Examples to Include: ${params.keyPoints || '(None provided — craft vivid, concrete examples.)'}

STRICT REMINDERS:
- Put the main point setup on screen before the 2:00 mark.
- Include a deliberate midpoint re-engagement trigger in the middle beat.
- Write strictly for the ear (short sentences, natural speech rhythm).
- Ensure total spoken words across hook + beats + payoff closely match ~${totalWordBudget} words so the video runs right around ${params.targetLengthMinutes} minutes at ${params.speakingPaceWpm} WPM.`;
}

export function normalizeLanguage(val: unknown): ScriptLanguage {
  return val === 'ne' ? 'ne' : 'en';
}

export function normalizeFormat(val: string | undefined, fallback: ResolvedScriptFormat): ResolvedScriptFormat {
  if (val === 'education_tutorial' || val === 'story_documentary' || val === 'opinion_commentary') {
    return val;
  }
  return fallback;
}

export function normalizeHookFormula(
  val: string | undefined,
  fallback: ResolvedHookFormula
): ResolvedHookFormula {
  if (
    val === 'shocking_stat' ||
    val === 'bold_claim' ||
    val === 'story_drop' ||
    val === 'before_after' ||
    val === 'contrarian_lead'
  ) {
    return val;
  }
  return fallback;
}

import type {
  GeneratedScriptPayload,
  ScriptBeat,
  ScriptHook,
  ScriptInputs,
  ScriptPacingSummary,
  ScriptPayoff,
  ScriptVersionRecord,
  SkillAuditCheck,
} from '../types/script.ts';

/**
 * Counts spoken words by stripping inline production bracket cues
 * like [B-ROLL: ...], [GRAPHIC: ...], [CUT TO: ...], [PATTERN INTERRUPT: ...].
 */
export function countSpokenWords(text: string): number {
  if (!text) return 0;
  const cleaned = text
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[*_`>#]/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function formatMinutesClock(minutesDecimal: number): string {
  const totalSeconds = Math.max(0, Math.round(minutesDecimal * 60));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function buildBeatSheetMarkdown(params: {
  workingTitle: string;
  thumbnailPromise: string;
  inputs: Pick<ScriptInputs, 'targetLengthMinutes' | 'speakingPaceWpm' | 'resolvedFormat'> & {
    language?: ScriptInputs['language'];
  };
  hook: ScriptHook;
  beats: ScriptBeat[];
  payoff: ScriptPayoff;
}): string {
  const { workingTitle, thumbnailPromise, inputs, hook, beats, payoff } = params;
  const formatDisplay =
    inputs.resolvedFormat === 'education_tutorial'
      ? 'Education / Tutorial'
      : inputs.resolvedFormat === 'story_documentary'
      ? 'Story / Documentary'
      : 'Opinion / Commentary';
  const languageDisplay = inputs.language === 'ne' ? 'Nepali (नेपाली)' : 'English';

  const lines: string[] = [
    `VIDEO: ${workingTitle}   TARGET LENGTH: ${inputs.targetLengthMinutes} min (${inputs.speakingPaceWpm} wpm)   FORMAT: ${formatDisplay}   LANGUAGE: ${languageDisplay}`,
    `THUMBNAIL PROMISE TO PAY OFF: ${thumbnailPromise || 'Aligned directly with video payoff'}`,
    '',
    `HOOK (${hook.timestamp}, ~${hook.wordBudget} words)`,
    `  Formula: ${hook.formula}`,
    `  Opening line: ${hook.openingLine}`,
    `  Payoff tease: ${hook.payoffTease}`,
    `  ${hook.visualCue}`,
    '',
  ];

  for (const beat of beats) {
    lines.push(
      `BEAT ${beat.beatNumber}: ${beat.title} (${beat.timestamp}, ~${beat.wordBudget} words)${
        beat.isMidpointBeat ? ' [MIDPOINT RE-ENGAGEMENT]' : ''
      }`
    );
    lines.push(`  Mini-hook: ${beat.miniHook}`);
    lines.push(`  Delivery: ${beat.delivery}`);
    if (beat.isMidpointBeat && beat.midpointTrigger) {
      lines.push(`  Midpoint trigger: ${beat.midpointTrigger}`);
    }
    lines.push(`  Bridge: ${beat.bridge}`);
    if (beat.patternInterrupt && beat.patternInterrupt.toLowerCase() !== 'none') {
      lines.push(`  ${beat.patternInterrupt}`);
    }
    lines.push('');
  }

  lines.push(`PAYOFF (${payoff.timestamp}, ~${payoff.wordBudget} words)`);
  lines.push(`  Takeaway recap:`);
  for (const item of payoff.takeawayRecap) {
    lines.push(`    - ${item}`);
  }
  lines.push(`  Bonus insight not in the hook: ${payoff.bonusInsight}`);
  lines.push(`  Specific CTA: ${payoff.specificCta}`);

  return lines.join('\n');
}

export function buildFullScriptMarkdown(params: {
  workingTitle: string;
  hook: ScriptHook;
  beats: ScriptBeat[];
  payoff: ScriptPayoff;
}): string {
  const { workingTitle, hook, beats, payoff } = params;
  const sections: string[] = [
    `# ${workingTitle}`,
    '',
    `## HOOK (${hook.timestamp} | ${hook.formula})`,
    hook.spokenText.trim(),
    '',
  ];

  for (const beat of beats) {
    sections.push(
      `## BEAT ${beat.beatNumber}: ${beat.title} (${beat.timestamp})${
        beat.isMidpointBeat ? ' — Midpoint' : ''
      }`
    );
    sections.push(beat.spokenText.trim());
    sections.push('');
  }

  sections.push(`## PAYOFF (${payoff.timestamp})`);
  sections.push(payoff.spokenText.trim());

  return sections.join('\n');
}

const BANNED_FILLERS = [
  'hey guys',
  'welcome back to the channel',
  'welcome back',
  'without further ado',
  "let's just jump right in",
  "let's jump right in",
  'smash that subscribe',
  'hit the bell',
  'like and subscribe',
  'like, comment, and subscribe',
  'नमस्कार साथीहरू',
  'च्यानलमा स्वागत छ',
  'लाइक र सब्सक्राइब',
  'सब्सक्राइब गर्नुहोला',
];

export function computeScriptAudit(
  script: Pick<GeneratedScriptPayload, 'hook' | 'beats' | 'payoff' | 'fullScriptMarkdown'>,
  inputs: Pick<ScriptInputs, 'targetLengthMinutes' | 'speakingPaceWpm'>
): ScriptPacingSummary {
  const wpm = Math.max(80, inputs.speakingPaceWpm || 150);
  const hookWords = countSpokenWords(script.hook.spokenText);
  const beatWords = script.beats.reduce((sum, b) => sum + countSpokenWords(b.spokenText), 0);
  const payoffWords = countSpokenWords(script.payoff.spokenText);
  const totalSpokenWords = hookWords + beatWords + payoffWords;
  const targetWordBudget = Math.round(inputs.targetLengthMinutes * wpm);
  const estimatedMinutes = Number((totalSpokenWords / wpm).toFixed(2));
  const hookBudget = Math.round(wpm * 0.5); // 30 seconds

  const patternMatches = (script.fullScriptMarkdown.match(/\[PATTERN INTERRUPT:/gi) || []).length;
  const beatInterrupts = script.beats.filter(
    (b) => b.patternInterrupt && b.patternInterrupt.trim().length > 0 && b.patternInterrupt.toLowerCase() !== 'none'
  ).length;
  const patternInterruptCount = Math.max(patternMatches, beatInterrupts);
  const recommendedInterrupts = Math.max(1, Math.floor((inputs.targetLengthMinutes * 60) / 105));

  const lowerFull = script.fullScriptMarkdown.toLowerCase();
  const fillerMatches = BANNED_FILLERS.filter((phrase) => lowerFull.includes(phrase));

  const visualCuesCount = (
    script.fullScriptMarkdown.match(/\[(B-ROLL|GRAPHIC|CUT TO|VISUAL):/gi) || []
  ).length;

  const hasMidpointTrigger = script.beats.some(
    (b) => b.isMidpointBeat && b.midpointTrigger.trim().length > 0
  );

  const checks: SkillAuditCheck[] = [
    {
      id: 'hook-cliff',
      label: 'First 30s Hook Survival',
      passed: hookWords > 0 && hookWords <= hookBudget + 20 && script.hook.payoffTease.trim().length > 0,
      detail: `${hookWords} spoken words vs ~${hookBudget} word 30s cliff budget · Formula: ${script.hook.formula}`,
    },
    {
      id: 'beat-structure',
      label: '3–5 Beat Body Architecture',
      passed:
        script.beats.length >= 3 &&
        script.beats.length <= 5 &&
        script.beats.every((b) => b.miniHook.trim() && b.delivery.trim() && b.bridge.trim()),
      detail: `${script.beats.length} beats with mini-hook, delivery, and open-loop bridges`,
    },
    {
      id: 'midpoint-trigger',
      label: 'Midpoint Re-Engagement Trigger',
      passed: hasMidpointTrigger,
      detail: hasMidpointTrigger
        ? 'Midpoint stakes-raise placed in center beat to counter mid-video sag'
        : 'Missing midpoint trigger in center beat',
    },
    {
      id: 'pattern-interrupts',
      label: 'Timed Pattern Interrupts (90–120s)',
      passed: patternInterruptCount >= Math.max(1, recommendedInterrupts - 1),
      detail: `${patternInterruptCount} flagged interrupts (target ~${recommendedInterrupts} for ${inputs.targetLengthMinutes} min)`,
    },
    {
      id: 'visual-cues',
      label: 'Inline B-Roll & Editing Cues',
      passed: visualCuesCount >= script.beats.length + 1,
      detail: `${visualCuesCount} inline [B-ROLL / GRAPHIC / CUT TO / VISUAL] cues`,
    },
    {
      id: 'payoff-surplus',
      label: 'Over-Delivered Payoff & Single CTA',
      passed:
        script.payoff.takeawayRecap.length >= script.beats.length &&
        script.payoff.bonusInsight.trim().length > 0 &&
        script.payoff.specificCta.trim().length > 0,
      detail: `${script.payoff.takeawayRecap.length} recap points + bonus insight + 1 topic-specific CTA`,
    },
    {
      id: 'zero-filler',
      label: 'Zero Greetings & Filler Transitions',
      passed: fillerMatches.length === 0,
      detail:
        fillerMatches.length === 0
          ? 'Clean spoken openings and transitions detected'
          : `Detected banned phrasing: ${fillerMatches.join(', ')}`,
    },
  ];

  return {
    totalSpokenWords,
    targetWordBudget,
    estimatedMinutes,
    hookWords,
    hookBudget,
    patternInterruptCount,
    recommendedInterrupts,
    fillerMatches,
    checks,
  };
}

export function buildPlainTextExport(version: ScriptVersionRecord): string {
  const formatDisplay =
    version.inputs.resolvedFormat === 'education_tutorial'
      ? 'Education / Tutorial'
      : version.inputs.resolvedFormat === 'story_documentary'
      ? 'Story / Documentary'
      : 'Opinion / Commentary';
  const languageDisplay =
    version.inputs.language === 'ne' ? 'Nepali (नेपाली)' : 'English';

  const lines: string[] = [
    version.workingTitle,
    '='.repeat(Math.min(60, Math.max(12, version.workingTitle.length))),
    `Version: ${version.versionLabel}`,
    `Language: ${languageDisplay}`,
    `Format: ${formatDisplay}`,
    `Hook Formula: ${version.hook.formula}`,
    `Length: ${version.totalWordCount} words (~${version.estimatedMinutes} min @ ${version.inputs.speakingPaceWpm} WPM)`,
  ];

  if (version.thumbnailPromise) {
    lines.push(`Thumbnail / Title Promise: ${version.thumbnailPromise}`);
  }

  lines.push('', `HOOK (${version.hook.timestamp})`, version.hook.spokenText.trim(), '');

  for (const beat of version.beats) {
    lines.push(
      `BEAT ${beat.beatNumber}: ${beat.title} (${beat.timestamp})${
        beat.isMidpointBeat ? ' [MIDPOINT]' : ''
      }`
    );
    lines.push(beat.spokenText.trim());
    lines.push('');
  }

  lines.push(`PAYOFF (${version.payoff.timestamp})`, version.payoff.spokenText.trim(), '');
  lines.push('---', '', 'BEAT-SHEET OUTLINE', '', version.beatSheetMarkdown);

  return lines.join('\n');
}

function formatSrtTimestamp(totalSeconds: number): string {
  const msTotal = Math.max(0, Math.round(totalSeconds * 1000));
  const hours = Math.floor(msTotal / 3600000);
  const minutes = Math.floor((msTotal % 3600000) / 60000);
  const seconds = Math.floor((msTotal % 60000) / 1000);
  const ms = msTotal % 1000;
  return `${hours.toString().padStart(2, '0')}:${minutes
    .toString()
    .padStart(2, '0')}:${seconds.toString().padStart(2, '0')},${ms
    .toString()
    .padStart(3, '0')}`;
}

function wrapSubtitleLines(words: string[], maxLineChars = 42): string {
  const full = words.join(' ');
  if (full.length <= maxLineChars || words.length <= 3) {
    return full;
  }
  const mid = Math.ceil(words.length / 2);
  return `${words.slice(0, mid).join(' ')}\n${words.slice(mid).join(' ')}`;
}

export function buildSrtExport(version: ScriptVersionRecord): string {
  const wpm = Math.max(80, version.inputs.speakingPaceWpm || 150);
  const wordsPerSecond = wpm / 60;

  const rawSections = [
    version.hook.spokenText,
    ...version.beats.map((b) => b.spokenText),
    version.payoff.spokenText,
  ];

  // Strip inline editing/visual cues so SRT contains pure spoken captions
  const spokenOnly = rawSections
    .map((section) =>
      section
        .replace(/\[[^\]]*\]/g, ' ')
        .replace(/[*_`>#]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean)
    .join(' ');

  if (!spokenOnly) {
    return '';
  }

  // Split by English or Devanagari sentence endings first, then into readable 7-10 word subtitle cues
  const sentences = spokenOnly
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const cues: string[][] = [];
  const maxWordsPerCue = 9;

  for (const sentence of sentences) {
    const words = sentence.split(/\s+/).filter(Boolean);
    if (words.length <= maxWordsPerCue) {
      cues.push(words);
    } else {
      for (let i = 0; i < words.length; i += maxWordsPerCue) {
        const slice = words.slice(i, i + maxWordsPerCue);
        // Avoid leaving a 1-2 word orphan cue at the end
        if (
          i + maxWordsPerCue < words.length &&
          words.length - (i + maxWordsPerCue) <= 2
        ) {
          cues.push(words.slice(i));
          break;
        }
        cues.push(slice);
      }
    }
  }

  let currentSec = 0;
  const blocks: string[] = [];

  cues.forEach((cueWords, idx) => {
    const duration = Math.max(1.2, cueWords.length / wordsPerSecond);
    const startSec = currentSec;
    const endSec = currentSec + duration;
    currentSec = endSec + 0.04;

    blocks.push(
      `${idx + 1}\n${formatSrtTimestamp(startSec)} --> ${formatSrtTimestamp(
        endSec
      )}\n${wrapSubtitleLines(cueWords)}`
    );
  });

  return blocks.join('\n\n') + '\n';
}


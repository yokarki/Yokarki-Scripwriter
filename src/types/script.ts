export type ScriptFormatOption =
  | 'auto'
  | 'education_tutorial'
  | 'story_documentary'
  | 'opinion_commentary';

export type ResolvedScriptFormat =
  | 'education_tutorial'
  | 'story_documentary'
  | 'opinion_commentary';

export type HookFormulaOption =
  | 'auto'
  | 'shocking_stat'
  | 'bold_claim'
  | 'story_drop'
  | 'before_after'
  | 'contrarian_lead';

export type ResolvedHookFormula =
  | 'shocking_stat'
  | 'bold_claim'
  | 'story_drop'
  | 'before_after'
  | 'contrarian_lead';

export type ScriptLanguage = 'en' | 'ne';

export interface ScriptInputs {
  topic: string;
  singlePayoff: string;
  language: ScriptLanguage;
  requestedFormat: ScriptFormatOption;
  resolvedFormat: ResolvedScriptFormat;
  requestedHookFormula: HookFormulaOption;
  resolvedHookFormula: ResolvedHookFormula;
  targetLengthMinutes: number;
  speakingPaceWpm: number;
  thumbnailPromise: string;
  keyPoints: string;
}

export interface ScriptHook {
  formula: string;
  timestamp: string;
  wordBudget: number;
  openingLine: string;
  payoffTease: string;
  visualCue: string;
  spokenText: string;
}

export interface ScriptBeat {
  beatNumber: number;
  title: string;
  timestamp: string;
  wordBudget: number;
  miniHook: string;
  delivery: string;
  bridge: string;
  patternInterrupt: string;
  isMidpointBeat: boolean;
  midpointTrigger: string;
  spokenText: string;
}

export interface ScriptPayoff {
  timestamp: string;
  wordBudget: number;
  takeawayRecap: string[];
  bonusInsight: string;
  specificCta: string;
  spokenText: string;
}

export interface GeneratedScriptPayload {
  workingTitle: string;
  thumbnailPromise: string;
  resolvedFormat: ResolvedScriptFormat;
  resolvedHookFormula: ResolvedHookFormula;
  hook: ScriptHook;
  beats: ScriptBeat[];
  payoff: ScriptPayoff;
  fullScriptMarkdown: string;
  beatSheetMarkdown: string;
  totalWordCount: number;
  estimatedMinutes: number;
}

export interface ScriptVersionRecord {
  id: string;
  ownerId: string;
  scriptId: string;
  versionNumber: number;
  versionLabel: string;
  workingTitle: string;
  thumbnailPromise: string;
  inputs: ScriptInputs;
  hook: ScriptHook;
  beats: ScriptBeat[];
  payoff: ScriptPayoff;
  fullScriptMarkdown: string;
  beatSheetMarkdown: string;
  totalWordCount: number;
  estimatedMinutes: number;
  createdAtIso: string;
  storageSource: 'cloud' | 'local';
}

export interface ScriptProjectRecord {
  id: string;
  ownerId: string;
  title: string;
  topic: string;
  singlePayoff: string;
  resolvedFormat: ResolvedScriptFormat;
  targetLengthMinutes: number;
  latestVersionNumber: number;
  createdAtIso: string;
  updatedAtIso: string;
  storageSource: 'cloud' | 'local';
}

export interface SkillAuditCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface ScriptPacingSummary {
  totalSpokenWords: number;
  targetWordBudget: number;
  estimatedMinutes: number;
  hookWords: number;
  hookBudget: number;
  patternInterruptCount: number;
  recommendedInterrupts: number;
  fillerMatches: string[];
  checks: SkillAuditCheck[];
}

export const LANGUAGE_LABELS: Record<ScriptLanguage, string> = {
  en: 'English',
  ne: 'Nepali (नेपाली)',
};

export const FORMAT_LABELS: Record<ScriptFormatOption, string> = {
  auto: 'Auto-select (Scriptwriter chooses)',
  education_tutorial: 'Education / Tutorial',
  story_documentary: 'Story / Documentary',
  opinion_commentary: 'Opinion / Commentary',
};

export const HOOK_FORMULA_LABELS: Record<HookFormulaOption, string> = {
  auto: 'Auto-select from format',
  shocking_stat: 'Shocking Stat',
  bold_claim: 'Bold Claim',
  story_drop: 'Story Drop',
  before_after: 'Before / After',
  contrarian_lead: 'Contrarian Lead',
};

import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  Edit3,
  Loader2,
  Save,
  Wand2,
  XCircle,
} from 'lucide-react';
import {
  FORMAT_LABELS,
  HOOK_FORMULA_LABELS,
  LANGUAGE_LABELS,
  ScriptBeat,
  ScriptVersionRecord,
} from '../types/script';
import {
  buildBeatSheetMarkdown,
  buildFullScriptMarkdown,
  buildPlainTextExport,
  buildSrtExport,
  computeScriptAudit,
  countSpokenWords,
} from '../utils/scriptMetrics';
import { TeleprompterView } from './TeleprompterView';

interface ScriptViewerProps {
  version: ScriptVersionRecord;
  onSaveEditedVersion: (params: {
    workingTitle: string;
    hookSpokenText: string;
    beats: ScriptBeat[];
    payoffSpokenText: string;
    fullScriptMarkdown: string;
    beatSheetMarkdown: string;
    totalWordCount: number;
    estimatedMinutes: number;
  }) => Promise<void>;
  onTightenDraft: (instruction: string) => Promise<void>;
  isTightening: boolean;
  isSavingEdit: boolean;
}

type ViewerTab = 'script' | 'beatsheet' | 'audit' | 'teleprompter';

function renderSpokenWithInlineCues(text: string): React.ReactNode {
  const parts = text.split(/(\[[^\]]+\])/g);
  return parts.map((part, idx) => {
    if (part.startsWith('[') && part.endsWith(']')) {
      const isInterrupt = part.toUpperCase().includes('PATTERN INTERRUPT');
      return (
        <span
          key={idx}
          className={`inline-block font-mono text-xs px-1.5 py-0.5 rounded mx-0.5 align-baseline ${
            isInterrupt
              ? 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-900'
              : 'bg-zinc-100 text-zinc-700 border border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700'
          }`}
        >
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const ScriptViewer: React.FC<ScriptViewerProps> = ({
  version,
  onSaveEditedVersion,
  onTightenDraft,
  isTightening,
  isSavingEdit,
}) => {
  const [activeTab, setActiveTab] = useState<ViewerTab>('script');
  const [copiedType, setCopiedType] = useState<'script' | 'beatsheet' | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [tightenOpen, setTightenOpen] = useState(false);
  const [tightenInstruction, setTightenInstruction] = useState('');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = React.useRef<HTMLDivElement | null>(null);

  // Editable draft buffers
  const [draftTitle, setDraftTitle] = useState(version.workingTitle);
  const [draftHookText, setDraftHookText] = useState(version.hook.spokenText);
  const [draftBeats, setDraftBeats] = useState<ScriptBeat[]>(version.beats);
  const [draftPayoffText, setDraftPayoffText] = useState(version.payoff.spokenText);

  React.useEffect(() => {
    setDraftTitle(version.workingTitle);
    setDraftHookText(version.hook.spokenText);
    setDraftBeats(version.beats);
    setDraftPayoffText(version.payoff.spokenText);
    setIsEditing(false);
    setExportMenuOpen(false);
  }, [version.id]);

  React.useEffect(() => {
    if (!exportMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [exportMenuOpen]);

  const audit = useMemo(
    () =>
      computeScriptAudit(
        {
          hook: version.hook,
          beats: version.beats,
          payoff: version.payoff,
          fullScriptMarkdown: version.fullScriptMarkdown,
        },
        version.inputs
      ),
    [version]
  );

  const handleCopy = async (kind: 'script' | 'beatsheet') => {
    const text =
      kind === 'script' ? version.fullScriptMarkdown : version.beatSheetMarkdown;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(kind);
      setTimeout(() => setCopiedType(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadFile = (format: 'md' | 'txt' | 'srt') => {
    let content = '';
    let mimeType = 'text/plain;charset=utf-8';
    if (format === 'md') {
      content = `${version.fullScriptMarkdown}\n\n---\n\n## FILLED BEAT SHEET\n\n\`\`\`text\n${version.beatSheetMarkdown}\n\`\`\``;
      mimeType = 'text/markdown;charset=utf-8';
    } else if (format === 'txt') {
      content = buildPlainTextExport(version);
    } else {
      content = buildSrtExport(version);
      mimeType = 'application/x-subrip;charset=utf-8';
    }

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = version.workingTitle
      .toLowerCase()
      .replace(/[^a-z0-9\u0900-\u097F]+/g, '-')
      .replace(/^-|-$/g, '');
    a.href = url;
    a.download = `${safeName || 'youtube-script'}-v${version.versionNumber}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
    setExportMenuOpen(false);
  };

  const handleSaveManualEdit = async () => {
    const nextHook = { ...version.hook, spokenText: draftHookText };
    const nextPayoff = { ...version.payoff, spokenText: draftPayoffText };
    const nextFullMd = buildFullScriptMarkdown({
      workingTitle: draftTitle,
      hook: nextHook,
      beats: draftBeats,
      payoff: nextPayoff,
    });
    const nextBeatSheetMd = buildBeatSheetMarkdown({
      workingTitle: draftTitle,
      thumbnailPromise: version.thumbnailPromise,
      inputs: version.inputs,
      hook: nextHook,
      beats: draftBeats,
      payoff: nextPayoff,
    });
    const totalWordCount =
      countSpokenWords(draftHookText) +
      draftBeats.reduce((sum, b) => sum + countSpokenWords(b.spokenText), 0) +
      countSpokenWords(draftPayoffText);
    const estimatedMinutes = Number(
      (totalWordCount / Math.max(80, version.inputs.speakingPaceWpm)).toFixed(2)
    );

    await onSaveEditedVersion({
      workingTitle: draftTitle,
      hookSpokenText: draftHookText,
      beats: draftBeats,
      payoffSpokenText: draftPayoffText,
      fullScriptMarkdown: nextFullMd,
      beatSheetMarkdown: nextBeatSheetMd,
      totalWordCount: Math.max(1, totalWordCount),
      estimatedMinutes: Math.max(0.1, estimatedMinutes),
    });
    setIsEditing(false);
  };

  const handleRunTighten = async (e: React.FormEvent) => {
    e.preventDefault();
    await onTightenDraft(tightenInstruction);
    setTightenInstruction('');
    setTightenOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Document Header */}
      <div className="border-b border-zinc-200 dark:border-zinc-800 pb-5 space-y-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
          <span className="font-mono font-medium text-zinc-800 dark:text-zinc-200">
            {version.versionLabel}
          </span>
          <span aria-hidden="true">·</span>
          <span>{LANGUAGE_LABELS[version.inputs.language || 'en']}</span>
          <span aria-hidden="true">·</span>
          <span>{FORMAT_LABELS[version.inputs.resolvedFormat]}</span>
          <span aria-hidden="true">·</span>
          <span>
            Hook:{' '}
            {HOOK_FORMULA_LABELS[version.inputs.resolvedHookFormula] || version.hook.formula}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {version.totalWordCount} words ({version.estimatedMinutes} min @{' '}
            {version.inputs.speakingPaceWpm} wpm)
          </span>
        </div>

        {isEditing ? (
          <input
            type="text"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            className="w-full text-2xl sm:text-3xl font-semibold tracking-tight bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-1.5 text-zinc-950 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-rose-600/30"
          />
        ) : (
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50 [text-wrap:balance]">
            {version.workingTitle}
          </h1>
        )}

        {version.thumbnailPromise && (
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Thumbnail / Title Promise: {version.thumbnailPromise}
          </p>
        )}
      </div>

      {/* Workspace Mode Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 overflow-x-auto max-w-full">
          {(
            [
              { id: 'script', label: 'Production Script' },
              { id: 'beatsheet', label: 'Beat Sheet' },
              { id: 'audit', label: 'Pacing Audit' },
              { id: 'teleprompter', label: 'Teleprompter' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab === 'script' && !isEditing && (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Draft</span>
            </button>
          )}

          {activeTab === 'script' && isEditing && (
            <>
              <button
                type="button"
                onClick={() => {
                  setIsEditing(false);
                  setDraftTitle(version.workingTitle);
                  setDraftHookText(version.hook.spokenText);
                  setDraftBeats(version.beats);
                  setDraftPayoffText(version.payoff.spokenText);
                }}
                className="rounded-lg border border-zinc-200 dark:border-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveManualEdit}
                disabled={isSavingEdit}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 px-3 py-1.5 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0"
              >
                {isSavingEdit ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Save as v{version.versionNumber + 1}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setTightenOpen((prev) => !prev)}
            disabled={isTightening}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 transition-colors whitespace-nowrap shrink-0"
          >
            {isTightening ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Wand2 className="w-3.5 h-3.5" />
            )}
            <span>Tighten Draft</span>
          </button>

          <button
            type="button"
            onClick={() => handleCopy(activeTab === 'beatsheet' ? 'beatsheet' : 'script')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 transition-colors whitespace-nowrap shrink-0"
          >
            {copiedType ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copiedType ? 'Copied' : 'Copy'}</span>
          </button>

          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              onClick={() => setExportMenuOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
            </button>
            {exportMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-48 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-lg py-1 z-20">
                <button
                  type="button"
                  onClick={() => handleDownloadFile('srt')}
                  className="w-full text-left px-3 py-2 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 flex items-center justify-between"
                >
                  <span>Subtitles (.srt)</span>
                  <span className="font-mono text-[11px] text-zinc-400">Timed</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadFile('txt')}
                  className="w-full text-left px-3 py-2 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 flex items-center justify-between"
                >
                  <span>Plain Text (.txt)</span>
                  <span className="font-mono text-[11px] text-zinc-400">Clean</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadFile('md')}
                  className="w-full text-left px-3 py-2 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 flex items-center justify-between"
                >
                  <span>Markdown (.md)</span>
                  <span className="font-mono text-[11px] text-zinc-400">Full</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Step 6 Tighten Draft Drawer */}
      {tightenOpen && (
        <form
          onSubmit={handleRunTighten}
          className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3"
        >
          <div className="flex items-baseline justify-between gap-2">
            <label
              htmlFor="tighten-note"
              className="text-xs font-medium text-zinc-900 dark:text-zinc-100"
            >
              Step 6: Run Read-Aloud Pass & Save New Version
            </label>
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              Creates v{version.versionNumber + 1}
            </span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="tighten-note"
              type="text"
              value={tightenInstruction}
              onChange={(e) => setTightenInstruction(e.target.value)}
              placeholder="Optional note (e.g. 'Make the 30s hook sharper' or leave blank for full read-aloud tighten)"
              className="flex-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-rose-600/30"
            />
            <button
              type="submit"
              disabled={isTightening}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 px-4 py-2 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0"
            >
              {isTightening ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Tightening…</span>
                </>
              ) : (
                <span>Tighten & Save v{version.versionNumber + 1}</span>
              )}
            </button>
          </div>
        </form>
      )}

      {/* TAB 1: Production Script */}
      {activeTab === 'script' && (
        <div className="space-y-6">
          {/* Hook Section */}
          <section className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-zinc-100 dark:border-zinc-800 pb-3">
              <div>
                <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                  Hook — First 30 Seconds
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Formula: {version.hook.formula} · Tease: {version.hook.payoffTease}
                </p>
              </div>
              <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                {version.hook.timestamp} ·{' '}
                {countSpokenWords(isEditing ? draftHookText : version.hook.spokenText)}w / ~
                {version.hook.wordBudget}w budget
              </span>
            </div>

            {isEditing ? (
              <textarea
                rows={6}
                value={draftHookText}
                onChange={(e) => setDraftHookText(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-3.5 text-[15px] leading-relaxed text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-rose-600/30"
              />
            ) : (
              <div className="text-[15px] leading-7 text-zinc-800 dark:text-zinc-200 whitespace-pre-line">
                {renderSpokenWithInlineCues(version.hook.spokenText)}
              </div>
            )}
          </section>

          {/* Beats */}
          {draftBeats.map((beat, idx) => {
            const displayBeat = isEditing ? beat : version.beats[idx] || beat;
            const spokenCount = countSpokenWords(displayBeat.spokenText);
            return (
              <section
                key={displayBeat.beatNumber}
                className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 space-y-4"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-zinc-100 dark:border-zinc-800 pb-3">
                  <div>
                    <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                      Beat {displayBeat.beatNumber}: {displayBeat.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      <span>Mini-hook: {displayBeat.miniHook}</span>
                      {displayBeat.isMidpointBeat && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-rose-600 dark:text-rose-400">
                            Midpoint Re-Engagement Beat
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                    {displayBeat.timestamp} · {spokenCount}w / ~{displayBeat.wordBudget}w
                  </span>
                </div>

                {isEditing ? (
                  <textarea
                    rows={8}
                    value={beat.spokenText}
                    onChange={(e) => {
                      const next = [...draftBeats];
                      next[idx] = { ...beat, spokenText: e.target.value };
                      setDraftBeats(next);
                    }}
                    className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-3.5 text-[15px] leading-relaxed text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-rose-600/30"
                  />
                ) : (
                  <div className="text-[15px] leading-7 text-zinc-800 dark:text-zinc-200 whitespace-pre-line">
                    {renderSpokenWithInlineCues(displayBeat.spokenText)}
                  </div>
                )}

                <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800/80 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                  <div>
                    <span className="font-medium text-zinc-700 dark:text-zinc-300">Bridge: </span>
                    {displayBeat.bridge}
                  </div>
                  <div>
                    <span className="font-medium text-zinc-700 dark:text-zinc-300">
                      Pattern Interrupt:{' '}
                    </span>
                    {displayBeat.patternInterrupt || 'Covered in adjacent window'}
                  </div>
                </div>
              </section>
            );
          })}

          {/* Payoff Section */}
          <section className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-zinc-100 dark:border-zinc-800 pb-3">
              <div>
                <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                  Payoff — Recap, Bonus Insight & Single CTA
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  CTA: {version.payoff.specificCta}
                </p>
              </div>
              <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                {version.payoff.timestamp} ·{' '}
                {countSpokenWords(isEditing ? draftPayoffText : version.payoff.spokenText)}w / ~
                {version.payoff.wordBudget}w budget
              </span>
            </div>

            {isEditing ? (
              <textarea
                rows={6}
                value={draftPayoffText}
                onChange={(e) => setDraftPayoffText(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-3.5 text-[15px] leading-relaxed text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-rose-600/30"
              />
            ) : (
              <div className="text-[15px] leading-7 text-zinc-800 dark:text-zinc-200 whitespace-pre-line">
                {renderSpokenWithInlineCues(version.payoff.spokenText)}
              </div>
            )}

            <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800/80 space-y-1.5 text-xs text-zinc-600 dark:text-zinc-400">
              <div>
                <span className="font-medium text-zinc-800 dark:text-zinc-200">
                  Bonus Insight Beyond Hook:{' '}
                </span>
                {version.payoff.bonusInsight}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: Beat Sheet Outline */}
      {activeTab === 'beatsheet' && (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 space-y-4">
          <div className="flex items-baseline justify-between border-b border-zinc-100 dark:border-zinc-800 pb-3">
            <div>
              <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                Filled Beat-Sheet Template
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Editing outline calibrated at {version.inputs.speakingPaceWpm} words per minute
              </p>
            </div>
          </div>
          <pre className="font-mono text-xs sm:text-[13px] leading-relaxed text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap overflow-x-auto bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg p-4">
            {version.beatSheetMarkdown}
          </pre>
        </div>
      )}

      {/* TAB 3: Deterministic Pacing & Skill Quality Audit */}
      {activeTab === 'audit' && (
        <div className="space-y-6">
          {/* Quantitative Readout Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-1">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Spoken Words</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-zinc-950 dark:text-zinc-50">
                {audit.totalSpokenWords}
              </div>
              <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                Target ~{audit.targetWordBudget}w
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-1">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Est. Runtime</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-zinc-950 dark:text-zinc-50">
                {audit.estimatedMinutes} min
              </div>
              <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                Goal {version.inputs.targetLengthMinutes} min @ {version.inputs.speakingPaceWpm} wpm
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-1">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">0:30 Hook Cliff</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-zinc-950 dark:text-zinc-50">
                {audit.hookWords} words
              </div>
              <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                30s budget ~{audit.hookBudget}w
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-1">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Pattern Interrupts</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-zinc-950 dark:text-zinc-50">
                {audit.patternInterruptCount}
              </div>
              <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                Every 90–120s (~{audit.recommendedInterrupts} target)
              </div>
            </div>
          </div>

          {/* Quality Bar Checklist */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                YouTube Script Writer Quality Bar
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Deterministic structural verification against the skill rules
              </p>
            </div>
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {audit.checks.map((check) => (
                <div
                  key={check.id}
                  className="px-5 py-3.5 flex items-start justify-between gap-4"
                >
                  <div className="space-y-0.5">
                    <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {check.label}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {check.detail}
                    </div>
                  </div>
                  <div
                    className={`inline-flex items-center gap-1.5 text-xs font-medium shrink-0 ${
                      check.passed
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {check.passed ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : (
                      <XCircle className="w-4 h-4" />
                    )}
                    <span>{check.passed ? 'Pass' : 'Review'}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Teleprompter */}
      {activeTab === 'teleprompter' && <TeleprompterView version={version} />}
    </div>
  );
};

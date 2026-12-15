import React, { useEffect, useRef, useState } from 'react';
import {
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Loader2,
  Mic,
  Square,
  X,
} from 'lucide-react';
import {
  FORMAT_LABELS,
  HOOK_FORMULA_LABELS,
  HookFormulaOption,
  LANGUAGE_LABELS,
  ScriptFormatOption,
  ScriptInputs,
  ScriptLanguage,
} from '../types/script';

interface BriefFormProps {
  inputs: ScriptInputs;
  onChange: (next: ScriptInputs) => void;
  onGenerate: () => void;
  isGenerating: boolean;
  hasActiveProject: boolean;
  errorMessage: string | null;
}

const LENGTH_PRESETS = [4, 8, 10, 15];
const WPM_PRESETS = [130, 150, 170];

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const BriefForm: React.FC<BriefFormProps> = ({
  inputs,
  onChange,
  onGenerate,
  isGenerating,
  hasActiveProject,
  errorMessage,
}) => {
  const [showOptional, setShowOptional] = useState(true);
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);

  // Voice recording state for Topic & Core Premise
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const latestInputsRef = useRef(inputs);
  latestInputsRef.current = inputs;

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const targetWords = Math.round(inputs.targetLengthMinutes * inputs.speakingPaceWpm);
  const hookWords = Math.round(inputs.speakingPaceWpm * 0.5);
  const recommendedBeats =
    inputs.targetLengthMinutes <= 5 ? 3 : inputs.targetLengthMinutes <= 12 ? 4 : 5;
  const interruptIntervalSeconds = 105;
  const recommendedInterrupts = Math.max(
    1,
    Math.floor((inputs.targetLengthMinutes * 60) / interruptIntervalSeconds)
  );

  const topicMissing = attemptedSubmit && !inputs.topic.trim();
  const payoffMissing = attemptedSubmit && !inputs.singlePayoff.trim();

  const stopTracksAndTimer = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  };

  const transcribeBlob = async (blob: Blob, mimeType: string) => {
    setIsTranscribing(true);
    setVoiceError(null);
    try {
      const arrayBuffer = await blob.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);
      let binary = '';
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
      }
      const audioBase64 = btoa(binary);

      const res = await fetch('/api/audio/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          mimeType,
          languageHint: latestInputsRef.current.language,
        }),
      });
      const rawBody = await res.text();
      let data: { error?: unknown; transcript?: unknown } = {};
      try {
        data = rawBody ? (JSON.parse(rawBody) as { error?: unknown; transcript?: unknown }) : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        let msg = typeof data?.error === 'string' ? data.error : `Could not transcribe voice recording (${res.status}).`;
        if (msg.trim().startsWith('{')) {
          try {
            const parsed = JSON.parse(msg);
            msg = parsed?.error?.message || msg;
          } catch {
            // keep original msg
          }
        }
        throw new Error(msg);
      }

      const transcript = String(data.transcript || '').trim();
      if (transcript) {
        const existing = latestInputsRef.current.topic.trim();
        onChange({
          ...latestInputsRef.current,
          topic: existing ? `${existing}\n${transcript}` : transcript,
        });
      }
    } catch (err) {
      setVoiceError(
        err instanceof Error ? err.message : 'Transcription failed. Please try again.'
      );
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleStartRecording = async () => {
    setVoiceError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceError('Audio recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      cancelledRef.current = false;

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg',
      ];
      const supportedType = preferredTypes.find((t) =>
        MediaRecorder.isTypeSupported(t)
      );
      const recorder = supportedType
        ? new MediaRecorder(stream, { mimeType: supportedType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const mime = recorder.mimeType || supportedType || 'audio/webm';
        const chunks = audioChunksRef.current;
        stopTracksAndTimer();
        setIsRecording(false);
        setRecordingSeconds(0);

        if (cancelledRef.current || chunks.length === 0) {
          return;
        }
        const blob = new Blob(chunks, { type: mime });
        void transcribeBlob(blob, mime);
      };

      recorder.start(250);
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      stopTracksAndTimer();
      setIsRecording(false);
      setVoiceError(
        'Microphone permission was denied. Please allow microphone access to record your topic.'
      );
    }
  };

  const handleStopAndTranscribe = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      cancelledRef.current = false;
      mediaRecorderRef.current.stop();
    }
  };

  const handleCancelRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      cancelledRef.current = true;
      mediaRecorderRef.current.stop();
    } else {
      stopTracksAndTimer();
      setIsRecording(false);
      setRecordingSeconds(0);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAttemptedSubmit(true);
    if (!inputs.topic.trim() || !inputs.singlePayoff.trim()) {
      return;
    }
    onGenerate();
  };

  const loadSampleBrief = () => {
    onChange({
      ...inputs,
      topic:
        'Laziness is not a permanent personality trait and can be changed by retraining what the mind focuses on.',
      singlePayoff:
        'By the end, you will know how to apply Scott Adams’ outcome-over-effort shift and the gym dual-reward loop to tackle complex tasks with genuine joy.',
      requestedFormat: 'auto',
      requestedHookFormula: 'auto',
      targetLengthMinutes: 4,
      speakingPaceWpm: 150,
      thumbnailPromise: 'You Are Not Lazy — Rewire How Your Brain Sees Hard Work',
      keyPoints:
        'Scott Adams quote: Laziness comes from focusing on the effort of the task and not the outcome. Person who goes to the gym every day focuses on long-term body transformation and short-term post-workout feeling.',
    });
    setAttemptedSubmit(false);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex items-baseline justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 pb-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Video Brief & Skill Inputs
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Step 1 of the YouTube Script Writer architecture
          </p>
        </div>
        <button
          type="button"
          onClick={loadSampleBrief}
          className="text-xs font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 underline underline-offset-4 whitespace-nowrap shrink-0 transition-colors"
        >
          Load sample brief
        </button>
      </div>

      {/* Script Language Selector */}
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            Script Language
          </span>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            Generated natively per skill
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
          {(['en', 'ne'] as ScriptLanguage[]).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => onChange({ ...inputs, language: lang })}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                inputs.language === lang
                  ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
            >
              {LANGUAGE_LABELS[lang]}
            </button>
          ))}
        </div>
      </div>

      {/* Required: Topic with Voice Recording */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="script-topic"
            className="text-sm font-medium text-zinc-900 dark:text-zinc-100"
          >
            Topic & Core Premise
          </label>
          <div className="flex items-center gap-3 shrink-0">
            {!isRecording && (
              <button
                type="button"
                onClick={handleStartRecording}
                disabled={isTranscribing}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-60 px-2.5 py-1 text-xs font-medium text-zinc-800 dark:text-zinc-200 transition-colors whitespace-nowrap"
              >
                {isTranscribing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-600" />
                    <span>Transcribing…</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                    <span>Record Voice</span>
                  </>
                )}
              </button>
            )}
            <span className="text-xs font-medium text-rose-600 dark:text-rose-400">
              Required
            </span>
          </div>
        </div>

        {isRecording && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/40 px-3 py-2">
            <div className="flex items-center gap-2 text-xs font-medium text-rose-700 dark:text-rose-300">
              <Mic className="w-3.5 h-3.5 shrink-0" />
              <span>Recording</span>
              <span className="font-mono tabular-nums">{formatTimer(recordingSeconds)}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleStopAndTranscribe}
                className="inline-flex items-center gap-1 rounded-md bg-rose-600 hover:bg-rose-700 px-2.5 py-1 text-xs font-medium text-white transition-colors whitespace-nowrap"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Stop & Transcribe</span>
              </button>
              <button
                type="button"
                onClick={handleCancelRecording}
                aria-label="Cancel recording"
                className="p-1 rounded-md text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <textarea
          id="script-topic"
          rows={3}
          value={inputs.topic}
          onChange={(e) => onChange({ ...inputs, topic: e.target.value })}
          placeholder={
            inputs.language === 'ne'
              ? 'भिडियोको विषय र मुख्य विचार लेख्नुहोस् वा माइक थिचेर बोल्नुहोस्…'
              : 'Type or record what the video is about and the core idea it explores…'
          }
          className={`w-full rounded-lg border px-3.5 py-2.5 text-sm bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-rose-600/30 transition-colors ${
            topicMissing
              ? 'border-rose-500 dark:border-rose-500'
              : 'border-zinc-200 dark:border-zinc-800 focus:border-rose-600'
          }`}
        />

        {voiceError && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{voiceError}</p>
        )}
        {topicMissing && (
          <p className="text-xs text-rose-600 dark:text-rose-400">
            Please enter or record a topic or premise for your video.
          </p>
        )}
      </div>

      {/* Required: Single Payoff */}
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <label
            htmlFor="script-payoff"
            className="text-sm font-medium text-zinc-900 dark:text-zinc-100"
          >
            Single Payoff (One Sentence)
          </label>
          <span className="text-xs font-medium text-rose-600 dark:text-rose-400">
            Required · No payoff, no script
          </span>
        </div>
        <textarea
          id="script-payoff"
          rows={2}
          value={inputs.singlePayoff}
          onChange={(e) => onChange({ ...inputs, singlePayoff: e.target.value })}
          placeholder="What will the viewer know or be able to do at the end, in one sentence?"
          className={`w-full rounded-lg border px-3.5 py-2.5 text-sm bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-rose-600/30 transition-colors ${
            payoffMissing
              ? 'border-rose-500 dark:border-rose-500'
              : 'border-zinc-200 dark:border-zinc-800 focus:border-rose-600'
          }`}
        />
        {payoffMissing && (
          <p className="text-xs text-rose-600 dark:text-rose-400">
            A single-sentence payoff is mandatory before writing the hook and beats.
          </p>
        )}
      </div>

      {/* Optional Controls Toggle */}
      <div className="border-t border-zinc-200 dark:border-zinc-800 pt-4">
        <button
          type="button"
          onClick={() => setShowOptional((prev) => !prev)}
          className="w-full flex items-center justify-between text-left text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Optional Parameters (Format, Target Length, Pace, Thumbnail)</span>
          </span>
          {showOptional ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showOptional && (
          <div className="mt-4 space-y-5">
            {/* Format & Hook Formula */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="script-format"
                  className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Format
                </label>
                <select
                  id="script-format"
                  value={inputs.requestedFormat}
                  onChange={(e) =>
                    onChange({
                      ...inputs,
                      requestedFormat: e.target.value as ScriptFormatOption,
                    })
                  }
                  className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-950 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-rose-600/30 focus:border-rose-600"
                >
                  {(Object.keys(FORMAT_LABELS) as ScriptFormatOption[]).map((key) => (
                    <option key={key} value={key}>
                      {FORMAT_LABELS[key]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="hook-formula"
                  className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Hook Formula
                </label>
                <select
                  id="hook-formula"
                  value={inputs.requestedHookFormula}
                  onChange={(e) =>
                    onChange({
                      ...inputs,
                      requestedHookFormula: e.target.value as HookFormulaOption,
                    })
                  }
                  className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-950 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-rose-600/30 focus:border-rose-600"
                >
                  {(Object.keys(HOOK_FORMULA_LABELS) as HookFormulaOption[]).map((key) => (
                    <option key={key} value={key}>
                      {HOOK_FORMULA_LABELS[key]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Target Length & Speaking Pace */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <label
                    htmlFor="target-length"
                    className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Target Length (min)
                  </label>
                  <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                    {inputs.targetLengthMinutes} min
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {LENGTH_PRESETS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => onChange({ ...inputs, targetLengthMinutes: mins })}
                      className={`px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                        inputs.targetLengthMinutes === mins
                          ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
                          : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:text-zinc-950 dark:hover:text-zinc-100'
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                  <input
                    id="target-length"
                    type="number"
                    min={1}
                    max={45}
                    value={inputs.targetLengthMinutes}
                    onChange={(e) =>
                      onChange({
                        ...inputs,
                        targetLengthMinutes: Math.max(1, Math.min(45, Number(e.target.value) || 1)),
                      })
                    }
                    className="w-16 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 py-1.5 text-xs font-mono tabular-nums text-zinc-950 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-rose-600/30"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <label
                    htmlFor="speaking-pace"
                    className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Speaking Pace (WPM)
                  </label>
                  <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                    {inputs.speakingPaceWpm} wpm
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {WPM_PRESETS.map((wpm) => (
                    <button
                      key={wpm}
                      type="button"
                      onClick={() => onChange({ ...inputs, speakingPaceWpm: wpm })}
                      className={`px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                        inputs.speakingPaceWpm === wpm
                          ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
                          : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:text-zinc-950 dark:hover:text-zinc-100'
                      }`}
                    >
                      {wpm}
                    </button>
                  ))}
                  <input
                    id="speaking-pace"
                    type="number"
                    min={80}
                    max={240}
                    value={inputs.speakingPaceWpm}
                    onChange={(e) =>
                      onChange({
                        ...inputs,
                        speakingPaceWpm: Math.max(80, Math.min(240, Number(e.target.value) || 150)),
                      })
                    }
                    className="w-16 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 py-1.5 text-xs font-mono tabular-nums text-zinc-950 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-rose-600/30"
                  />
                </div>
              </div>
            </div>

            {/* Thumbnail / Title Promise */}
            <div className="space-y-1.5">
              <label
                htmlFor="thumbnail-promise"
                className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Thumbnail / Title Promise (Optional)
              </label>
              <input
                id="thumbnail-promise"
                type="text"
                value={inputs.thumbnailPromise}
                onChange={(e) => onChange({ ...inputs, thumbnailPromise: e.target.value })}
                placeholder="Paid off in the first 30 seconds so the click never feels baited"
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-rose-600/30 focus:border-rose-600"
              />
            </div>

            {/* Key Points, Quotes, Examples */}
            <div className="space-y-1.5">
              <label
                htmlFor="key-points"
                className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Key Points, Quotes, or Examples (Optional)
              </label>
              <textarea
                id="key-points"
                rows={3}
                value={inputs.keyPoints}
                onChange={(e) => onChange({ ...inputs, keyPoints: e.target.value })}
                placeholder="Paste core quotes, data points, stories, or analogies you want woven into the beats"
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-rose-600/30 focus:border-rose-600"
              />
            </div>
          </div>
        )}
      </div>

      {/* Deterministic Pacing Preview */}
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 px-4 py-3">
        <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
          Derived Beat-Sheet Budget
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
          <span>~{targetWords} spoken words</span>
          <span aria-hidden="true">·</span>
          <span>~{hookWords}w 30s hook</span>
          <span aria-hidden="true">·</span>
          <span>{recommendedBeats} beats</span>
          <span aria-hidden="true">·</span>
          <span>~{recommendedInterrupts} pattern interrupts</span>
        </div>
      </div>

      {errorMessage && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {errorMessage}
        </div>
      )}

      <button
        type="submit"
        disabled={isGenerating || isRecording || isTranscribing}
        className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 disabled:cursor-not-allowed px-4 py-2.5 text-sm font-medium text-white transition-colors whitespace-nowrap"
      >
        {isGenerating ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>
              {inputs.language === 'ne'
                ? 'Engineering Nepali Hook, Beats & Payoff…'
                : 'Engineering Hook, Beats & Payoff…'}
            </span>
          </>
        ) : (
          <span>{hasActiveProject ? 'Generate & Save New Version' : 'Generate & Save Script'}</span>
        )}
      </button>
    </form>
  );
};

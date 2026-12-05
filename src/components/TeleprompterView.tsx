import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Eye, EyeOff } from 'lucide-react';
import { ScriptVersionRecord } from '../types/script';

interface TeleprompterViewProps {
  version: ScriptVersionRecord;
}

export const TeleprompterView: React.FC<TeleprompterViewProps> = ({ version }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [wpm, setWpm] = useState(version.inputs.speakingPaceWpm || 150);
  const [fontSize, setFontSize] = useState<'md' | 'lg' | 'xl'>('lg');
  const [showCues, setShowCues] = useState(true);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setWpm(version.inputs.speakingPaceWpm || 150);
    setIsPlaying(false);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [version.id, version.inputs.speakingPaceWpm]);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      if (scrollRef.current) {
        // Approximate pixels per second based on WPM and font size
        const pxPerWord = fontSize === 'xl' ? 3.2 : fontSize === 'lg' ? 2.6 : 2.1;
        const pxPerSec = (wpm / 60) * pxPerWord * 1.35;
        scrollRef.current.scrollTop += pxPerSec * dt;
        const maxScroll =
          scrollRef.current.scrollHeight - scrollRef.current.clientHeight;
        if (scrollRef.current.scrollTop >= maxScroll - 2) {
          setIsPlaying(false);
          return;
        }
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, wpm, fontSize]);

  const formatLine = (text: string) => {
    if (showCues) return text;
    return text.replace(/\[[^\]]*\]/g, '').replace(/\s{2,}/g, ' ').trim();
  };

  const sizeClass =
    fontSize === 'xl'
      ? 'text-2xl sm:text-3xl leading-relaxed'
      : fontSize === 'lg'
      ? 'text-xl sm:text-2xl leading-relaxed'
      : 'text-base sm:text-lg leading-relaxed';

  const handleReset = () => {
    setIsPlaying(false);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  };

  return (
    <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl bg-zinc-950 text-zinc-100 overflow-hidden flex flex-col">
      {/* Teleprompter Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 border-b border-zinc-800 bg-zinc-900">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsPlaying((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-lg bg-rose-600 hover:bg-rose-700 px-3.5 py-1.5 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? 'Pause' : 'Start Read-Aloud'}</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 hover:bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="flex items-center gap-2 text-zinc-300">
            <span>Pace</span>
            <input
              type="range"
              min={90}
              max={220}
              step={5}
              value={wpm}
              onChange={(e) => setWpm(Number(e.target.value))}
              className="w-24 accent-rose-600"
            />
            <span className="font-mono tabular-nums w-14 text-right">{wpm} wpm</span>
          </label>

          <div className="flex items-center gap-1 bg-zinc-800 p-0.5 rounded-md">
            {(['md', 'lg', 'xl'] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setFontSize(sz)}
                className={`px-2 py-1 text-xs font-mono rounded transition-colors ${
                  fontSize === sz
                    ? 'bg-zinc-950 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {sz.toUpperCase()}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowCues((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {showCues ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{showCues ? 'Cues Visible' : 'Spoken Only'}</span>
          </button>
        </div>
      </div>

      {/* Teleprompter Viewport */}
      <div
        ref={scrollRef}
        className="h-[520px] overflow-y-auto px-6 sm:px-14 py-12 space-y-10 max-w-3xl mx-auto w-full"
      >
        <section className="space-y-3">
          <div className="text-xs font-mono text-rose-400">
            HOOK · {version.hook.timestamp} · {version.hook.formula}
          </div>
          <p className={`${sizeClass} text-zinc-100 whitespace-pre-line`}>
            {formatLine(version.hook.spokenText)}
          </p>
        </section>

        {version.beats.map((beat) => (
          <section key={beat.beatNumber} className="space-y-3 pt-4 border-t border-zinc-800/80">
            <div className="text-xs font-mono text-zinc-400">
              BEAT {beat.beatNumber}: {beat.title} · {beat.timestamp}
              {beat.isMidpointBeat ? ' · MIDPOINT RE-ENGAGEMENT' : ''}
            </div>
            <p className={`${sizeClass} text-zinc-100 whitespace-pre-line`}>
              {formatLine(beat.spokenText)}
            </p>
          </section>
        ))}

        <section className="space-y-3 pt-4 border-t border-zinc-800/80 pb-36">
          <div className="text-xs font-mono text-emerald-400">
            PAYOFF · {version.payoff.timestamp}
          </div>
          <p className={`${sizeClass} text-zinc-100 whitespace-pre-line`}>
            {formatLine(version.payoff.spokenText)}
          </p>
        </section>
      </div>
    </div>
  );
};

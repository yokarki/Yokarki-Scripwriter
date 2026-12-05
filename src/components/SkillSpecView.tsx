import React from 'react';

const SKILL_STEPS = [
  {
    step: '01. Gather Inputs',
    summary:
      'Every script starts with a single-sentence viewer payoff ("No payoff, no script"), format selection, target runtime, thumbnail/title promise, and creator speaking pace (default 150 WPM).',
  },
  {
    step: '02. First-30-Second Hook',
    summary:
      'Opens with a pattern interrupt matched to format (Shocking Stat, Bold Claim, Story Drop, Before/After, or Contrarian Lead), teases the exact payoff, pays off the thumbnail promise in 30 seconds, and avoids greetings.',
  },
  {
    step: '03. Beat-Structured Body (3–5 Beats)',
    summary:
      'Each beat contains a mini-hook, concrete delivery, and an open-loop bridge into the next beat. The middle beat houses a deliberate midpoint re-engagement trigger to defeat mid-video drop-off.',
  },
  {
    step: '04. Timed Pattern Interrupts (90–120s)',
    summary:
      'Every 225–300 spoken words at 150 WPM, an explicit [PATTERN INTERRUPT] resets viewer attention alongside inline [B-ROLL], [GRAPHIC], and [CUT TO] cues for the editor.',
  },
  {
    step: '05. Over-Delivered Payoff',
    summary:
      'Summarizes each beat in one crisp sentence, delivers one surplus bonus insight not promised in the hook, and closes with a single topic-specific CTA instead of stacked subscribe asks.',
  },
  {
    step: '06. Read-Aloud Pass & Budget Verification',
    summary:
      'Every line is written for the ear (short sentences, contractions, zero clause stacking) and checked against its exact WPM word budget and timestamp schedule.',
  },
];

export const SkillSpecView: React.FC = () => {
  return (
    <div className="max-w-4xl mx-auto py-8 px-4 sm:px-6 space-y-8">
      <div className="space-y-2 border-b border-zinc-200 dark:border-zinc-800 pb-6">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
          YouTube Script Writer Architecture
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl">
          Every script generated in ArcScript strictly follows this six-step retention framework—engineered around the 30-second retention cliff, midpoint re-engagement, and payoff surplus.
        </p>
      </div>

      <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-900">
        {SKILL_STEPS.map((item) => (
          <div key={item.step} className="p-5 sm:p-6 space-y-1.5">
            <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
              {item.step}
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              {item.summary}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};

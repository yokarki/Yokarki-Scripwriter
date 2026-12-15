import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  buildGenerationPrompt,
  normalizeFormat,
  normalizeHookFormula,
  normalizeLanguage,
  SCRIPT_RESPONSE_SCHEMA,
  YOUTUBE_SCRIPT_WRITER_SYSTEM_INSTRUCTION,
} from './server/skillPrompt.ts';
import {
  buildBeatSheetMarkdown,
  buildFullScriptMarkdown,
  countSpokenWords,
} from './src/utils/scriptMetrics.ts';
import type {
  GeneratedScriptPayload,
  HookFormulaOption,
  ScriptBeat,
  ScriptFormatOption,
  ScriptHook,
  ScriptLanguage,
  ScriptPayoff,
} from './src/types/script.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getGeminiClient(apiVersion?: string): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractApiError(error: unknown, fallback: string): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error || fallback);
  let status = 500;
  let message = raw || fallback;

  if (raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { error?: { code?: number; message?: string; status?: string } };
      if (parsed?.error) {
        if (typeof parsed.error.code === 'number') status = parsed.error.code;
        if (typeof parsed.error.message === 'string') message = parsed.error.message;
      }
    } catch {
      // keep raw
    }
  } else {
    if (raw.includes('took too long') || raw.includes('ETIMEDOUT')) status = 504;
    else if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) status = 429;
    else if (raw.includes('503') || raw.includes('UNAVAILABLE')) status = 503;
    else if (raw.includes('403') || raw.includes('PERMISSION_DENIED')) status = 403;
    else if (raw.includes('400') || raw.includes('INVALID_ARGUMENT')) status = 400;
  }

  return { status, message };
}

function isTransientError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('high demand') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT')
  );
}

async function withTransientRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 1,
  timeoutMs = 90000
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await Promise.race([
        fn(),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error('The AI service took too long to respond. Please try again.')),
            timeoutMs
          )
        ),
      ]);
    } catch (err) {
      lastError = err;
      if (attempt === maxRetries || !isTransientError(err)) {
        throw err;
      }
      const delayMs = 1000 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

function finalizePayload(
  raw: Record<string, unknown>,
  targetLengthMinutes: number,
  speakingPaceWpm: number,
  requestedFormat: ScriptFormatOption,
  requestedHookFormula: HookFormulaOption,
  language: ScriptLanguage
): GeneratedScriptPayload {
  const resolvedFormat = normalizeFormat(
    typeof raw.resolvedFormat === 'string' ? raw.resolvedFormat : undefined,
    requestedFormat === 'auto' ? 'education_tutorial' : requestedFormat
  );
  const resolvedHookFormula = normalizeHookFormula(
    typeof raw.resolvedHookFormula === 'string' ? raw.resolvedHookFormula : undefined,
    requestedHookFormula === 'auto' ? 'bold_claim' : requestedHookFormula
  );

  const rawHook = (raw.hook || {}) as Partial<ScriptHook>;
  const hook: ScriptHook = {
    formula: String(rawHook.formula || resolvedHookFormula),
    timestamp: String(rawHook.timestamp || '0:00-0:30'),
    wordBudget: Number(rawHook.wordBudget) || Math.round(speakingPaceWpm * 0.5),
    openingLine: String(rawHook.openingLine || ''),
    payoffTease: String(rawHook.payoffTease || ''),
    visualCue: String(rawHook.visualCue || '[VISUAL: Creator tight close-up]'),
    spokenText: String(rawHook.spokenText || ''),
  };

  const rawBeats = Array.isArray(raw.beats) ? (raw.beats as Partial<ScriptBeat>[]) : [];
  const beats: ScriptBeat[] = rawBeats.slice(0, 8).map((b, idx) => ({
    beatNumber: Number(b.beatNumber) || idx + 1,
    title: String(b.title || `Beat ${idx + 1}`),
    timestamp: String(b.timestamp || ''),
    wordBudget: Number(b.wordBudget) || Math.round((targetLengthMinutes * speakingPaceWpm) / Math.max(3, rawBeats.length)),
    miniHook: String(b.miniHook || ''),
    delivery: String(b.delivery || ''),
    bridge: String(b.bridge || ''),
    patternInterrupt: String(b.patternInterrupt || 'None'),
    isMidpointBeat: Boolean(b.isMidpointBeat),
    midpointTrigger: String(b.midpointTrigger || ''),
    spokenText: String(b.spokenText || ''),
  }));

  const rawPayoff = (raw.payoff || {}) as Partial<ScriptPayoff>;
  const payoff: ScriptPayoff = {
    timestamp: String(rawPayoff.timestamp || ''),
    wordBudget: Number(rawPayoff.wordBudget) || Math.round(speakingPaceWpm * 0.75),
    takeawayRecap: Array.isArray(rawPayoff.takeawayRecap)
      ? rawPayoff.takeawayRecap.map((x) => String(x)).slice(0, 10)
      : ['Key takeaway summarized.'],
    bonusInsight: String(rawPayoff.bonusInsight || ''),
    specificCta: String(rawPayoff.specificCta || ''),
    spokenText: String(rawPayoff.spokenText || ''),
  };

  const workingTitle = String(raw.workingTitle || 'Untitled Video Script');
  const thumbnailPromise = String(raw.thumbnailPromise || '');

  const fullScriptMarkdown = buildFullScriptMarkdown({
    workingTitle,
    hook,
    beats,
    payoff,
  });

  const beatSheetMarkdown = buildBeatSheetMarkdown({
    workingTitle,
    thumbnailPromise,
    inputs: {
      targetLengthMinutes,
      speakingPaceWpm,
      resolvedFormat,
      language,
    },
    hook,
    beats,
    payoff,
  });

  const totalWordCount =
    countSpokenWords(hook.spokenText) +
    beats.reduce((sum, b) => sum + countSpokenWords(b.spokenText), 0) +
    countSpokenWords(payoff.spokenText);

  const estimatedMinutes = Number((totalWordCount / Math.max(80, speakingPaceWpm)).toFixed(2));

  return {
    workingTitle,
    thumbnailPromise,
    resolvedFormat,
    resolvedHookFormula,
    hook,
    beats,
    payoff,
    fullScriptMarkdown,
    beatSheetMarkdown,
    totalWordCount: Math.max(1, totalWordCount),
    estimatedMinutes: Math.max(0.1, estimatedMinutes),
  };
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/audio/transcribe', async (req, res) => {
    try {
      const { audioBase64, mimeType = 'audio/webm', languageHint = 'auto' } = req.body || {};
      if (typeof audioBase64 !== 'string' || !audioBase64.trim()) {
        return res.status(400).json({ error: 'Recorded audio data is required.' });
      }

      const cleanMimeType =
        typeof mimeType === 'string' && mimeType.startsWith('audio/')
          ? mimeType.split(';')[0].trim()
          : 'audio/webm';

      const aiBeta = getGeminiClient('v1beta');
      const promptText =
        languageHint === 'ne'
          ? 'Transcribe this spoken video topic and core premise accurately in Nepali (Devanagari script) or as spoken. Return only the clean transcription text with no commentary or timestamps. If there is only silence or no intelligible speech, return exactly [NO_SPEECH].'
          : 'Transcribe this spoken video topic and core premise accurately. Preserve the speaker’s original language (such as English or Nepali/Devanagari) and return only the clean transcription text with no commentary or timestamps. If there is only silence or no intelligible speech, return exactly [NO_SPEECH].';

      const contents = {
        parts: [
          {
            inlineData: {
              mimeType: cleanMimeType,
              data: audioBase64,
            },
          },
          { text: promptText },
        ],
      };

      let response;
      try {
        response = await aiBeta.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents,
        });
      } catch (primaryErr) {
        const msg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
        const shouldFallback =
          msg.includes('404') ||
          msg.includes('503') ||
          msg.includes('429') ||
          msg.includes('NOT_FOUND') ||
          msg.includes('UNAVAILABLE') ||
          msg.includes('not found') ||
          msg.includes('not supported') ||
          msg.includes('high demand');
        if (!shouldFallback) {
          throw primaryErr;
        }
        // Fallback to free Flash Lite multimodal model (never gemini-4-hydrogen)
        response = await aiBeta.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents,
        });
      }

      const transcript = (response.text || '').trim();
      if (!transcript || transcript === '[NO_SPEECH]' || transcript.includes('[NO_SPEECH]')) {
        return res.status(422).json({
          error: 'Could not detect clear speech in the recording. Please try again.',
        });
      }

      return res.json({ transcript });
    } catch (error) {
      console.error('Audio transcription error:', error);
      const { status, message } = extractApiError(error, 'Failed to transcribe audio.');
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/scripts/generate', async (req, res) => {
    try {
      const {
        topic,
        singlePayoff,
        language = 'en',
        requestedFormat = 'auto',
        requestedHookFormula = 'auto',
        targetLengthMinutes = 8,
        speakingPaceWpm = 150,
        thumbnailPromise = '',
        keyPoints = '',
      } = req.body || {};

      if (typeof topic !== 'string' || !topic.trim()) {
        return res.status(400).json({ error: 'Topic is required.' });
      }
      if (typeof singlePayoff !== 'string' || !singlePayoff.trim()) {
        return res.status(400).json({
          error: 'Single payoff is required ("No payoff, no script.").',
        });
      }

      const resolvedLanguage = normalizeLanguage(language);
      const clampedMinutes = Math.min(45, Math.max(1, Number(targetLengthMinutes) || 8));
      const clampedWpm = Math.min(240, Math.max(80, Math.round(Number(speakingPaceWpm) || 150)));

      const ai = getGeminiClient();
      const prompt = buildGenerationPrompt({
        topic: topic.trim(),
        singlePayoff: singlePayoff.trim(),
        language: resolvedLanguage,
        requestedFormat,
        requestedHookFormula,
        targetLengthMinutes: clampedMinutes,
        speakingPaceWpm: clampedWpm,
        thumbnailPromise: typeof thumbnailPromise === 'string' ? thumbnailPromise.trim() : '',
        keyPoints: typeof keyPoints === 'string' ? keyPoints.trim() : '',
      });

      const response = await withTransientRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            systemInstruction: YOUTUBE_SCRIPT_WRITER_SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema: SCRIPT_RESPONSE_SCHEMA,
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.LOW,
            },
          },
        })
      );

      const rawText = response.text;
      if (!rawText) {
        return res.status(502).json({ error: 'Model returned an empty response.' });
      }

      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      const payload = finalizePayload(
        parsed,
        clampedMinutes,
        clampedWpm,
        requestedFormat,
        requestedHookFormula,
        resolvedLanguage
      );

      return res.json(payload);
    } catch (error) {
      console.error('Script generation error:', error);
      const { status, message } = extractApiError(error, 'Failed to generate script.');
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/scripts/tighten', async (req, res) => {
    try {
      const { currentScript, inputs, instruction = '' } = req.body || {};
      if (!currentScript || !inputs) {
        return res.status(400).json({ error: 'Current script and inputs are required.' });
      }

      const resolvedLanguage = normalizeLanguage(inputs.language);
      const clampedMinutes = Math.min(
        45,
        Math.max(1, Number(inputs.targetLengthMinutes) || 8)
      );
      const clampedWpm = Math.min(
        240,
        Math.max(80, Math.round(Number(inputs.speakingPaceWpm) || 150))
      );

      const languageKeepNote =
        resolvedLanguage === 'ne'
          ? 'Keep the entire tightened script in natural, conversational spoken Nepali (Devanagari script), written strictly for the ear.'
          : 'Keep the entire tightened script in natural spoken English.';

      const ai = getGeminiClient();
      const refinePrompt = `Run Step 6 (the Read-Aloud Pass & Tighten Draft) on this existing YouTube script strictly under the YouTube Script Writer skill.

${languageKeepNote}

IMPROVEMENT GOAL:
${instruction ? `Creator request: ${instruction}` : 'Cut tongue-trips, eliminate any filler words, sharpen the 0:00-0:30 retention cliff hook, ensure pattern interrupts hit every 90-120s, and align word count precisely to the target duration.'}

TARGET SPECS:
- Language: ${resolvedLanguage === 'ne' ? 'Nepali (नेपाली)' : 'English'}
- Target Length: ${clampedMinutes} minutes (~${Math.round(clampedMinutes * clampedWpm)} spoken words at ${clampedWpm} WPM)
- Single Payoff: ${inputs.singlePayoff}
- Format: ${inputs.resolvedFormat}
- Hook Formula: ${inputs.resolvedHookFormula}

CURRENT SCRIPT JSON:
${JSON.stringify(currentScript)}`;

      const response = await withTransientRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: refinePrompt,
          config: {
            systemInstruction: YOUTUBE_SCRIPT_WRITER_SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema: SCRIPT_RESPONSE_SCHEMA,
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.LOW,
            },
          },
        })
      );

      const rawText = response.text;
      if (!rawText) {
        return res.status(502).json({ error: 'Model returned an empty response.' });
      }

      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      const payload = finalizePayload(
        parsed,
        clampedMinutes,
        clampedWpm,
        inputs.requestedFormat || 'auto',
        inputs.requestedHookFormula || 'auto',
        resolvedLanguage
      );

      return res.json(payload);
    } catch (error) {
      console.error('Script tighten error:', error);
      const { status, message } = extractApiError(error, 'Failed to tighten script.');
      return res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ArcScript server listening on http://localhost:${PORT}`);
  });
}

createServer();

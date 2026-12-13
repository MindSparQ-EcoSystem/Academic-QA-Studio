import {
  GenerateContentParameters,
  GenerateContentResponse,
  GoogleGenAI,
} from '@google/genai';

export interface ByokConfig {
  provider: 'managed' | 'gemini' | 'openrouter';
  apiKey?: string;
  model?: string;
}

const DEFAULT_HTTP_OPTIONS = {
  headers: {
    'User-Agent': 'aistudio-build',
  },
};

// Shared module-scope Gemini clients using server-side GEMINI_API_KEY
export const defaultAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: DEFAULT_HTTP_OPTIONS,
});

// Dedicated v1beta clients required for Gemini 3.8 TTS and Gemini 4 Live API
export const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: DEFAULT_HTTP_OPTIONS,
});

export const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: DEFAULT_HTTP_OPTIONS,
});

export function extractByokFromHeaders(
  headers: Record<string, string | string[] | undefined>
): ByokConfig {
  const rawProvider = String(headers['x-byok-provider'] || 'managed').toLowerCase();
  const rawKey = String(headers['x-byok-key'] || '').trim();
  const rawModel = String(headers['x-byok-model'] || '').trim();

  if (rawProvider === 'gemini' && rawKey.length > 10) {
    return { provider: 'gemini', apiKey: rawKey, model: rawModel || 'gemini-4-hydrogen' };
  }
  if (rawProvider === 'openrouter' && rawKey.length > 10) {
    return {
      provider: 'openrouter',
      apiKey: rawKey,
      model: rawModel || 'google/gemini-2.5-flash',
    };
  }
  return { provider: 'managed' };
}

export function getGeminiClient(byok?: ByokConfig, v1beta = false): GoogleGenAI {
  if (byok?.provider === 'gemini' && byok.apiKey) {
    return new GoogleGenAI({
      apiKey: byok.apiKey,
      ...(v1beta ? { apiVersion: 'v1beta' } : {}),
      httpOptions: DEFAULT_HTTP_OPTIONS,
    });
  }
  return v1beta ? ttsAi : defaultAi;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isRetryableGeminiError(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const status = (error as { status?: number; code?: number } | null)?.status ??
    (error as { status?: number; code?: number } | null)?.code;
  if (status === 503 || status === 500 || status === 502 || status === 504 || status === 429) {
    return true;
  }
  return /503|UNAVAILABLE|high demand|overloaded|temporarily unavailable|RESOURCE_EXHAUSTED|DEADLINE_EXCEEDED|ECONNRESET|ETIMEDOUT|fetch failed/i.test(
    raw
  );
}

export function formatFriendlyAiError(error: unknown, fallbackMessage = 'AI request failed.'): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  if (/503|UNAVAILABLE|high demand|overloaded/i.test(raw)) {
    return 'AI service is temporarily experiencing high demand (503). Please click "Try Again" in a few seconds — temporary spikes usually clear quickly.';
  }
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(raw)) {
    return 'AI request limit temporarily reached (429). Please wait a moment and try again, or check your API key in Settings > Secrets.';
  }
  if (/403|PERMISSION_DENIED|API_KEY_INVALID/i.test(raw)) {
    return 'AI API key permission error. Please verify your GEMINI_API_KEY in Settings > Secrets.';
  }
  // Strip noisy JSON wrapper if upstream returned raw JSON text
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) return parsed.error.message;
  } catch {
    // not raw JSON
  }
  return raw || fallbackMessage;
}

// In-memory 503 circuit breaker so sustained high-demand spikes on gemini-4-hydrogen
// fail over immediately to gemini-3.1-flash-lite without delaying every request or emitting warnings.
let hydrogenCooldownUntil = 0;
const HYDROGEN_COOLDOWN_MS = 5 * 60 * 1000;

function isHydrogenCoolingDown(): boolean {
  return Date.now() < hydrogenCooldownUntil;
}

function markHydrogenUnavailable(): void {
  hydrogenCooldownUntil = Date.now() + HYDROGEN_COOLDOWN_MS;
}

function toLiteFallbackParams(params: GenerateContentParameters): GenerateContentParameters {
  const { thinkingConfig: _omitThinking, ...restConfig } = params.config || {};
  return {
    ...params,
    model: 'gemini-3.1-flash-lite',
    config: Object.keys(restConfig).length > 0 ? restConfig : undefined,
  };
}

/**
 * Calls ai.models.generateContent with fast transient-error retry and automatic
 * circuit-breaker failover from gemini-4-hydrogen -> gemini-3.1-flash-lite during 503 spikes.
 */
export async function generateContentWithRetry(
  client: GoogleGenAI,
  params: GenerateContentParameters,
  options?: { allowLiteFallback?: boolean; maxRetries?: number }
): Promise<GenerateContentResponse> {
  const allowLiteFallback = options?.allowLiteFallback ?? true;
  const maxRetries = options?.maxRetries ?? (allowLiteFallback && params.model === 'gemini-4-hydrogen' ? 1 : 2);

  // If gemini-4-hydrogen recently returned 503 UNAVAILABLE, route directly to gemini-3.1-flash-lite
  if (allowLiteFallback && params.model === 'gemini-4-hydrogen' && isHydrogenCoolingDown()) {
    const fallbackParams = toLiteFallbackParams(params);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await client.models.generateContent(fallbackParams);
      } catch (err) {
        if (!isRetryableGeminiError(err) || attempt === 1) throw err;
        await sleep(1000);
      }
    }
  }

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await client.models.generateContent(params);
    } catch (err) {
      lastError = err;
      if (!isRetryableGeminiError(err)) {
        throw err;
      }
      if (attempt < maxRetries) {
        await sleep(800 * (attempt + 1));
      }
    }
  }

  // Automatic free-tier fallback when gemini-4-hydrogen is experiencing a 503 high-demand spike
  if (
    allowLiteFallback &&
    params.model === 'gemini-4-hydrogen' &&
    isRetryableGeminiError(lastError)
  ) {
    markHydrogenUnavailable();
    const fallbackParams = toLiteFallbackParams(params);

    for (let fbAttempt = 0; fbAttempt < 2; fbAttempt++) {
      try {
        return await client.models.generateContent(fallbackParams);
      } catch (fbErr) {
        lastError = fbErr;
        if (!isRetryableGeminiError(fbErr) || fbAttempt === 1) break;
        await sleep(1200);
      }
    }
  }

  throw lastError;
}

export async function sendChatWithRetry(
  client: GoogleGenAI,
  model: string,
  history: { role: string; parts: { text: string }[] }[],
  systemInstruction: string,
  lastMessage: string
): Promise<GenerateContentResponse> {
  const modelsToTry =
    model === 'gemini-4-hydrogen'
      ? isHydrogenCoolingDown()
        ? ['gemini-3.1-flash-lite', 'gemini-3.1-flash-lite']
        : ['gemini-4-hydrogen', 'gemini-3.1-flash-lite']
      : [model, model];

  let lastError: unknown;
  for (let i = 0; i < modelsToTry.length; i++) {
    try {
      const chat = client.chats.create({
        model: modelsToTry[i],
        history,
        config: { systemInstruction },
      });
      return await chat.sendMessage({ message: lastMessage });
    } catch (err) {
      lastError = err;
      if (modelsToTry[i] === 'gemini-4-hydrogen' && isRetryableGeminiError(err)) {
        markHydrogenUnavailable();
      }
      if (!isRetryableGeminiError(err) || i === modelsToTry.length - 1) {
        throw err;
      }
      await sleep(800);
    }
  }
  throw lastError;
}

export async function callOpenRouterChat(
  apiKey: string,
  model: string,
  systemInstruction: string,
  messages: { role: 'user' | 'assistant'; content: string }[]
): Promise<string> {
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': process.env.APP_URL || 'https://academic-qa-studio.local',
      'X-Title': 'Academic QA Studio',
    },
    body: JSON.stringify({
      model: model || 'google/gemini-2.5-flash',
      messages: [
        { role: 'system', content: systemInstruction },
        ...messages,
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`OpenRouter request failed (${response.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  return data.choices?.[0]?.message?.content || '';
}

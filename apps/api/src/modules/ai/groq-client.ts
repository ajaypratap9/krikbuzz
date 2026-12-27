import { env } from '../../config/env.js';

interface CircuitState {
  consecutiveFailures: number;
  openUntilMs: number;
}

const background: CircuitState = {
  consecutiveFailures: 0,
  openUntilMs: 0,
};

const interactive: CircuitState = { consecutiveFailures: 0, openUntilMs: 0 };

const FAILURE_THRESHOLD = 3;
const CIRCUIT_OPEN_MS = 30_000;
const MODEL_NOT_FOUND_TTL_MS = 10 * 60_000;
const FALLBACK_MODELS = ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b'] as const;
const unavailableModels = new Map<string, number>();

export function isGroqConfigured(): boolean {
  return Boolean(
    env.GROQ_API_KEY &&
      env.GROQ_API_KEY.trim().length > 10 &&
      !env.GROQ_API_KEY.includes('your_groq_api_key'),
  );
}

export interface GroqCallOptions {
  model: string;
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  jsonMode?: boolean;
  interactive?: boolean;
}

export async function callGroqChat(opts: GroqCallOptions): Promise<string | null> {
  if (!isGroqConfigured()) {
    return null;
  }

  // Commentary timeouts must not disable fan questions.
  const circuit = opts.interactive ? interactive : background;
  if (Date.now() < circuit.openUntilMs) {
    return null;
  }

  const now = Date.now();
  const candidates = Array.from(new Set([opts.model, ...FALLBACK_MODELS])).filter(
    (model) => (unavailableModels.get(model) ?? 0) <= now,
  );
  if (candidates.length === 0) {
    candidates.push(FALLBACK_MODELS[0]);
  }

  const deadline = now + (opts.timeoutMs ?? 2500);

  for (const model of candidates) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 100) {
      recordFailure(circuit);
      return null;
    }

    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.GROQ_API_KEY}`,
        },
        body: JSON.stringify({
          model,
          temperature: opts.temperature ?? 0.2,
          max_tokens: opts.maxTokens ?? 220,
          ...(opts.jsonMode ? { response_format: { type: 'json_object' } } : {}),
          messages: [
            { role: 'system', content: opts.systemPrompt },
            { role: 'user', content: opts.userPrompt },
          ],
        }),
        signal: AbortSignal.timeout(remainingMs),
      });

      if (!response.ok) {
        let errorCode: string | undefined;
        try {
          const errBody = (await response.json()) as { error?: { code?: string } };
          errorCode = errBody.error?.code;
        } catch {
          // Ignore non-JSON error responses
        }

        if (response.status === 404 || errorCode === 'model_not_found') {
          unavailableModels.set(model, Date.now() + MODEL_NOT_FOUND_TTL_MS);
          console.warn('Groq model unavailable, trying fallback', model, response.status, errorCode ?? '');
          continue;
        }

        recordFailure(circuit);
        if (opts.interactive) {
          console.warn('Groq Ask request failed', response.status, model, errorCode ?? '');
        }
        return null;
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content?.trim() ?? null;
      if (!content) {
        recordFailure(circuit);
        return null;
      }

      circuit.consecutiveFailures = 0;
      return content;
    } catch {
      recordFailure(circuit);
      return null;
    }
  }

  recordFailure(circuit);
  return null;
}

function recordFailure(circuit: CircuitState): void {
  circuit.consecutiveFailures += 1;
  if (circuit.consecutiveFailures >= FAILURE_THRESHOLD) {
    circuit.openUntilMs = Date.now() + CIRCUIT_OPEN_MS;
  }
}

export function resetGroqCircuitForTest(): void {
  for (const circuit of [background, interactive]) {
    circuit.consecutiveFailures = 0;
    circuit.openUntilMs = 0;
  }
  unavailableModels.clear();
}

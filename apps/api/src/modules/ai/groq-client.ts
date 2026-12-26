import { env } from '../../config/env.js';

interface CircuitState {
  consecutiveFailures: number;
  openUntilMs: number;
}

const circuit: CircuitState = {
  consecutiveFailures: 0,
  openUntilMs: 0,
};

const FAILURE_THRESHOLD = 3;
const CIRCUIT_OPEN_MS = 30_000;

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
}

export async function callGroqChat(opts: GroqCallOptions): Promise<string | null> {
  if (!isGroqConfigured()) {
    return null;
  }

  if (Date.now() < circuit.openUntilMs) {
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
        model: opts.model,
        temperature: opts.temperature ?? 0.2,
        max_tokens: opts.maxTokens ?? 220,
        ...(opts.jsonMode ? { response_format: { type: 'json_object' } } : {}),
        messages: [
          { role: 'system', content: opts.systemPrompt },
          { role: 'user', content: opts.userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 2500),
    });

    if (!response.ok) {
      recordFailure();
      return null;
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content?.trim() ?? null;
    if (!content) {
      recordFailure();
      return null;
    }

    circuit.consecutiveFailures = 0;
    return content;
  } catch {
    recordFailure();
    return null;
  }
}

function recordFailure(): void {
  circuit.consecutiveFailures += 1;
  if (circuit.consecutiveFailures >= FAILURE_THRESHOLD) {
    circuit.openUntilMs = Date.now() + CIRCUIT_OPEN_MS;
  }
}

export function resetGroqCircuitForTest(): void {
  circuit.consecutiveFailures = 0;
  circuit.openUntilMs = 0;
}

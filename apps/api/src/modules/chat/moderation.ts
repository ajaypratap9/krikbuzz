import { env } from '../../config/env.js';

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
  tier: 'local-filter' | 'groq' | 'local-allow';
}

const SEVERE_PATTERNS: RegExp[] = [
  /\b(fuck(?:er|ing|ed|s)?|f[*_.-]+ck(?:er|ing|ed|s)?|motherfucker|mf|bullshit|shithead|sh[*_.-]+t|bitch(?:es)?|b[*_.-]+tch|asshole|a[*_.-]+hole|cunt|c[*_.-]+nt|dickhead|bastard|whore|slut|retard(?:ed)?|faggot|nigger|nigga|chutiya|madarchod|behenchod|bhosdike|harami|kamina|randi|gandu|laude|lode)\b/i,
  /\b(kill\s+(?:yourself|urself|u|you)|kys|go\s+die|rape\s+you|bomb\s+the\s+stadium|shoot\s+them)\b/i,
  /(https?:\/\/\S+|wa\.me\/\S+|t\.me\/\S+).*(free|crypto|betting|casino|earn\s+money|guaranteed\s+tips)/i,
];

function normalizeForAbuseCheck(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[@4]/g, 'a')
    .replace(/[0]/g, 'o')
    .replace(/[1!|]/g, 'i')
    .replace(/[3]/g, 'e')
    .replace(/[$5]/g, 's')
    .replace(/[7]/g, 't')
    .replace(/[*._-]+/g, '');
}

export function runTier1Moderation(text: string): ModerationResult {
  const rawLower = text.toLowerCase();
  const normalized = normalizeForAbuseCheck(text);

  for (const pattern of SEVERE_PATTERNS) {
    if (pattern.test(rawLower) || pattern.test(normalized)) {
      return {
        allowed: false,
        reason: 'Message blocked: abusive, hateful, or spam language is not permitted.',
        tier: 'local-filter',
      };
    }
  }

  return { allowed: true, tier: 'local-allow' };
}

export async function moderateChatMessage(text: string): Promise<ModerationResult> {
  // Tier 1 (<1ms deterministic filter)
  const tier1 = runTier1Moderation(text);
  if (!tier1.allowed) {
    return tier1;
  }

  // Tier 2 (Groq fast classifier when configured)
  if (!env.GROQ_API_KEY || env.GROQ_API_KEY.includes('your_groq_api_key')) {
    return tier1;
  }

  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.GROQ_MODEL_FAST,
        temperature: 0,
        max_tokens: 80,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'You moderate live cricket fan chat. Respond strictly as JSON {"allowed": boolean, "reason": string}. ' +
              'ALLOW passionate cricket banter and sports metaphors ("killed that ball", "deadly yorker", "bowler got destroyed", "smashed", "unlucky!"). ' +
              'BLOCK (allowed=false) personal insults, slurs, profanity, harassment, threats, sexual abuse, or betting/phishing spam.',
          },
          { role: 'user', content: text },
        ],
      }),
      signal: AbortSignal.timeout(1500),
    });

    if (!response.ok) {
      return tier1;
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) return tier1;

    const parsed = JSON.parse(content) as { allowed?: boolean; reason?: string };
    if (parsed.allowed === false) {
      return {
        allowed: false,
        reason: parsed.reason || 'Message blocked by AI moderation.',
        tier: 'groq',
      };
    }
    return { allowed: true, tier: 'groq' };
  } catch {
    // Safe timeout/network fallback to Tier-1 result
    return tier1;
  }
}

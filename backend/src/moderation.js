import { config } from './config.js';

// Fast deterministic fallback blocklist used immediately and when AI moderation times out.
const PROFANITY_PATTERNS = [
  /\b(fuck|fucking|fucker|shit|bullshit|bitch|asshole|bastard|dickhead|cunt|motherfucker|slut|whore|retard)\b/i,
  /\b(kill\s+yourself|kys|go\s+die|murder\s+you|i\s+will\s+kill|bomb\s+threat)\b/i,
  /\b(scam\s+link|free\s+crypto|bet\s+now\s+at|fix\s+the\s+match)\b/i,
  /(n+[i1!]+g+[e3]+r+|f+[a@]+g+[o0]*t+)/i,
];

// Sliding-window timestamps keyed by userId
const userMessageWindows = new Map();

/**
 * Checks per-user chat rate limit: max 5 messages per 10 seconds.
 * Returns { allowed, retryAfterSeconds }.
 */
export function checkChatRateLimit(userId) {
  const now = Date.now();
  const windowStart = now - config.chatRateLimitWindowMs;
  const previous = userMessageWindows.get(userId) || [];
  const active = previous.filter((ts) => ts > windowStart);

  if (active.length >= config.chatRateLimitMax) {
    const oldest = active[0];
    const retryMs = Math.max(1000, config.chatRateLimitWindowMs - (now - oldest));
    userMessageWindows.set(userId, active);
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil(retryMs / 1000),
    };
  }

  active.push(now);
  userMessageWindows.set(userId, active);

  // Light housekeeping to keep map small over long uptime
  if (userMessageWindows.size > 500) {
    for (const [id, timestamps] of userMessageWindows.entries()) {
      const fresh = timestamps.filter((ts) => ts > windowStart);
      if (fresh.length === 0) {
        userMessageWindows.delete(id);
      } else {
        userMessageWindows.set(id, fresh);
      }
    }
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Fast regex check for profanity, harassment, threats, or spam.
 */
export function regexModerateMessage(text) {
  const normalized = String(text || '').trim();
  for (const pattern of PROFANITY_PATTERNS) {
    if (pattern.test(normalized)) {
      return {
        safe: false,
        reason: 'Message contains abusive, hateful, or prohibited language.',
        source: 'regex',
      };
    }
  }
  return { safe: true, reason: '', source: 'regex' };
}

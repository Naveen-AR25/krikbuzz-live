import { GoogleGenAI } from '@google/genai';
import { config } from './config.js';
import { regexModerateMessage } from './moderation.js';

let cachedClient = null;
let cachedKey = '';

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY || config.geminiApiKey || '';
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedKey = apiKey;
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

function withTimeout(promise, timeoutMs, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Generates energetic 1-line commentary asynchronously after a ball is already broadcast.
 * Uses a strict 1.5s timeout so it never stalls the live feed.
 * Returns null if Gemini is unconfigured, times out, or errors.
 */
export async function generateBallCommentary(ball, matchContext) {
  const ai = getGeminiClient();
  if (!ai) return null;

  const prompt = [
    `Match: ${matchContext.title} (Innings ${ball.innings}, ${matchContext.battingTeam} vs ${matchContext.bowlingTeam})`,
    `Over ${ball.over}.${ball.ballInOver} | Score: ${ball.scorecard.runs}/${ball.scorecard.wickets} (${ball.scorecard.overs} ov, RR ${ball.scorecard.runRate})`,
    `Event: ${ball.event} | Runs: ${ball.runs} | Wicket: ${ball.isWicket} | Legal: ${ball.isLegal}`,
    `Batsman: ${ball.batsman} | Bowler: ${ball.bowler}`,
    'Write one crisp, energetic cricket commentary sentence (max 22 words). No hashtags, no quotes, no preamble.',
  ].join('\n');

  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model: config.geminiModel,
        input: prompt,
        system_instruction:
          'You are a concise, high-energy cricket radio commentator. Respond with exactly one vivid sentence grounded strictly in the provided ball data.',
        store: false,
      }),
      config.commentaryTimeoutMs,
      'Gemini commentary'
    );
    const text = interaction.output_text?.trim().replace(/^["']|["']$/g, '');
    return text || null;
  } catch {
    return null;
  }
}

/**
 * Moderates chat text using fast regex first, then Gemini JSON classification with timeout fallback.
 * Returns { safe: boolean, reason: string, source: 'regex' | 'gemini' | 'fallback' }.
 */
export async function moderateChatMessage(text) {
  const regexCheck = regexModerateMessage(text);
  if (!regexCheck.safe) {
    return regexCheck;
  }

  const ai = getGeminiClient();
  if (!ai) {
    return regexCheck;
  }

  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model: config.geminiModel,
        input: `Classify this live cricket fan chat message for toxicity, hate speech, harassment, threats, sexual abuse, or spam.\nMessage: ${JSON.stringify(text)}`,
        system_instruction:
          'You are a strict live sports chat moderator. Allow normal passionate cricket banter, cheers, and team rivalry. Block slurs, profanity, harassment, threats, personal attacks, doxxing, or spam links.',
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              safe: { type: 'boolean' },
              reason: { type: 'string' },
            },
            required: ['safe', 'reason'],
          },
        },
        store: false,
      }),
      config.moderationTimeoutMs,
      'Gemini moderation'
    );

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
    if (typeof parsed.safe === 'boolean') {
      return {
        safe: parsed.safe,
        reason: parsed.safe ? '' : (parsed.reason || 'Message flagged by moderation policy.'),
        source: 'gemini',
      };
    }
    return { safe: true, reason: '', source: 'fallback' };
  } catch {
    // Graceful fast fallback to regex verdict when Gemini times out or is unavailable
    return { safe: true, reason: '', source: 'fallback' };
  }
}

/**
 * Grounded Q&A endpoint using ONLY the stored match JSON snapshot.
 */
export async function answerMatchQuestion(question, matchDataSnapshot) {
  const ai = getGeminiClient();
  if (!ai) {
    const error = new Error(
      'GEMINI_API_KEY is not configured on the server. Add it in environment secrets to enable match Q&A.'
    );
    error.statusCode = 503;
    throw error;
  }

  const strictInstruction =
    "Answer using ONLY the provided match data JSON. Never invent or guess any number or fact. If the data cannot answer the question, explicitly refuse and say you don't have that data.";

  const prompt = `MATCH DATA JSON:\n${JSON.stringify(matchDataSnapshot)}\n\nQUESTION: ${question}`;

  const interaction = await withTimeout(
    ai.interactions.create({
      model: config.geminiModel,
      input: prompt,
      system_instruction: strictInstruction,
      store: false,
    }),
    config.askTimeoutMs,
    'Gemini ask'
  );

  const answer = interaction.output_text?.trim();
  if (!answer) {
    return "I don't have enough match data to answer that question.";
  }
  return answer;
}

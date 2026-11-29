// C-21 LLM Adapter (SDD 3.2.1, ILLM), decision D-124: turns what a consumer typed to the assistant into a small JSON
// "intent" (search filters, a question about an offer, my reservation, or not understood). It never writes the answer:
// the Assistant Service checks the intent with the shared rules and answers from the database (FR-AST-01, FR-AST-02).
// Modes like the vision adapter (D-80): "groq" (D-124, groqLlm.ts), "mock" (a plain search, to try the screen without
// a key) and "off" (the assistant is unavailable, E-AST-02). The time limit (settings row ASSISTANT) is applied by the
// Assistant Service, so every provider gets the same limit. Nothing sent here is stored (NFR-11a).
// D-127 grounded chat: `chat` sends the conversation and the tools the model may call (search offers, one offer, the
// customer's reservations); the model either asks for tools or gives its answer. The tools and every check on the
// answer live in the Assistant Chat Service; this adapter only carries the messages.
import { DEFAULT_GROQ_VISION_MODEL } from '../ai-vision/groqVision.js';
import { createGeminiLlm, createGroqLlm } from './groqLlm.js';

export interface AssistantRequest {
  /** The consumer's words, as typed (Arabic or English). */
  text: string;
}

/** D-127: one tool the model may call, described by a JSON Schema for its arguments. */
export interface ChatTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  /** The arguments as the model gave them, not yet checked. */
  arguments: unknown;
  /**
   * D-132: what the service attached to the call (Gemini's thought signature), sent back unchanged with it; the model
   * needs it to go on. Never read by the app.
   */
  extra?: unknown;
}

/** D-127: the conversation so far, oldest first. */
export type ChatTurn =
  | { role: 'user' | 'assistant'; text: string }
  | { role: 'tool_calls'; calls: ToolCall[] }
  | { role: 'tool_result'; callId: string; content: string };

export interface ChatRequest {
  system: string;
  turns: ChatTurn[];
  tools: ChatTool[];
}

/** The model's next step: call tools, or answer (text and the ids of the offers it is about, not yet checked). */
export type ChatStep =
  { kind: 'tools'; calls: ToolCall[] } | { kind: 'answer'; text: string; offerIds: unknown };

/**
 * D-131: the language model service refused for now because a per-minute limit was reached (Groq answers 429).
 * `retryAfterSeconds`: when it says to try again, or null when it did not say.
 */
export class LlmBusyError extends Error {
  constructor(readonly retryAfterSeconds: number | null) {
    super(`The language model is busy (try again in ${String(retryAfterSeconds ?? '?')} s)`);
    this.name = 'LlmBusyError';
  }
}

export interface ILLM {
  /** The model's JSON answer, not yet checked. Rejects when the service fails or is unavailable. */
  interpret(request: AssistantRequest): Promise<unknown>;
  /** D-127: the next step of a grounded chat. Rejects when the service fails or is unavailable. */
  chat?(request: ChatRequest): Promise<ChatStep>;
}

/**
 * Mock mode: every message is a search without filters, so the screen can be tried without a provider. D-127: the
 * chat searches with the customer's words as the name first, then answers with the offers found (a fixed sentence).
 */
export function createMockLlm(): ILLM {
  return {
    interpret: () => Promise.resolve({ intent: 'search' }),
    chat: ({ turns }) => {
      const last = turns[turns.length - 1];
      if (last?.role !== 'tool_result') {
        return Promise.resolve({
          kind: 'tools',
          calls: [{ id: 'mock-1', name: 'search_offers', arguments: {} }],
        });
      }
      const found = JSON.parse(last.content) as { offers?: { id: string }[] };
      const ids = (found.offers ?? []).map((offer) => offer.id);
      return Promise.resolve({
        kind: 'answer',
        text: `Mock answer: ${String(ids.length)} offers.`,
        offerIds: ids,
      });
    },
  };
}

/** Off mode: the assistant is unavailable; the consumer uses the map (E-AST-02). */
export function createOffLlm(): ILLM {
  const off = () => Promise.reject(new Error('The assistant is off (AI_ASSISTANT_MODE)'));
  return { interpret: off, chat: off };
}

let llm: ILLM | undefined;

/** D-132: Gemini's default model: its free tier allows 15 requests a minute and 500 a day (AI Studio, 2026-11-29). */
export const DEFAULT_GEMINI_TEXT_MODEL = 'gemini-3.5-flash-lite';

/** The adapter the services use, chosen once from server/.env (createLlmFromEnv). */
export function getLlm(): ILLM {
  llm ??= createLlmFromEnv(process.env);
  return llm;
}

const given = (value: string | undefined): string | undefined =>
  value === undefined || value.trim() === '' ? undefined : value.trim();

/**
 * D-132: the adapter for AI_ASSISTANT_MODE. groq with GROQ_API_KEY gives Groq (GROQ_TEXT_MODEL, by default the AI
 * draft's model); gemini with GEMINI_API_KEY gives Google Gemini (GEMINI_TEXT_MODEL, by default
 * gemini-3.5-flash-lite); mock gives the mock; a mode without its key, or anything else, is off (E-AST-02).
 */
export function createLlmFromEnv(
  env: Record<string, string | undefined>,
  fetchFn?: (url: string, init: RequestInit) => Promise<Response>,
): ILLM {
  const mode = env.AI_ASSISTANT_MODE;
  const groqKey = given(env.GROQ_API_KEY);
  if (mode === 'groq' && groqKey !== undefined) {
    return createGroqLlm({
      apiKey: groqKey,
      model: given(env.GROQ_TEXT_MODEL) ?? DEFAULT_GROQ_VISION_MODEL,
      ...(fetchFn === undefined ? {} : { fetchFn }),
    });
  }
  const geminiKey = given(env.GEMINI_API_KEY);
  if (mode === 'gemini' && geminiKey !== undefined) {
    return createGeminiLlm({
      apiKey: geminiKey,
      model: given(env.GEMINI_TEXT_MODEL) ?? DEFAULT_GEMINI_TEXT_MODEL,
      ...(fetchFn === undefined ? {} : { fetchFn }),
    });
  }
  return mode === 'mock' ? createMockLlm() : createOffLlm();
}

/** Replaces the adapter (tests, or another provider later). */
export function setLlm(replacement: ILLM): void {
  llm = replacement;
}

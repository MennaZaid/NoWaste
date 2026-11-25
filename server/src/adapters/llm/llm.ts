// C-21 LLM Adapter (SDD 3.2.1, ILLM), decision D-106: turns what a consumer typed to the assistant into a small JSON
// "intent" (search filters, a question about an offer, my reservation, or not understood). It never writes the answer:
// the Assistant Service checks the intent with the shared rules and answers from the database (FR-AST-01, FR-AST-02).
// Modes like the vision adapter (D-80): "groq" (D-106, groqLlm.ts), "mock" (a plain search, to try the screen without
// a key) and "off" (the assistant is unavailable, E-AST-02). The time limit (settings row ASSISTANT) is applied by the
// Assistant Service, so every provider gets the same limit. Nothing sent here is stored (NFR-11a).
import { DEFAULT_GROQ_VISION_MODEL } from '../ai-vision/groqVision.js';
import { createGroqLlm } from './groqLlm.js';

export interface AssistantRequest {
  /** The consumer's words, as typed (Arabic or English). */
  text: string;
}

export interface ILLM {
  /** The model's JSON answer, not yet checked. Rejects when the service fails or is unavailable. */
  interpret(request: AssistantRequest): Promise<unknown>;
}

/** Mock mode: every message is a search without filters, so the screen can be tried without a provider. */
export function createMockLlm(): ILLM {
  return { interpret: () => Promise.resolve({ intent: 'search' }) };
}

/** Off mode: the assistant is unavailable; the consumer uses the map (E-AST-02). */
export function createOffLlm(): ILLM {
  return { interpret: () => Promise.reject(new Error('The assistant is off (AI_ASSISTANT_MODE)')) };
}

let llm: ILLM | undefined;

/**
 * The adapter the services use: AI_ASSISTANT_MODE=groq with GROQ_API_KEY gives Groq; GROQ_TEXT_MODEL picks the model
 * (by default the model the AI draft uses, so no other account is needed); mock gives the mock; anything else is off.
 */
export function getLlm(): ILLM {
  llm ??= chooseLlm();
  return llm;
}

function chooseLlm(): ILLM {
  const mode = process.env.AI_ASSISTANT_MODE;
  const apiKey = process.env.GROQ_API_KEY;
  if (mode === 'groq' && apiKey !== undefined && apiKey !== '') {
    const model = process.env.GROQ_TEXT_MODEL;
    return createGroqLlm({
      apiKey,
      model: model !== undefined && model !== '' ? model : DEFAULT_GROQ_VISION_MODEL,
    });
  }
  return mode === 'mock' ? createMockLlm() : createOffLlm();
}

/** Replaces the adapter (tests, or another provider later). */
export function setLlm(replacement: ILLM): void {
  llm = replacement;
}

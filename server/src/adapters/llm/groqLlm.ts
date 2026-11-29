// C-21 LLM Adapter, Groq provider (decision D-124): the consumer's words go to a model hosted by Groq through its
// OpenAI-compatible chat API, which answers with one JSON object (the intent). The Assistant Service checks it with
// readAssistantIntent; the model never writes what the consumer reads. The key is GROQ_API_KEY in server/.env.
// D-127: `chat` uses the same API's tool calling: the model asks for tools, or calls `answer` (or writes plain text).
// D-131: a 429 (Groq's per-minute token limit on the free plan) is reported as LlmBusyError with when to try again.
// D-132: the same OpenAI-compatible requests go to Google Gemini (its OpenAI-compatible endpoint, tools included), so
// createOpenAiCompatibleLlm serves both; createGroqLlm and createGeminiLlm only give the address and the name.
import { ASSISTANT_OFFER_QUESTIONS, FOOD_CATEGORIES } from '@nowaste/shared';
import {
  LlmBusyError,
  type AssistantRequest,
  type ChatRequest,
  type ChatStep,
  type ChatTurn,
  type ILLM,
  type ToolCall,
} from './llm.js';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';

const PROMPT = `You read one message from a customer of NoWaste, an app in Egypt that sells bags of surplus food from shops and restaurants at a discount.
The message is in Arabic (often Egyptian dialect) or English. You do not answer the customer; you only say what they want.
Answer with one JSON object only. Its "intent" is one of:
"search": the customer wants to find food. Add only the values the customer said:
  foodCategory: one of ${FOOD_CATEGORIES.join(', ')};
  maxPrice: the most they will pay for a bag, in Egyptian pounds, as a number;
  radiusKm: how far they will go, in kilometres, as a number;
  pickupByTime: the latest time they can come, as "HH:MM" in 24-hour time.
"offer_question": the customer asks about an offer they were shown. Add
  about: one of ${ASSISTANT_OFFER_QUESTIONS.join(', ')} (pickup_end = when the pickup ends, bags_left = how many bags are left);
  which: the number of the offer in the list they were shown (1 = the first), only if they said which.
"my_reservation": the customer asks about their own reservation or pickup code.
"not_understood": anything else.
Never add a value the customer did not say.`;

interface GroqOptions {
  apiKey: string;
  model: string;
  fetchFn?: (url: string, init: RequestInit) => Promise<Response>;
}

interface OpenAiCompatibleOptions extends GroqOptions {
  /** The chat completions address. */
  url: string;
  /** The service's name, for the server log. */
  provider: string;
}

/** D-127: the conversation in the chat API's message format. */
function toMessages(system: string, turns: ChatTurn[]): Record<string, unknown>[] {
  return [
    { role: 'system', content: system },
    ...turns.map((turn) => {
      if (turn.role === 'tool_calls') {
        return {
          role: 'assistant',
          content: null,
          tool_calls: turn.calls.map((call) => ({
            id: call.id,
            type: 'function',
            function: { name: call.name, arguments: JSON.stringify(call.arguments ?? {}) },
            // D-132: Gemini's thought signature goes back with its call.
            ...(call.extra === undefined ? {} : { extra_content: call.extra }),
          })),
        };
      }
      if (turn.role === 'tool_result')
        return { role: 'tool', tool_call_id: turn.callId, content: turn.content };
      return { role: turn.role, content: turn.text };
    }),
  ];
}

/**
 * D-131: Groq's answer when it is not OK. 429 (a per-minute limit reached) is busy, with the seconds from the
 * retry-after header or from its message ("Please try again in 19.37s"), rounded up.
 */
async function failure(response: Response, provider: string): Promise<Error> {
  if (response.status !== 429) return new Error(`${provider} answered ${String(response.status)}`);
  const header = Number(response.headers.get('retry-after'));
  if (Number.isFinite(header) && header > 0) return new LlmBusyError(Math.ceil(header));
  const text = await response.text().catch(() => '');
  // Groq: "Please try again in 19.37s"; Gemini: "Please retry in 17.5s" and "retryDelay": "17s".
  const said =
    /(?:try again|retry) in\s+(\d+(?:\.\d+)?)\s*s/i.exec(text) ??
    /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(text);
  return new LlmBusyError(said?.[1] === undefined ? null : Math.ceil(Number(said[1])));
}

function parseArguments(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw ?? {};
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return {};
  }
}

/** D-132: Groq (https://api.groq.com). */
export function createGroqLlm(options: GroqOptions): ILLM {
  return createOpenAiCompatibleLlm({ ...options, url: GROQ_URL, provider: 'Groq' });
}

/** D-132: Google Gemini through its OpenAI-compatible endpoint. */
export function createGeminiLlm(options: GroqOptions): ILLM {
  return createOpenAiCompatibleLlm({ ...options, url: GEMINI_URL, provider: 'Gemini' });
}

/** D-132: any chat service that takes OpenAI-compatible requests with tools. */
export function createOpenAiCompatibleLlm({
  apiKey,
  model,
  url,
  provider,
  fetchFn = fetch,
}: OpenAiCompatibleOptions): ILLM {
  return {
    async chat(request: ChatRequest): Promise<ChatStep> {
      const response = await fetchFn(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          temperature: 0,
          messages: toMessages(request.system, request.turns),
          tools: request.tools.map((tool) => ({
            type: 'function',
            function: { name: tool.name, description: tool.description, parameters: tool.parameters },
          })),
          tool_choice: 'auto',
        }),
      });
      if (!response.ok) throw await failure(response, provider);
      const data = (await response.json()) as {
        choices?: {
          message?: {
            content?: unknown;
            tool_calls?: {
              id?: unknown;
              function?: { name?: unknown; arguments?: unknown };
              extra_content?: unknown;
            }[];
          };
        }[];
      };
      const message = data.choices?.[0]?.message;
      const calls: ToolCall[] = (message?.tool_calls ?? []).map((call, index) => ({
        id: typeof call.id === 'string' ? call.id : `call-${String(index)}`,
        name: typeof call.function?.name === 'string' ? call.function.name : '',
        arguments: parseArguments(call.function?.arguments),
        ...(call.extra_content === undefined ? {} : { extra: call.extra_content }),
      }));
      const answer = calls.find((call) => call.name === 'answer');
      if (answer !== undefined) {
        const args = (answer.arguments ?? {}) as { text?: unknown; offerIds?: unknown };
        return {
          kind: 'answer',
          text: typeof args.text === 'string' ? args.text : '',
          offerIds: args.offerIds ?? [],
        };
      }
      if (calls.length > 0) return { kind: 'tools', calls };
      if (typeof message?.content === 'string')
        return { kind: 'answer', text: message.content, offerIds: [] };
      throw new Error(`${provider} gave no answer`);
    },
    async interpret(request: AssistantRequest): Promise<unknown> {
      const response = await fetchFn(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: PROMPT },
            { role: 'user', content: request.text },
          ],
        }),
      });
      if (!response.ok) throw await failure(response, provider);
      const data = (await response.json()) as { choices?: { message?: { content?: unknown } }[] };
      const content = data.choices?.[0]?.message?.content;
      if (typeof content !== 'string') throw new Error(`${provider} gave no answer`);
      return JSON.parse(content) as unknown;
    },
  };
}

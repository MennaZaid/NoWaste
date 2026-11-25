// C-21 LLM Adapter, Groq provider (decision D-106): the consumer's words go to a model hosted by Groq through its
// OpenAI-compatible chat API, which answers with one JSON object (the intent). The Assistant Service checks it with
// readAssistantIntent; the model never writes what the consumer reads. The key is GROQ_API_KEY in server/.env.
import { ASSISTANT_OFFER_QUESTIONS, FOOD_CATEGORIES } from '@nowaste/shared';
import type { AssistantRequest, ILLM } from './llm.js';

const URL = 'https://api.groq.com/openai/v1/chat/completions';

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

export function createGroqLlm({ apiKey, model, fetchFn = fetch }: GroqOptions): ILLM {
  return {
    async interpret(request: AssistantRequest): Promise<unknown> {
      const response = await fetchFn(URL, {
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
      if (!response.ok) throw new Error(`Groq answered ${String(response.status)}`);
      const data = (await response.json()) as { choices?: { message?: { content?: unknown } }[] };
      const content = data.choices?.[0]?.message?.content;
      if (typeof content !== 'string') throw new Error('Groq gave no answer');
      return JSON.parse(content) as unknown;
    },
  };
}

// D-132 (US-36, US-37; Maryam, 2026-11-29): the AI service behind the assistant is chosen in server/.env, so Groq or
// Google Gemini can be used without a code change. Both take the same OpenAI-compatible chat requests (tools
// included); AI_ASSISTANT_MODE=groq uses GROQ_API_KEY and GROQ_TEXT_MODEL, AI_ASSISTANT_MODE=gemini uses
// GEMINI_API_KEY and GEMINI_TEXT_MODEL (default gemini-3.5-flash-lite, the free tier's 15 requests a minute and 500 a
// day). A mode without its key is off (E-AST-02). No real service is called: the requests are caught.
import { LlmBusyError, createLlmFromEnv, type ChatRequest } from '../src/adapters/llm/llm.js';

interface Sent {
  url: string;
  authorization: string | null;
  model: unknown;
}

function catching(reply: () => Response = () => okAnswer()) {
  const sent: Sent[] = [];
  const fetchFn = (url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    const body = JSON.parse(init.body as string) as { model?: unknown };
    sent.push({ url, authorization: headers.get('Authorization'), model: body.model });
    return Promise.resolve(reply());
  };
  return { sent, fetchFn };
}

function okAnswer(): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content: 'Hello' } }] }), { status: 200 });
}

const REQUEST: ChatRequest = { system: 'rules', turns: [{ role: 'user', text: 'hi' }], tools: [] };

describe('FR-AST-01 D-132 the AI service is chosen in server/.env', () => {
  test('FR-AST-01 D-132 gemini sends to Gemini with GEMINI_API_KEY and gemini-3.5-flash-lite by default', async () => {
    const { sent, fetchFn } = catching();
    const llm = createLlmFromEnv({ AI_ASSISTANT_MODE: 'gemini', GEMINI_API_KEY: 'gem-key' }, fetchFn);

    const step = await llm.chat?.(REQUEST);

    expect(step).toEqual({ kind: 'answer', text: 'Hello', offerIds: [] });
    expect(sent).toEqual([
      {
        url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
        authorization: 'Bearer gem-key',
        model: 'gemini-3.5-flash-lite',
      },
    ]);
  });

  test('FR-AST-01 D-132 GEMINI_TEXT_MODEL picks the Gemini model', async () => {
    const { sent, fetchFn } = catching();
    const llm = createLlmFromEnv(
      { AI_ASSISTANT_MODE: 'gemini', GEMINI_API_KEY: 'gem-key', GEMINI_TEXT_MODEL: 'gemini-3.1-flash-lite' },
      fetchFn,
    );

    await llm.chat?.(REQUEST);

    expect(sent[0]?.model).toBe('gemini-3.1-flash-lite');
  });

  test('FR-AST-01 D-132 groq still sends to Groq with GROQ_API_KEY and its default model', async () => {
    const { sent, fetchFn } = catching();
    const llm = createLlmFromEnv({ AI_ASSISTANT_MODE: 'groq', GROQ_API_KEY: 'groq-key' }, fetchFn);

    await llm.chat?.(REQUEST);

    expect(sent).toEqual([
      {
        url: 'https://api.groq.com/openai/v1/chat/completions',
        authorization: 'Bearer groq-key',
        model: 'qwen/qwen3.8-27b',
      },
    ]);
  });

  test('E-AST-02 D-132 a mode without its key, or an unknown mode, is off and calls nothing', async () => {
    const { sent, fetchFn } = catching();
    for (const env of [
      { AI_ASSISTANT_MODE: 'gemini', GROQ_API_KEY: 'groq-key' },
      { AI_ASSISTANT_MODE: 'groq', GEMINI_API_KEY: 'gem-key' },
      { AI_ASSISTANT_MODE: 'openai', GROQ_API_KEY: 'groq-key' },
      {},
    ]) {
      await expect(createLlmFromEnv(env, fetchFn).chat?.(REQUEST)).rejects.toThrow('off');
    }
    expect(sent).toEqual([]);
  });

  test("E-AST-02 D-132 Gemini's 429 is busy, with the seconds of its retryDelay", async () => {
    const { fetchFn } = catching(
      () =>
        new Response(
          JSON.stringify([
            {
              error: {
                code: 429,
                status: 'RESOURCE_EXHAUSTED',
                details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '17s' }],
              },
            },
          ]),
          { status: 429 },
        ),
    );
    const llm = createLlmFromEnv({ AI_ASSISTANT_MODE: 'gemini', GEMINI_API_KEY: 'gem-key' }, fetchFn);

    await expect(llm.chat?.(REQUEST)).rejects.toBeInstanceOf(LlmBusyError);
    await expect(llm.chat?.(REQUEST)).rejects.toMatchObject({ retryAfterSeconds: 17 });
  });

  test("FR-AST-01 D-132 the extra content of a tool call (Gemini's thought signature) is sent back unchanged", async () => {
    const bodies: { messages?: { tool_calls?: unknown[] }[] }[] = [];
    const fetchFn = (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(init.body as string) as { messages?: { tool_calls?: unknown[] }[] });
      return Promise.resolve(
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  tool_calls: [
                    {
                      id: 'c1',
                      type: 'function',
                      function: { name: 'search_offers', arguments: '{"maxPrice":30}' },
                      extra_content: { google: { thought_signature: 'sig-123' } },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        ),
      );
    };
    const llm = createLlmFromEnv({ AI_ASSISTANT_MODE: 'gemini', GEMINI_API_KEY: 'gem-key' }, fetchFn);

    const step = await llm.chat?.(REQUEST);
    if (step?.kind !== 'tools') throw new Error('expected tool calls');
    await llm.chat?.({
      ...REQUEST,
      turns: [
        ...REQUEST.turns,
        { role: 'tool_calls', calls: step.calls },
        { role: 'tool_result', callId: 'c1', content: '{"offers":[]}' },
      ],
    });

    expect(bodies[1]?.messages?.[2]?.tool_calls).toEqual([
      {
        id: 'c1',
        type: 'function',
        function: { name: 'search_offers', arguments: '{"maxPrice":30}' },
        extra_content: { google: { thought_signature: 'sig-123' } },
      },
    ]);
  });

  test('E-AST-02 D-132 a failed Gemini call names Gemini in the server log', async () => {
    const { fetchFn } = catching(() => new Response('{}', { status: 500 }));
    const llm = createLlmFromEnv({ AI_ASSISTANT_MODE: 'gemini', GEMINI_API_KEY: 'gem-key' }, fetchFn);

    await expect(llm.chat?.(REQUEST)).rejects.toThrow('Gemini answered 500');
  });
});

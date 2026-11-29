// D-124 AI assistant, typed search and questions (US-36 FR-AST-01, US-37 FR-AST-02, E-AST-01, E-AST-02, NFR-11a).
// The language model only turns the consumer's words into a small "intent"; the server checks it with the shared rules
// and answers from the database through the same services as the screens, so the results equal the map search. The
// model is replaced by a fake (setLlm), so no key or network is needed. Runs against nowaste_test.
// Also: the food-type filter of the map search (FR-RES-01, D-124), which the assistant's search needs.
import request from 'supertest';
import { readAssistantIntent, validateAssistantText, validateOfferFilters } from '@nowaste/shared';
import { createGroqLlm } from '../src/adapters/llm/groqLlm.js';
import { setLlm, type AssistantRequest } from '../src/adapters/llm/llm.js';
import { createApp } from '../src/api/app.js';
import { closePool, getPool } from '../src/data/db.js';
import { getSetting } from '../src/data/settingsRepository.js';
import { clock } from '../src/domain/clock.js';
import { createAccount, tokenFor } from './helpers/accounts.js';
import {
  deleteAllUsers,
  insertOpenReservation,
  readSettingValue,
  setBagsAvailable,
  setSettingValue,
} from './helpers/database.js';
import { SHOP, createDraft, createVendor, get, post, readyToPublish } from './helpers/listings.js';

const app = createApp();
// 12:00 in Cairo (UTC+2 in November).
const NOW = new Date('2026-11-01T10:00:00.000Z');
const realNow = clock.now;
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000).toISOString();
const HERE = { latitude: SHOP.latitude, longitude: SHOP.longitude };

let consumer: string;
let consumerId: string;
let savedAssistant: unknown;
let heard: AssistantRequest[];

/** The fake language model answers with `intent` and remembers what it was asked. */
function modelSays(intent: unknown) {
  setLlm({
    interpret: (asked) => {
      heard.push(asked);
      return Promise.resolve(intent);
    },
  });
}

beforeAll(async () => {
  await deleteAllUsers();
  savedAssistant = await readSettingValue('ASSISTANT');
});

beforeEach(async () => {
  clock.now = () => NOW;
  heard = [];
  await deleteAllUsers();
  const account = await createAccount(app, 'consumer');
  consumer = await tokenFor(app, account.email);
  consumerId = account.id;
});

afterEach(async () => {
  clock.now = realNow;
  await setSettingValue('ASSISTANT', savedAssistant);
});

afterAll(async () => {
  await deleteAllUsers();
  await closePool();
});

/** A published offer of a new vendor at the consumer's place. */
async function offer(overrides: Record<string, unknown>): Promise<string> {
  const vendor = await createVendor(app, 'formal', 'Approved', { shopName: 'Fatma Bakery' });
  const id = await createDraft(app, vendor.token, at, overrides);
  await readyToPublish(app, vendor.token, id);
  const published = await post(app, `/listings/${id}/publish`, vendor.token);
  if (published.status !== 200) throw new Error(`publish failed: ${JSON.stringify(published.body)}`);
  return id;
}

const ask = (body: Record<string, unknown>) =>
  post(app, '/assistant/messages', consumer, { ...HERE, ...body });

const idsOf = (body: unknown) => ((body as { offers?: { id: string }[] }).offers ?? []).map((o) => o.id);

describe('D-124 shared rules for the assistant', () => {
  test('FR-AST-01 D-124 a search intent keeps only the values that are valid', () => {
    expect(
      readAssistantIntent({
        intent: 'search',
        foodCategory: 'bread_and_baked_goods',
        maxPrice: '٥٠',
        radiusKm: 3,
        pickupByTime: '8:30',
      }),
    ).toEqual({
      intent: 'search',
      filters: {
        foodCategory: 'bread_and_baked_goods',
        maxPrice: 50,
        radiusKm: 3,
        pickupByTime: '08:30',
        minRating: null,
      },
    });
    expect(
      readAssistantIntent({
        intent: 'search',
        foodCategory: 'pizza',
        maxPrice: -5,
        radiusKm: 'far',
        pickupByTime: '25:00',
      }),
    ).toEqual({
      intent: 'search',
      filters: { foodCategory: null, maxPrice: null, radiusKm: null, pickupByTime: null, minRating: null },
    });
  });

  test('FR-AST-02 D-124 a question about an offer keeps a known topic and a list number', () => {
    expect(readAssistantIntent({ intent: 'offer_question', about: 'pickup_end', which: 2 })).toEqual({
      intent: 'offer_question',
      about: 'pickup_end',
      which: 2,
    });
    expect(readAssistantIntent({ intent: 'offer_question', about: 'price', which: 0 })).toEqual({
      intent: 'offer_question',
      about: 'price',
      which: null,
    });
    expect(readAssistantIntent({ intent: 'offer_question', about: 'is_it_safe' })).toEqual({
      intent: 'not_understood',
    });
  });

  test('FR-AST-02 D-124 my reservation, and anything else is not understood', () => {
    expect(readAssistantIntent({ intent: 'my_reservation' })).toEqual({ intent: 'my_reservation' });
    for (const raw of [null, 'search', [], { intent: 'order_pizza' }, { intent: 'not_understood' }]) {
      expect(readAssistantIntent(raw)).toEqual({ intent: 'not_understood' });
    }
  });

  test('FR-AST-01 D-124 the typed text must not be empty or longer than the limit', () => {
    expect(validateAssistantText('  bread near me  ', 200)).toEqual({ ok: true, value: 'bread near me' });
    expect(validateAssistantText('   ', 200)).toEqual({ ok: false });
    expect(validateAssistantText('x'.repeat(201), 200)).toEqual({ ok: false });
    expect(validateAssistantText(42, 200)).toEqual({ ok: false });
  });

  test('FR-AST-01 D-129 a search intent keeps a vendor rating of 1 to 5 whole stars only', () => {
    const minRatingOf = (minRating: unknown) => {
      const intent = readAssistantIntent({ intent: 'search', minRating });
      return intent.intent === 'search' ? intent.filters.minRating : 'not a search';
    };

    expect(minRatingOf(4)).toBe(4);
    expect(minRatingOf('٣')).toBe(3);
    for (const wrong of [0, 6, 3.5, 'good', null]) expect(minRatingOf(wrong)).toBeNull();
  });

  test('FR-TGI-02 D-129 the map filters accept a vendor rating of 1 to 5 whole stars', () => {
    const now = new Date();
    expect(validateOfferFilters({ minRating: 4 }, now)).toMatchObject({ ok: true, value: { minRating: 4 } });
    for (const minRating of [0, 6, 4.5, Number.NaN]) {
      expect(validateOfferFilters({ minRating }, now)).toEqual({ ok: false, fields: ['minRating'] });
    }
  });

  test('FR-RES-01 D-124 the map filters accept a known food category', () => {
    const now = new Date();
    expect(validateOfferFilters({ foodCategory: 'cooked_meals' }, now)).toEqual({
      ok: true,
      value: { maxPrice: null, pickupBy: null, foodCategory: 'cooked_meals', minRating: null },
    });
    expect(validateOfferFilters({ foodCategory: 'pizza' }, now)).toEqual({
      ok: false,
      fields: ['foodCategory'],
    });
  });
});

describe('FR-AST-01 D-124 the Groq language model behind ILLM', () => {
  function fakeFetch(status: number, content: unknown) {
    return jest.fn((_url: string, _init: RequestInit) =>
      Promise.resolve(
        new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
          status,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
  }

  test('FR-AST-01 D-124 sends the words with the key and model and returns the JSON answer', async () => {
    const fetchFn = fakeFetch(200, JSON.stringify({ intent: 'search', maxPrice: 50 }));
    const llm = createGroqLlm({ apiKey: 'test-key', model: 'test-model', fetchFn });

    const answer = await llm.interpret({ text: 'عيش قريب مني بأقل من ٥٠ جنيه' });

    expect(answer).toEqual({ intent: 'search', maxPrice: 50 });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer test-key');
    const body = JSON.parse(init?.body as string) as {
      model: string;
      response_format: unknown;
      messages: { content: string }[];
    };
    expect(body.model).toBe('test-model');
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.messages.at(-1)?.content).toBe('عيش قريب مني بأقل من ٥٠ جنيه');
  });

  test('E-AST-02 D-124 an error answer or text that is not JSON rejects', async () => {
    await expect(
      createGroqLlm({ apiKey: 'k', model: 'm', fetchFn: fakeFetch(429, '') }).interpret({ text: 'x' }),
    ).rejects.toThrow();
    await expect(
      createGroqLlm({ apiKey: 'k', model: 'm', fetchFn: fakeFetch(200, 'bread!') }).interpret({ text: 'x' }),
    ).rejects.toThrow();
  });
});

describe('FR-RES-01 D-124 the map search filters by food type', () => {
  test('FR-RES-01 D-124 only offers of the chosen food category are found', async () => {
    const bread = await offer({ foodCategory: 'bread_and_baked_goods', name: 'Baladi bread' });
    await offer({ foodCategory: 'cooked_meals' });

    const response = await get(
      app,
      `/listings/nearby?latitude=${String(HERE.latitude)}&longitude=${String(HERE.longitude)}&foodCategory=bread_and_baked_goods`,
      consumer,
    );

    expect(response.status).toBe(200);
    expect(idsOf(response.body)).toEqual([bread]);
  });

  test('FR-RES-01 D-124 an unknown food category is refused', async () => {
    const response = await get(
      app,
      `/listings/nearby?latitude=${String(HERE.latitude)}&longitude=${String(HERE.longitude)}&foodCategory=pizza`,
      consumer,
    );

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'invalid_search', fields: ['foodCategory'] });
  });
});

describe('FR-AST-01 D-124 typed search gives the same results as the map', () => {
  test('FR-AST-01 D-124 "bread under 50" returns what the map returns for the same filters', async () => {
    const cheapBread = await offer({
      foodCategory: 'bread_and_baked_goods',
      name: 'Baladi bread',
      price: 30,
    });
    await offer({ foodCategory: 'bread_and_baked_goods', name: 'Cake', originalValue: 200, price: 80 });
    await offer({ foodCategory: 'cooked_meals', price: 30 });
    modelSays({ intent: 'search', foodCategory: 'bread_and_baked_goods', maxPrice: 50 });

    const response = await ask({ text: 'bread near me for under 50 pounds' });
    const map = await get(
      app,
      `/listings/nearby?latitude=${String(HERE.latitude)}&longitude=${String(HERE.longitude)}&foodCategory=bread_and_baked_goods&maxPrice=50`,
      consumer,
    );

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      kind: 'results',
      filters: { foodCategory: 'bread_and_baked_goods', maxPrice: 50, pickupBy: null, radiusKm: 10 },
    });
    expect(idsOf(response.body)).toEqual([cheapBread]);
    expect(idsOf(response.body)).toEqual(idsOf(map.body));
    expect(heard).toEqual([{ text: 'bread near me for under 50 pounds' }]);
  });

  test('FR-AST-01 D-124 values the model got wrong are dropped, so the search is not narrowed by them', async () => {
    const first = await offer({ foodCategory: 'cooked_meals' });
    const second = await offer({ foodCategory: 'bread_and_baked_goods', name: 'Baladi bread' });
    modelSays({ intent: 'search', foodCategory: 'pizza', maxPrice: -5, radiusKm: 500 });

    const response = await ask({ text: 'pizza for minus 5 pounds 500 km away' });

    expect(response.body).toMatchObject({
      kind: 'results',
      filters: { foodCategory: null, maxPrice: null, pickupBy: null, radiusKm: 10 },
    });
    expect(idsOf(response.body).sort()).toEqual([first, second].sort());
  });

  test('FR-AST-01 D-124 a distance the consumer says is used when it is within the FR-RES-01 range', async () => {
    modelSays({ intent: 'search', radiusKm: 3 });

    const response = await ask({ text: 'food within 3 km' });

    expect(response.body).toMatchObject({ kind: 'results', filters: { radiusKm: 3 } });
  });

  test('FR-AST-01 D-124 "pick up by 1 pm" is today at 13:00 Cairo time; a time already passed is dropped', async () => {
    // The listing helper starts the pickup at 12:10 Cairo time.
    const id = await offer({ foodCategory: 'cooked_meals' });
    modelSays({ intent: 'search', pickupByTime: '13:00' });
    const byOne = await ask({ text: 'food I can pick up by 1 pm' });
    modelSays({ intent: 'search', pickupByTime: '12:05' });
    const byFive = await ask({ text: 'food by 12:05' });
    modelSays({ intent: 'search', pickupByTime: '11:00' });
    const passed = await ask({ text: 'food by 11' });

    expect(byOne.body).toMatchObject({ filters: { pickupBy: '2026-11-01T11:00:00.000Z' } });
    expect(idsOf(byOne.body)).toEqual([id]);
    expect(idsOf(byFive.body)).toEqual([]);
    expect(passed.body).toMatchObject({ filters: { pickupBy: null } });
    expect(idsOf(passed.body)).toEqual([id]);
  });

  test('NFR-11a D-124 a search through the assistant stores nothing (the words and the location are not kept)', async () => {
    await offer({ foodCategory: 'cooked_meals' });
    const before = await rowCounts();
    modelSays({ intent: 'search' });

    await ask({ text: 'koshari near Tahrir please' });

    expect(await rowCounts()).toEqual(before);
  });
});

/** The number of rows in every table of the database. */
async function rowCounts(): Promise<Record<string, number>> {
  const tables = await getPool().query<{ name: string }>(
    `SELECT table_name AS name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> 'spatial_ref_sys'
     ORDER BY table_name`,
  );
  const counts: Record<string, number> = {};
  for (const { name } of tables.rows) {
    const result = await getPool().query<{ n: number }>(`SELECT count(*)::int AS n FROM "${name}"`);
    counts[name] = result.rows[0]?.n ?? 0;
  }
  return counts;
}

describe('FR-AST-02 D-124 questions about the offers shown and my reservations', () => {
  test('FR-AST-02 D-124 a question about "the second one" answers from that offer', async () => {
    const first = await offer({ foodCategory: 'cooked_meals', price: 40 });
    const second = await offer({ foodCategory: 'cooked_meals', name: 'Molokhia', price: 25 });
    modelSays({ intent: 'offer_question', about: 'price', which: 2 });

    const response = await ask({ text: 'how much is the second one?', recentOfferIds: [first, second] });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ kind: 'answer', about: 'price', offer: { id: second, price: 25 } });
  });

  test('FR-AST-02 D-124 with one offer shown, the question is about that offer', async () => {
    const only = await offer({ foodCategory: 'cooked_meals' });
    modelSays({ intent: 'offer_question', about: 'pickup_end' });

    const response = await ask({ text: 'when does pickup end?', recentOfferIds: [only] });

    expect(response.body).toMatchObject({
      kind: 'answer',
      about: 'pickup_end',
      offer: { id: only, pickupEnd: expect.any(String) as unknown },
    });
  });

  test('E-AST-01 D-124 with several offers shown and none named, the consumer is asked to choose', async () => {
    const first = await offer({ foodCategory: 'cooked_meals' });
    const second = await offer({ foodCategory: 'cooked_meals', name: 'Molokhia' });
    modelSays({ intent: 'offer_question', about: 'bags_left' });

    const response = await ask({ text: 'how many bags are left?', recentOfferIds: [first, second] });

    expect(response.body).toMatchObject({ kind: 'choose', about: 'bags_left' });
    expect(idsOf(response.body)).toEqual([first, second]);
  });

  test('FR-AST-02 D-124 a question before any offer was shown asks the consumer to search first', async () => {
    modelSays({ intent: 'offer_question', about: 'price' });

    const response = await ask({ text: 'how much is it?' });

    expect(response.body).toEqual({ kind: 'needs_offer' });
  });

  test('FR-AST-02 D-124 an offer that is no longer available says so', async () => {
    // D-122: a sold-out offer is still shown, so "no longer available" is an offer whose pickup has ended (Closed).
    const id = await offer({ foodCategory: 'cooked_meals' });
    await getPool().query("UPDATE listings SET status = 'Closed' WHERE id = $1", [id]);
    modelSays({ intent: 'offer_question', about: 'price' });

    const response = await ask({ text: 'how much is it?', recentOfferIds: [id] });

    expect(response.body).toEqual({ kind: 'offer_gone' });
  });

  test('FR-AST-02 D-124 D-122 a sold-out offer is answered like the map shows it: no bags left', async () => {
    const id = await offer({ foodCategory: 'cooked_meals' });
    // D-125: sold out to customers, one of whom could still free a bag.
    await setBagsAvailable(id, 0);
    await insertOpenReservation(id, consumerId);
    modelSays({ intent: 'offer_question', about: 'bags_left' });

    const response = await ask({ text: 'how many bags are left?', recentOfferIds: [id] });

    expect(response.body).toMatchObject({
      kind: 'answer',
      about: 'bags_left',
      offer: { id, bagsAvailable: 0 },
    });
  });

  test('FR-AST-02 D-124 D-125 an offer no bag can come back to (sold out, nobody to free one) is no longer available', async () => {
    const id = await offer({ foodCategory: 'cooked_meals' });
    await setBagsAvailable(id, 0);
    modelSays({ intent: 'offer_question', about: 'bags_left' });

    const response = await ask({ text: 'how many bags are left?', recentOfferIds: [id] });

    expect(response.body).toEqual({ kind: 'offer_gone' });
  });

  test('FR-AST-01 D-124 D-122 a sold-out offer is in the results after the others, as on the map', async () => {
    const soldOut = await offer({ foodCategory: 'cooked_meals', name: 'Koshari' });
    const withBags = await offer({ foodCategory: 'cooked_meals', name: 'Molokhia' });
    await setBagsAvailable(soldOut, 0);
    await insertOpenReservation(soldOut, consumerId);
    modelSays({ intent: 'search', foodCategory: 'cooked_meals' });

    const response = await ask({ text: 'cooked food' });
    const map = await get(
      app,
      `/listings/nearby?latitude=${String(HERE.latitude)}&longitude=${String(HERE.longitude)}&foodCategory=cooked_meals`,
      consumer,
    );

    expect(idsOf(response.body)).toEqual([withBags, soldOut]);
    expect(idsOf(response.body)).toEqual(idsOf(map.body));
  });

  test('FR-AST-02 D-124 "my pickup code" returns the consumer\'s active reservations', async () => {
    const id = await offer({ foodCategory: 'cooked_meals' });
    const reserved = await post(app, '/reservations', consumer, {
      listingId: id,
      method: 'no-card',
      slotStart: at(10),
    });
    expect(reserved.status).toBe(201);
    modelSays({ intent: 'my_reservation' });

    const response = await ask({ text: 'what is my pickup code?' });

    expect(response.body).toMatchObject({
      kind: 'reservations',
      reservations: [{ id: (reserved.body as { id: string }).id, listing: { id } }],
    });
  });

  test('FR-AST-02 D-124 something the model did not understand asks the consumer to rephrase', async () => {
    modelSays({ intent: 'not_understood' });
    const unclear = await ask({ text: 'tell me a joke' });
    modelSays('not even an object');
    const garbage = await ask({ text: 'hmm' });

    expect(unclear.body).toEqual({ kind: 'not_understood' });
    expect(garbage.body).toEqual({ kind: 'not_understood' });
  });
});

describe('E-AST-02 D-124 errors', () => {
  test('E-AST-02 D-124 when the language model fails, 503 E-AST-02 (the map still works)', async () => {
    setLlm({ interpret: () => Promise.reject(new Error('down')) });

    const response = await ask({ text: 'bread near me' });

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ error: 'E-AST-02' });
  });

  test('E-AST-02 D-124 when the model takes longer than the ASSISTANT time limit, 503 E-AST-02', async () => {
    await setSettingValue('ASSISTANT', { time_limit_seconds: 0.05, max_text_length: 200 });
    setLlm({
      interpret: () =>
        new Promise((resolve) => {
          setTimeout(() => {
            resolve({ intent: 'search' });
          }, 300);
        }),
    });

    const response = await ask({ text: 'bread near me' });

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ error: 'E-AST-02' });
  });

  test('FR-AST-01 D-124 empty or too long text is refused before the model is asked', async () => {
    modelSays({ intent: 'search' });

    const empty = await ask({ text: '  ' });
    const long = await ask({ text: 'x'.repeat(201) });

    expect(empty.status).toBe(400);
    expect(empty.body).toEqual({ error: 'invalid_input', fields: ['text'] });
    expect(long.body).toEqual({ error: 'invalid_input', fields: ['text'] });
    expect(heard).toEqual([]);
  });

  test('FR-AST-01 D-124 settings row ASSISTANT holds the time limit and the text length', async () => {
    const row = await getSetting('ASSISTANT');

    expect(row?.value).toEqual({ time_limit_seconds: 8, max_text_length: 200 });
    expect(row?.source).toContain('D-124');
  });

  test('NFR-09c D-124 only consumers may use the assistant', async () => {
    const vendor = await createVendor(app);
    modelSays({ intent: 'search' });

    const response = await request(app)
      .post('/assistant/messages')
      .set('Authorization', `Bearer ${vendor.token}`)
      .send({ text: 'bread', ...HERE });

    expect(response.status).toBe(403);
  });
});

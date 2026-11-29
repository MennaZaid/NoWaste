// C-17 Assistant Service, grounded chat (decision D-127; US-36 FR-AST-01, US-37 FR-AST-02). The consumer chats in
// Arabic or English; the language model (ILLM.chat) answers in its own words but may only use NoWaste's data, which it
// gets by calling three tools that use the same services as the screens:
//   search_offers  - the map search (IFeed nearbyOffers) with the D-124 shared checks on the filters, plus the name;
//   get_offer      - one offer a consumer can still buy, with live price, bags and pickup times;
//   my_reservations- the consumer's own active reservations (and their pickup codes when shown on the app).
// Checks on the answer before the consumer sees it: only offers a tool returned (or that were on the consumer's
// screen) become cards, with the database's own values; food is never worded as safe (NFR-05: the answer is replaced
// by a fixed text); the reply is cut to the settings length. The app labels the text as an AI answer (NFR-05a).
// Nothing is stored: the app sends the conversation each time (NFR-11a). All limits come from the settings row
// ASSISTANT-CHAT (and the typed length from ASSISTANT); a failure, a slow answer or too many tool rounds is E-AST-02.
// D-130: the cards keep to the customer's limits: a price limit written in the last message ("under 30", "أقل من ٣٠")
// and the filters of the model's own search (price, food type, rating, pickup time); a dearer or other offer the model
// names gets no card. The model is told the price limit and how to answer lists, follow-ups and unclear requests.
// D-131 (Groq's free plan: about 7,000 input tokens a minute): each request is smaller (the nearby offers from the
// settings, short facts and rules); when the service is busy the chat waits and asks once more if that fits in the
// time limit, otherwise it answers 503 E-AST-02 with reason "busy" and when to try again; the reason is logged.
import {
  FOOD_CATEGORIES,
  answerInLanguage,
  messageLanguage,
  readAssistantIntent,
  validateAssistantText,
} from '@nowaste/shared';
import {
  LlmBusyError,
  getLlm,
  type ChatRequest,
  type ChatStep,
  type ChatTool,
  type ChatTurn,
  type ToolCall,
} from '../../adapters/llm/llm.js';
import { getSetting } from '../../data/settingsRepository.js';
import { clock } from '../../domain/clock.js';
import { SrsError } from '../../domain/errors.js';
import { priceLimitIn } from '../../domain/priceLimit.js';
import { myReservations, type ReservationView } from '../reservation/reservationService.js';
import type { OfferView } from '../routing-feed/feedService.js';
import { localTimeZone, offerIfVisible, search } from './assistantService.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The most offers from the consumer's screen given to the model, and the most cards in one answer. */
const MAX_SHOWN = 10;
const MAX_CARDS = 5;

/** NFR-05: wording food as safe (English or Arabic); such an answer is never shown. */
const SAFE_WORDING = [/\b(un)?safe(ly|ty)?\b/i, /آمن|آمنة|بأمان|أمان|سليم/];

export type ChatReply =
  /** `language`: the language the answer was asked in (and checked). */
  | { kind: 'answer'; text: string; language: 'ar' | 'en'; offers: OfferView[] }
  /** NFR-05: the model's words were not shown; the app says so with a fixed text. */
  | { kind: 'filtered'; offers: OfferView[] }
  /** The model gave no words; the app asks the consumer to say it another way. */
  | { kind: 'not_understood'; offers: OfferView[] };

interface ChatRule {
  timeLimitSeconds: number;
  maxHistory: number;
  maxToolCalls: number;
  maxReplyLength: number;
  maxTextLength: number;
  /** D-131: the offers near the customer given to the model before it is asked (the map's first ones). */
  maxNearbyOffers: number;
}

async function chatRule(): Promise<ChatRule> {
  const chat = (await getSetting('ASSISTANT-CHAT'))?.value as Record<string, unknown> | null | undefined;
  const typed = (await getSetting('ASSISTANT'))?.value as Record<string, unknown> | null | undefined;
  const rule = {
    timeLimitSeconds: chat?.time_limit_seconds,
    maxHistory: chat?.max_history,
    maxToolCalls: chat?.max_tool_calls,
    maxReplyLength: chat?.max_reply_length,
    maxTextLength: typed?.max_text_length,
    maxNearbyOffers: chat?.max_nearby_offers,
  };
  if (!Object.values(rule).every((value) => typeof value === 'number' && value > 0)) {
    throw new Error('Settings rows ASSISTANT-CHAT or ASSISTANT are missing or invalid');
  }
  return rule as ChatRule;
}

const TOOLS: ChatTool[] = [
  {
    name: 'search_offers',
    description: 'Find offers near the customer, like the map. Give only values the customer said.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Part of the food name.' },
        foodCategory: { type: 'string', enum: [...FOOD_CATEGORIES] },
        maxPrice: { type: 'number', description: 'EGP per bag.' },
        radiusKm: { type: 'number' },
        pickupByTime: { type: 'string', description: 'Latest pickup today, HH:MM.' },
        minRating: { type: 'integer', minimum: 1, maximum: 5, description: 'Minimum shop stars.' },
      },
    },
  },
  {
    name: 'get_offer',
    description: 'Live details of one offer.',
    parameters: {
      type: 'object',
      properties: { offerId: { type: 'string' } },
      required: ['offerId'],
    },
  },
  {
    name: 'my_reservations',
    description: "The customer's active reservations and pickup codes.",
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'answer',
    description: 'Your answer to the customer. Call it last.',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        offerIds: { type: 'array', items: { type: 'string' }, description: 'Ids of the offers you mention.' },
      },
      required: ['text'],
    },
  },
];

/** D-127 (NFR-06): the answer's language is the customer's message language, said plainly to the model. */
const LANGUAGE_RULE = {
  en: 'Answer in English only, friendly and plain, even if earlier messages were in Arabic: at most 3 short sentences, or one short line per offer when you list offers (at most 5).',
  ar: 'Answer in Arabic only (Egyptian Arabic is fine), friendly and plain, even if earlier messages were in English: at most 3 short sentences, or one short line per offer when you list offers (at most 5). Keep shop and food names as they are written.',
} as const;

/** D-127: asked once when the answer came in the other language. */
const REWRITE = {
  en: 'Write that answer again in English only.',
  ar: 'اكتب الإجابة نفسها بالعربي فقط.',
} as const;

function systemText(
  now: string,
  shown: OfferFacts[],
  nearby: OfferFacts[],
  language: 'ar' | 'en',
  priceLimit: number | null,
): string {
  return [
    'You are the NoWaste assistant (Egypt; discounted bags of surplus food from shops).',
    LANGUAGE_RULE[language],
    "Only help with NoWaste food offers and the customer's reservations; otherwise say so briefly.",
    'Use only facts from the offers below or the tools; never invent offers, shops, prices, times, bags or codes.',
    'Use the nearby offers below to find, compare or pick the cheapest. Call search_offers when the customer gives a price, food type, rating, pickup time or distance (only its results match; never call an offer over the limit a match), get_offer before saying bags left, my_reservations for their reservations and codes.',
    'Write exact offer names and put the ids of every offer you mention in offerIds. If nothing matches, say so; you may name the closest offer and how it differs.',
    'Lists: one line per offer: name, price EGP, shop, pickup end. Comparisons: say the difference. Totals: price times bags. 0 bags left = sold out.',
    'Follow-ups refer to offers already talked about or on screen. If unclear, ask one short question. To greetings, answer briefly with what you can do.',
    'Never say or suggest food is safe, healthy or fine to eat.',
    'shopRating = average stars other customers gave the shop (same on all its offers; null = none yet); only their opinion, never proof the food is good.',
    'You cannot reserve or pay; the customer taps the offer card under your answer.',
    `Times are Cairo time, 24-hour. It is now ${now}.`,
    'When done, call the answer tool.',
    nearby.length === 0
      ? 'No offers near the customer right now.'
      : `Offers near the customer now (most urgent first, then nearest): ${JSON.stringify(nearby)}`,
    shown.length === 0
      ? 'No offers are on the customer’s screen yet.'
      : `Offers on the customer's screen, numbered: ${JSON.stringify(shown.map((offer, index) => ({ number: index + 1, ...offer })))}`,
    // D-130: said last, so the model sees it next to the question.
    ...(priceLimit === null
      ? []
      : [
          `The customer asks for at most ${String(priceLimit)} EGP a bag: call search_offers with maxPrice ${String(priceLimit)}; only offers at ${String(priceLimit)} EGP or less match.`,
        ]),
  ].join('\n');
}

/** D-130: the filters of a search the model made, which the cards must keep to. */
interface SearchLimits {
  maxPrice: number | null;
  foodCategory: string | null;
  minRating: number | null;
  /** ISO time: offers whose pickup starts by then. */
  pickupBy: string | null;
}

/** D-130: whether an offer keeps to the price limit in the message and to the model's last filtered search. */
function withinLimits(offer: OfferView, priceLimit: number | null, searched: SearchLimits | null): boolean {
  if (priceLimit !== null && offer.price > priceLimit) return false;
  if (searched === null) return true;
  if (searched.maxPrice !== null && offer.price > searched.maxPrice) return false;
  if (searched.foodCategory !== null && offer.foodCategory !== searched.foodCategory) return false;
  if (searched.minRating !== null && (offer.vendorRating?.average ?? 0) < searched.minRating) return false;
  return searched.pickupBy === null || Date.parse(offer.pickupStart) <= Date.parse(searched.pickupBy);
}

/** D-127: words of an offer name too common to point at one offer. */
const COMMON_WORDS = new Set([
  'with',
  'and',
  'the',
  'fresh',
  'bag',
  'bags',
  'box',
  'offer',
  'from',
  'for',
  'mix',
]);

/**
 * D-127: where in the answer an offer is named (its full name, or a distinctive word of it, in any case), or -1, so
 * an offer the model wrote about without giving its id still gets its card.
 */
function mentionAt(text: string, offer: OfferView): number {
  const lower = text.toLowerCase();
  const names = [offer.nameEn, offer.nameAr].filter(
    (name): name is string => name !== null && name.trim() !== '',
  );
  for (const name of names) {
    const at = lower.indexOf(name.toLowerCase());
    if (at >= 0) return at;
  }
  const words = names.flatMap((name) => name.toLowerCase().split(/[^\p{L}\p{N}]+/u));
  const positions = words
    .filter((word) => Array.from(word).length >= 4 && !COMMON_WORDS.has(word))
    .map((word) => lower.indexOf(word))
    .filter((at) => at >= 0);
  return positions.length === 0 ? -1 : Math.min(...positions);
}

/**
 * D-127: the cards under an answer: the offers the model named by id or by name, in the order they are named; only
 * offers the model was given (nearby, on the screen, or from a tool), with the database's values.
 */
function cardsFor(
  text: string,
  offerIds: unknown,
  seen: Map<string, OfferView>,
  allowed: (offer: OfferView) => boolean,
): OfferView[] {
  const byId = new Set(
    Array.isArray(offerIds)
      ? offerIds.filter((id): id is string => typeof id === 'string' && seen.has(id))
      : [],
  );
  const named = [...seen.values()]
    .map((offer) => ({ offer, at: mentionAt(text, offer) }))
    .filter(({ offer, at }) => (at >= 0 || byId.has(offer.id)) && allowed(offer))
    .sort((a, b) => (a.at < 0 ? Infinity : a.at) - (b.at < 0 ? Infinity : b.at));
  return named.map(({ offer }) => offer).slice(0, MAX_CARDS);
}

/** What the model is told about an offer: the database's values, times in Cairo time. */
interface OfferFacts {
  id: string;
  name: string;
  shop: string;
  /** D-131: only when the branch is not named like the shop. */
  branch?: string;
  foodCategory: string;
  price: number;
  originalValue: number | null;
  bagsLeft: number;
  /** D-131: only when pickup ends on another day than today. */
  pickupDate?: string;
  pickupStart: string;
  pickupEnd: string;
  distanceKm: number | null;
  /** D-129: the shop's average stars from customers and how many rated it; null before the first rating. */
  shopRating: { averageStars: number; ratings: number } | null;
}

function clockText(iso: string, timeZone: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    time: `${part('hour')}:${part('minute')}`,
  };
}

function factsOf(offer: OfferView, timeZone: string): OfferFacts {
  const end = clockText(offer.pickupEnd, timeZone);
  const today = clockText(clock.now().toISOString(), timeZone).date;
  return {
    id: offer.id,
    name: offer.nameEn ?? offer.nameAr ?? offer.foodType ?? '',
    shop: offer.place.shopName,
    ...(offer.place.branchName === offer.place.shopName ? {} : { branch: offer.place.branchName }),
    foodCategory: offer.foodCategory,
    price: offer.price,
    originalValue: offer.originalValue,
    bagsLeft: offer.bagsAvailable,
    ...(end.date === today ? {} : { pickupDate: end.date }),
    pickupStart: clockText(offer.pickupStart, timeZone).time,
    pickupEnd: end.time,
    distanceKm: offer.distanceMeters === null ? null : Math.round(offer.distanceMeters / 100) / 10,
    // D-129: the numbers only; review texts are written by customers and never given to the model.
    shopRating:
      offer.vendorRating === null
        ? null
        : { averageStars: offer.vendorRating.average, ratings: offer.vendorRating.count },
  };
}

function reservationFacts(reservation: ReservationView, timeZone: string) {
  const listing = reservation.listing;
  return {
    offerId: listing.id,
    name: listing.nameEn ?? listing.nameAr ?? '',
    shop: listing.shopName,
    address: listing.address,
    status: reservation.status,
    method: reservation.method,
    pickupStart: clockText(listing.pickupStart, timeZone).time,
    pickupEnd: clockText(listing.pickupEnd, timeZone).time,
    slotStart: reservation.slotStart === null ? null : clockText(reservation.slotStart, timeZone).time,
    pickupCode: reservation.pickupCode ?? 'shown in the app when the pickup slot starts',
  };
}

/** The conversation as sent by the app, checked and cut to the settings length; undefined when it is not valid. */
function readHistory(raw: unknown, rule: ChatRule): ChatTurn[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const turns: ChatTurn[] = [];
  for (const item of raw as unknown[]) {
    const message = item as { role?: unknown; text?: unknown } | null;
    if (message === null || typeof message !== 'object') return undefined;
    const max = message.role === 'user' ? rule.maxTextLength : rule.maxReplyLength;
    const text = validateAssistantText(message.text, max);
    if ((message.role !== 'user' && message.role !== 'assistant') || !text.ok) return undefined;
    turns.push({ role: message.role, text: text.value });
  }
  if (turns[turns.length - 1]?.role !== 'user') return undefined;
  return turns.slice(-rule.maxHistory);
}

/** Runs one tool call; every offer it returns is remembered as one the answer may show. */
async function runTool(
  call: ToolCall,
  context: {
    consumerId: string;
    where: { latitude: unknown; longitude: unknown };
    timeZone: string;
    seen: Map<string, OfferView>;
    /** D-130: the filters of the model's last search that had any; the cards keep to them. */
    searched: SearchLimits | null;
  },
): Promise<unknown> {
  const args = (
    typeof call.arguments === 'object' && call.arguments !== null ? call.arguments : {}
  ) as Record<string, unknown>;
  if (call.name === 'search_offers') {
    // The D-124 shared checks keep only valid filters; a wrong value is dropped, not passed on.
    const intent = readAssistantIntent({ ...args, intent: 'search' });
    const filters =
      intent.intent === 'search'
        ? intent.filters
        : { foodCategory: null, maxPrice: null, radiusKm: null, pickupByTime: null, minRating: null };
    const name =
      typeof args.name === 'string' && args.name.trim() !== '' ? args.name.trim().slice(0, 80) : undefined;
    const result = await search(filters, context.where, name);
    const offers = result.offers.slice(0, MAX_SHOWN);
    for (const offer of offers) context.seen.set(offer.id, offer);
    if (
      filters.maxPrice !== null ||
      filters.foodCategory !== null ||
      filters.minRating !== null ||
      result.filters.pickupBy !== null
    ) {
      context.searched = {
        maxPrice: filters.maxPrice,
        foodCategory: filters.foodCategory,
        minRating: filters.minRating,
        pickupBy: result.filters.pickupBy,
      };
    }
    return {
      offers: offers.map((offer) => factsOf(offer, context.timeZone)),
      radiusKm: result.filters.radiusKm,
    };
  }
  if (call.name === 'get_offer') {
    const id = typeof args.offerId === 'string' && UUID.test(args.offerId) ? args.offerId : undefined;
    const offer = id === undefined ? undefined : await offerIfVisible(id);
    if (offer === undefined) return { gone: true };
    context.seen.set(offer.id, offer);
    return { offer: factsOf(offer, context.timeZone) };
  }
  if (call.name === 'my_reservations') {
    const { reservations } = await myReservations(context.consumerId, 'active');
    return {
      reservations: reservations.map((reservation) => reservationFacts(reservation, context.timeZone)),
    };
  }
  return { error: 'unknown tool' };
}

/** POST /assistant/chat {messages: [{role, text}], latitude, longitude, shownOfferIds?} (consumers only). */
export async function chatWithAssistant(
  consumerId: string,
  body: Record<string, unknown>,
): Promise<ChatReply> {
  const rule = await chatRule();
  const history = readHistory(body.messages, rule);
  if (history === undefined) throw new SrsError(400, { error: 'invalid_input', fields: ['messages'] });
  const llm = getLlm();
  if (llm.chat === undefined) throw new SrsError(503, { error: 'E-AST-02' });
  const callModel = llm.chat.bind(llm);
  const deadline = Date.now() + rule.timeLimitSeconds * 1000;
  let askedAgain = false;
  /**
   * D-131: one model call; when the service is busy, waits and asks once more if the wait leaves at least half of the
   * time still left; otherwise 503 E-AST-02 "busy" with when to try again.
   */
  const chatStep = async (request: ChatRequest): Promise<ChatStep> => {
    try {
      return await callModel(request);
    } catch (error) {
      if (!(error instanceof LlmBusyError)) throw error;
      const waitMs = (error.retryAfterSeconds ?? 1) * 1000;
      if (askedAgain || waitMs > (deadline - Date.now()) / 2) {
        console.error(`assistant chat: ${error.message}`);
        throw new SrsError(503, {
          error: 'E-AST-02',
          reason: 'busy',
          retryAfterSeconds: Math.ceil(error.retryAfterSeconds ?? 1),
        });
      }
      askedAgain = true;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      return chatStep(request);
    }
  };

  const timeZone = await localTimeZone();
  const seen = new Map<string, OfferView>();
  const shownIds = Array.isArray(body.shownOfferIds)
    ? body.shownOfferIds
        .filter((id): id is string => typeof id === 'string' && UUID.test(id))
        .slice(0, MAX_SHOWN)
    : [];
  const shown: OfferFacts[] = [];
  for (const id of shownIds) {
    const offer = await offerIfVisible(id);
    if (offer === undefined) continue;
    seen.set(offer.id, offer);
    shown.push(factsOf(offer, timeZone));
  }
  const now = clockText(clock.now().toISOString(), timeZone);
  const lastMessage = history[history.length - 1];
  const lastText = lastMessage?.role === 'user' ? lastMessage.text : '';
  const language = messageLanguage(lastText);
  // D-130: a price limit in the customer's last message ("under 30"); earlier limits do not carry over.
  const priceLimit = priceLimitIn(lastText);
  // The offers near the customer, as on the map, so the model can answer "the cheapest" or compare without a search.
  const where = { latitude: body.latitude, longitude: body.longitude };
  let nearby: OfferView[] = [];
  try {
    nearby = (
      await search(
        { foodCategory: null, maxPrice: null, radiusKm: null, pickupByTime: null, minRating: null },
        where,
      )
    ).offers.slice(0, rule.maxNearbyOffers);
  } catch (error) {
    // No valid location: the model still has the tools (search_offers will say why).
    if (!(error instanceof SrsError)) throw error;
  }
  for (const offer of nearby) seen.set(offer.id, offer);
  const system = systemText(
    `${now.date} ${now.time}`,
    shown,
    nearby.map((offer) => factsOf(offer, timeZone)),
    language,
    priceLimit,
  );
  const context = { consumerId, where, timeZone, seen, searched: null as SearchLimits | null };

  const conversation = async () => {
    const turns = [...history];
    for (let round = 0; round <= rule.maxToolCalls; round += 1) {
      const step = await chatStep({ system, turns, tools: TOOLS });
      if (step.kind === 'answer') {
        // NFR-06: an answer in the other language is asked again once; the second answer is taken as it is.
        const said = typeof step.text === 'string' ? step.text.trim() : '';
        if (said === '' || answerInLanguage(said, language)) return step;
        const again = await chatStep({
          system,
          turns: [...turns, { role: 'assistant', text: said }, { role: 'user', text: REWRITE[language] }],
          tools: TOOLS,
        });
        if (again.kind !== 'answer') return step;
        // The cards stay those of the first answer when the rewrite names none.
        const named = Array.isArray(again.offerIds) && again.offerIds.length > 0;
        return { ...again, offerIds: named ? again.offerIds : step.offerIds };
      }
      if (round === rule.maxToolCalls) break;
      turns.push({ role: 'tool_calls', calls: step.calls });
      for (const call of step.calls) {
        turns.push({
          role: 'tool_result',
          callId: call.id,
          content: JSON.stringify(await runTool(call, context)),
        });
      }
    }
    throw new Error('Too many tool rounds (ASSISTANT-CHAT max_tool_calls)');
  };

  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error('Assistant chat time limit (ASSISTANT-CHAT)'));
    }, rule.timeLimitSeconds * 1000);
  });
  let final: { text: string; offerIds: unknown };
  try {
    final = await Promise.race([conversation(), timeout]);
  } catch (error) {
    if (error instanceof SrsError) throw error;
    // D-131: the reason is written in the server's log (never the customer's words).
    console.error(`assistant chat failed: ${error instanceof Error ? error.message : 'unknown'}`);
    throw new SrsError(503, { error: 'E-AST-02' });
  } finally {
    clearTimeout(timer);
  }

  // Only offers the model was given (nearby, on the screen or from a tool) become cards, with the database's values.
  const text = typeof final.text === 'string' ? final.text.trim().slice(0, rule.maxReplyLength) : '';
  const offers = cardsFor(text, final.offerIds, seen, (offer) =>
    withinLimits(offer, priceLimit, context.searched),
  );
  if (text === '') return { kind: 'not_understood', offers };
  if (SAFE_WORDING.some((pattern) => pattern.test(text))) return { kind: 'filtered', offers };
  return { kind: 'answer', text, language, offers };
}

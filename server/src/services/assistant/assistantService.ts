// C-17 Assistant Service, IAssistant (SDD 3.2.1), decision D-124: typed search (FR-AST-01, US-36) and questions about
// the offers shown and the consumer's reservations (FR-AST-02, US-37). The language model (ILLM) only says what the
// consumer wants; the intent is checked with the shared rules and answered through the same services as the screens:
// a search is exactly the map search (IFeed nearbyOffers), so the results are the same. The reply is data, never
// sentences: the app words it from its Arabic and English texts, so the AI cannot invent a fact or call food safe
// (NFR-05). Nothing is stored: neither the words nor the location (NFR-11a). The time limit and the text length come
// from the settings row ASSISTANT; a failure or a slow answer is E-AST-02 and the map keeps working (NFR-03).
import {
  readAssistantIntent,
  validateAssistantText,
  type AssistantIntent,
  type AssistantOfferQuestion,
  type FoodCategory,
} from '@nowaste/shared';
import { getLlm } from '../../adapters/llm/llm.js';
import { getSetting } from '../../data/settingsRepository.js';
import { clock } from '../../domain/clock.js';
import { SrsError } from '../../domain/errors.js';
import { todayAt } from '../../domain/openingHours.js';
import { myReservations, type ReservationView } from '../reservation/reservationService.js';
import { getOffer, nearbyOffers, readRadiusSettings, type OfferView } from '../routing-feed/feedService.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AssistantReply =
  | {
      kind: 'results';
      filters: {
        foodCategory: FoodCategory | null;
        maxPrice: number | null;
        pickupBy: string | null;
        radiusKm: number;
        /** D-129: the vendor rating filter. */
        minRating: number | null;
      };
      offers: OfferView[];
    }
  | { kind: 'answer'; about: AssistantOfferQuestion; offer: OfferView }
  /** E-AST-01: several offers could be meant; the consumer chooses. */
  | { kind: 'choose'; about: AssistantOfferQuestion; offers: OfferView[] }
  | { kind: 'needs_offer' }
  | { kind: 'offer_gone' }
  | { kind: 'reservations'; reservations: ReservationView[] }
  | { kind: 'not_understood' };

interface AssistantRule {
  timeLimitSeconds: number;
  maxTextLength: number;
}

/** The settings row ASSISTANT; throws when it is missing or not sensible. */
async function assistantRule(): Promise<AssistantRule> {
  const value = (await getSetting('ASSISTANT'))?.value as Record<string, unknown> | null | undefined;
  const timeLimitSeconds = value?.time_limit_seconds;
  const maxTextLength = value?.max_text_length;
  if (
    typeof timeLimitSeconds !== 'number' ||
    timeLimitSeconds <= 0 ||
    typeof maxTextLength !== 'number' ||
    maxTextLength < 1
  ) {
    throw new Error('Settings row ASSISTANT is missing or invalid');
  }
  return { timeLimitSeconds, maxTextLength };
}

/** The local time zone (settings row LOCAL-TIME, D-62), for "I can pick up by 8 pm". */
export async function localTimeZone(): Promise<string> {
  const value = (await getSetting('LOCAL-TIME'))?.value as { time_zone?: unknown } | null | undefined;
  if (typeof value?.time_zone !== 'string') throw new Error('Settings row LOCAL-TIME is missing');
  return value.time_zone;
}

/** The model's answer within the time limit; anything else is E-AST-02. */
async function understand(text: string, rule: AssistantRule): Promise<AssistantIntent> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error('Assistant time limit (ASSISTANT)'));
    }, rule.timeLimitSeconds * 1000);
  });
  try {
    return readAssistantIntent(await Promise.race([getLlm().interpret({ text }), timeout]));
  } catch {
    throw new SrsError(503, { error: 'E-AST-02' });
  } finally {
    clearTimeout(timer);
  }
}

/** The offer if a consumer can still buy it, or undefined. */
export async function offerIfVisible(id: string): Promise<OfferView | undefined> {
  try {
    return await getOffer(id);
  } catch (error) {
    if (error instanceof SrsError && error.httpStatus === 404) return undefined;
    throw error;
  }
}

/**
 * FR-AST-01: the map search with the filters the consumer said. A value outside the FR-RES-01 distance range, or a
 * pick-up time already passed today, is dropped like any other wrong value (D-124).
 */
export async function search(
  filters: Extract<AssistantIntent, { intent: 'search' }>['filters'],
  where: { latitude: unknown; longitude: unknown },
  /** D-127: part of the offer's name (the chat's search tool). */
  name?: string,
): Promise<Extract<AssistantReply, { kind: 'results' }>> {
  const radius = await readRadiusSettings();
  const radiusKm =
    filters.radiusKm !== null && filters.radiusKm >= radius.minKm && filters.radiusKm <= radius.maxKm
      ? filters.radiusKm
      : radius.defaultKm;
  const pickupBy =
    filters.pickupByTime === null
      ? null
      : (todayAt(clock.now(), filters.pickupByTime, await localTimeZone())?.toISOString() ?? null);
  const text = (value: unknown) => (typeof value === 'number' ? String(value) : value);
  const result = await nearbyOffers({
    latitude: text(where.latitude),
    longitude: text(where.longitude),
    radiusKm: String(radiusKm),
    maxPrice: filters.maxPrice === null ? undefined : String(filters.maxPrice),
    pickupBy: pickupBy ?? undefined,
    foodCategory: filters.foodCategory ?? undefined,
    name,
    minRating: filters.minRating === null ? undefined : String(filters.minRating),
  });
  return {
    kind: 'results',
    filters: {
      foodCategory: filters.foodCategory,
      maxPrice: filters.maxPrice,
      pickupBy,
      radiusKm: result.radius.km,
      minRating: filters.minRating,
    },
    offers: result.offers,
  };
}

/**
 * FR-AST-02: a question about one of the offers shown last (their ids come from the app; nothing is kept here). The
 * offer named by its number, or the only one shown; otherwise the consumer chooses (E-AST-01).
 */
async function answerAboutOffer(
  about: AssistantOfferQuestion,
  which: number | null,
  recent: string[],
): Promise<AssistantReply> {
  if (recent.length === 0) return { kind: 'needs_offer' };
  const named = which !== null ? recent[which - 1] : recent.length === 1 ? recent[0] : undefined;
  if (named !== undefined) {
    const offer = await offerIfVisible(named);
    return offer === undefined ? { kind: 'offer_gone' } : { kind: 'answer', about, offer };
  }
  const offers: OfferView[] = [];
  for (const id of recent) {
    const offer = await offerIfVisible(id);
    if (offer !== undefined) offers.push(offer);
  }
  if (offers.length === 0) return { kind: 'offer_gone' };
  const [only] = offers;
  if (offers.length === 1 && only !== undefined) return { kind: 'answer', about, offer: only };
  return { kind: 'choose', about, offers };
}

/** POST /assistant/messages {text, latitude, longitude, recentOfferIds?} (consumers only). */
export async function askAssistant(
  consumerId: string,
  body: Record<string, unknown>,
): Promise<AssistantReply> {
  const rule = await assistantRule();
  const text = validateAssistantText(body.text, rule.maxTextLength);
  if (!text.ok) throw new SrsError(400, { error: 'invalid_input', fields: ['text'] });
  const recent = Array.isArray(body.recentOfferIds)
    ? body.recentOfferIds.filter((id): id is string => typeof id === 'string' && UUID.test(id))
    : [];

  const intent = await understand(text.value, rule);
  switch (intent.intent) {
    case 'search':
      return search(intent.filters, { latitude: body.latitude, longitude: body.longitude });
    case 'offer_question':
      return answerAboutOffer(intent.about, intent.which, recent);
    case 'my_reservation':
      return {
        kind: 'reservations',
        reservations: (await myReservations(consumerId, 'active')).reservations,
      };
    default:
      return { kind: 'not_understood' };
  }
}

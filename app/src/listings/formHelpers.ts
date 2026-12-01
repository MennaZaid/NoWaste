// Small helpers shared by the listing form (US-10, US-13) and Quick Post (US-11).
import { PHOTO_MAX_BYTES } from '@nowaste/shared';
import type { TFunction } from 'i18next';
import type { Language } from '@nowaste/shared';
import { uploadListingPhoto, type AiDraft, type SaveListingResult } from '@/api/client';
import { formatDateTime } from './formatDateTime';
import { compressPhoto } from './compressPhoto';

/** A number typed in the form, also with Arabic-Indic digits and the Arabic decimal mark; undefined if not a number. */
export function parseAmount(text: string): number | undefined {
  const latin = text
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[٫,]/g, '.');
  if (latin === '' || !/^-?\d+(\.\d+)?$/.test(latin)) return undefined;
  return Number(latin);
}

export type PhotoUpload =
  | { kind: 'ok'; photoKey: string; draft?: AiDraft | null; draftError?: 'E-LST-01' }
  | { kind: 'failed' } // E-LST-02: offer Retry, keep the form
  | { kind: 'tooLarge' } // NFR-08a: could not be compressed to the limit
  | { kind: 'notApproved' } // E-LST-06
  | { kind: 'unauthorized' }
  | { kind: 'suspended' };

/**
 * Compresses the photo to the NFR-08a limit, then uploads it (C-26). D-86: `{ draft: true }` asks the server for an AI
 * draft (only when the vendor tapped "Fill in with AI draft").
 */
export async function preparePhoto(
  token: string,
  uri: string,
  options?: { draft: boolean },
): Promise<PhotoUpload> {
  let small: string | null;
  try {
    small = await compressPhoto(uri, PHOTO_MAX_BYTES);
  } catch {
    return { kind: 'failed' };
  }
  if (small === null) return { kind: 'tooLarge' };
  const result =
    options === undefined
      ? await uploadListingPhoto(token, small)
      : await uploadListingPhoto(token, small, options);
  // No connection or an unexpected answer is a failed upload: the form offers Retry (E-LST-02).
  return result.kind === 'unreachable' || result.kind === 'unexpected' ? { kind: 'failed' } : result;
}

/** A message for one pickup field that comes with the server's answer. */
export interface PickupNote {
  field: 'pickupStart' | 'pickupEnd';
  message: string;
}

/**
 * The server's answer as a message on the pickup field, when it carries one: the pickup is outside the shop's
 * opening hours (D-62, E-LST-04 with the hours) or ends after the food limit (D-61, E-LST-03 with the latest end).
 */
export function pickupNoteFor(
  result: SaveListingResult,
  t: TFunction,
  language: Language,
): PickupNote | null {
  // D-104: the pickup start is in the past or too far ahead.
  if (result.kind === 'invalid' && result.startReason === 'past') {
    return { field: 'pickupStart', message: t('listing.errors.startPast') };
  }
  if (result.kind === 'invalid' && result.startReason === 'too_far') {
    return { field: 'pickupStart', message: t('listing.errors.startTooFar', { days: result.maxDaysAhead }) };
  }
  if (result.kind === 'invalid' && result.hours !== undefined) {
    return {
      field: result.fields.includes('pickupStart') ? 'pickupStart' : 'pickupEnd',
      message: t('listing.errors.outsideHours', result.hours),
    };
  }
  if (result.kind === 'afterExpiry' && result.latestPickupEnd !== undefined) {
    return {
      field: 'pickupEnd',
      message: t('listing.errors.afterLimit', { time: formatDateTime(result.latestPickupEnd, language) }),
    };
  }
  return null;
}

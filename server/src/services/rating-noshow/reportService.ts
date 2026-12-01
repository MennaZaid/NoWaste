// C-15 Rating & No-show Service: bad-bag reports (US-48 FR-TGI-09, E-TGI-04; US-49 FR-TGI-10), decision D-133. The
// customer reports their own Completed bag once, within the settings row FR-TGI-09 hours of the handover, with a
// type, a short reason (the shared rules) and an optional photo they uploaded; the administrators are told. The
// administrator sees the Open reports and their photos; the decision is in the moderation service (US-08).
import { validateBadBagReport } from '@nowaste/shared';
import { getStorage, type PhotoType } from '../../adapters/storage/storage.js';
import { clock } from '../../domain/clock.js';
import { SrsError } from '../../domain/errors.js';
import { getSetting } from '../../data/settingsRepository.js';
import { listAdminIds } from '../../data/moderationRepository.js';
import {
  findReport,
  findReportable,
  insertReport,
  listOpenReports,
  type ReportRecord,
} from '../../data/reportRepository.js';
import { uploadPhoto } from '../listing/listingService.js';
import { notifyAdmins } from '../notification/notificationService.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const notFound = () => new SrsError(404, { error: 'not_found' });

/** FR-TGI-09 (D-133): how many hours after the handover a bag can be reported. */
async function reportHours(): Promise<number> {
  const value = (await getSetting('FR-TGI-09'))?.value as { report_hours?: unknown } | null | undefined;
  const hours = value?.report_hours;
  if (typeof hours !== 'number' || !(hours > 0))
    throw new Error('Settings row FR-TGI-09 is missing or invalid');
  return hours;
}

/** POST /reports/photo: the customer's photo of the bag (the same checks as listing photos, NFR-08a). 201 {photoKey}. */
export async function uploadReportPhoto(
  data: Buffer,
  contentType: string | undefined,
): Promise<{ photoKey: string }> {
  const { photoKey } = await uploadPhoto(data, contentType);
  return { photoKey };
}

export interface MyReportView {
  kind: string;
  reason: string;
  status: ReportRecord['status'];
  createdAt: string;
}

/**
 * POST /reservations/:id/report {kind, reason, photoKey?}: 201 the report. 400 invalid_input; 404 not the customer's;
 * 409 E-TGI-04 (not_completed, already_reported); 409 report_too_late with the hours.
 */
export async function reportBadBag(
  consumerId: string,
  reservationId: string,
  body: unknown,
): Promise<MyReportView> {
  if (!UUID.test(reservationId)) throw notFound();
  const check = validateBadBagReport(body);
  if (!check.ok) throw new SrsError(400, { error: 'invalid_input', fields: check.fields });
  const { kind, reason, photoKey } = check.value;
  if (photoKey !== null && !(await getStorage().exists(photoKey))) {
    throw new SrsError(400, { error: 'invalid_input', fields: ['photoKey'] });
  }
  const reservation = await findReportable(reservationId, consumerId);
  if (reservation === undefined) throw notFound();
  if (reservation.status !== 'Completed')
    throw new SrsError(409, { error: 'E-TGI-04', reason: 'not_completed' });
  const now = clock.now();
  const hours = await reportHours();
  const from = reservation.handedOverAt ?? now;
  if (now.getTime() > from.getTime() + hours * 3_600_000) {
    throw new SrsError(409, { error: 'report_too_late', hours });
  }
  const saved = await insertReport({
    reservationId,
    consumerId,
    vendorId: reservation.vendorId,
    listingId: reservation.listingId,
    kind,
    reason,
    photoKey,
    now,
  });
  if (saved === undefined) throw new SrsError(409, { error: 'E-TGI-04', reason: 'already_reported' });
  const report = await findReport(saved.id);
  await notifyAdmins(await listAdminIds(), 'bad_bag_report', {
    reportId: saved.id,
    listingId: reservation.listingId,
    shopName: report?.shopName ?? '',
    ...(report?.nameAr == null ? {} : { nameAr: report.nameAr }),
    ...(report?.nameEn == null ? {} : { nameEn: report.nameEn }),
  });
  return { kind, reason, status: 'Open', createdAt: now.toISOString() };
}

export interface ReportView {
  id: string;
  kind: string;
  reason: string;
  status: ReportRecord['status'];
  hasPhoto: boolean;
  createdAt: string;
  vendor: { id: string; shopName: string };
  listing: { id: string; nameAr: string | null; nameEn: string | null };
}

export function reportView(report: ReportRecord): ReportView {
  return {
    id: report.id,
    kind: report.kind,
    reason: report.reason,
    status: report.status,
    hasPhoto: report.photoKey !== null,
    createdAt: report.createdAt.toISOString(),
    vendor: { id: report.vendorId, shopName: report.shopName },
    listing: { id: report.listingId, nameAr: report.nameAr, nameEn: report.nameEn },
  };
}

/** GET /admin/reports: the Open reports, oldest first (FR-TGI-10). */
export async function listReports(): Promise<{ reports: ReportView[] }> {
  return { reports: (await listOpenReports()).map(reportView) };
}

/** GET /admin/reports/:id/photo: the report's photo; 404 when there is none. */
export async function reportPhoto(id: string): Promise<{ data: Buffer; type: PhotoType }> {
  const report = UUID.test(id) ? await findReport(id) : undefined;
  if (report?.photoKey == null) throw notFound();
  const photo = await getStorage().read(report.photoKey);
  if (photo === undefined) throw notFound();
  return photo;
}

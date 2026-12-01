// SDD IApi: suspend or remove accounts (US-08), bad-bag reports (US-48, US-49) and flagged customers (US-42), decision
// D-133. The routes read the request and call the services; the roles are checked by protectedRoutes.ts.
import { PHOTO_MAX_BYTES } from '@nowaste/shared';
import express, { type RequestHandler } from 'express';
import { SrsError } from '../../domain/errors.js';
import {
  decideFlag,
  decideReport,
  listAccounts,
  reinstateAccount,
  removeAccount,
  suspendAccount,
} from '../../services/admin-approval/moderationService.js';
import { listFlags } from '../../services/rating-noshow/flagService.js';
import {
  listReports,
  reportBadBag,
  reportPhoto,
  uploadReportPhoto,
} from '../../services/rating-noshow/reportService.js';
import { authOf } from '../middleware/auth.js';

/** GET /admin/accounts */
export const listAccountsHandler: RequestHandler = async (_req, res) => {
  res.json(await listAccounts());
};

/** POST /admin/accounts/:userId/suspend {note?} */
export const suspendAccountHandler: RequestHandler = async (req, res) => {
  res.json(await suspendAccount(authOf(res).user.id, String(req.params.userId), req.body));
};

/** POST /admin/accounts/:userId/remove {note?} */
export const removeAccountHandler: RequestHandler = async (req, res) => {
  res.json(await removeAccount(authOf(res).user.id, String(req.params.userId), req.body));
};

/** POST /admin/accounts/:userId/reinstate */
export const reinstateAccountHandler: RequestHandler = async (req, res) => {
  res.json(await reinstateAccount(authOf(res).user.id, String(req.params.userId)));
};

/** GET /admin/reports */
export const listReportsHandler: RequestHandler = async (_req, res) => {
  res.json(await listReports());
};

/** GET /admin/reports/:id/photo */
export const reportPhotoHandler: RequestHandler = async (req, res) => {
  const photo = await reportPhoto(String(req.params.id));
  res.type(photo.type).send(photo.data);
};

/** POST /admin/reports/:id/decide {action, note?} */
export const decideReportHandler: RequestHandler = async (req, res) => {
  res.json(await decideReport(authOf(res).user.id, String(req.params.id), req.body));
};

/** GET /admin/flags */
export const listFlagsHandler: RequestHandler = async (_req, res) => {
  res.json(await listFlags());
};

/** POST /admin/flags/:id/decide {action, note?} */
export const decideFlagHandler: RequestHandler = async (req, res) => {
  res.json(await decideFlag(authOf(res).user.id, String(req.params.id), req.body));
};

/** POST /reservations/:id/report {kind, reason, photoKey?} (consumer) */
export const reportBadBagHandler: RequestHandler = async (req, res) => {
  res.status(201).json(await reportBadBag(authOf(res).user.id, String(req.params.id), req.body));
};

// The photo's raw bytes, like listing photos; the service checks the size and type (NFR-08a).
const readPhoto = express.raw({ type: () => true, limit: PHOTO_MAX_BYTES + 1024 });

/** POST /reports/photo: the body is the JPEG or PNG file itself; 201 {photoKey} (consumer). */
export const uploadReportPhotoHandler: RequestHandler = (req, res, next) => {
  readPhoto(req, res, (error?: unknown) => {
    if (error !== undefined) {
      const tooLarge = (error as { type?: string }).type === 'entity.too.large';
      next(tooLarge ? new SrsError(413, { error: 'E-LST-04', fields: ['photo'] }) : error);
      return;
    }
    const data = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    uploadReportPhoto(data, req.get('content-type')?.split(';')[0]?.trim())
      .then((result) => res.status(201).json(result))
      .catch(next);
  });
};

// SDD IApi: rating routes (US-40, FR-TGI-01, FR-TGI-02, D-129). The routes read the request and call the C-15 Rating
// Service; the roles are checked by protectedRoutes.ts.
import type { RequestHandler } from 'express';
import { myShopRatings, offerReviews, rateReservation } from '../../services/rating-noshow/ratingService.js';
import { authOf } from '../middleware/auth.js';

/** POST /reservations/:id/rating {stars, review?} (consumer) */
export const rateReservationHandler: RequestHandler = async (req, res) => {
  res.status(201).json(await rateReservation(authOf(res).user.id, String(req.params.id), req.body));
};

/** GET /listings/nearby/:id/reviews (consumer) */
export const offerReviewsHandler: RequestHandler = async (req, res) => {
  res.json(await offerReviews(String(req.params.id)));
};

/** GET /vendors/me/ratings (vendor) */
export const myShopRatingsHandler: RequestHandler = async (_req, res) => {
  res.json(await myShopRatings(authOf(res).user.id));
};

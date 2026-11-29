// Consumer offers (FR-RES-01, US-26, decision D-65): the routes only read the query and call the C-07 Feed Service.
import type { RequestHandler } from 'express';
import { getOffer, getOfferPhoto, nearbyOffers } from '../../services/routing-feed/feedService.js';

/**
 * GET /listings/nearby?latitude&longitude&radiusKm, with the optional D-87 filters maxPrice and pickupBy and the D-124
 * filter foodCategory, the D-127 filter name and the D-129 filter minRating
 */
export const nearbyOffersHandler: RequestHandler = async (req, res) => {
  const { latitude, longitude, radiusKm, maxPrice, pickupBy, foodCategory, name, minRating } = req.query;
  res.json(
    await nearbyOffers({ latitude, longitude, radiusKm, maxPrice, pickupBy, foodCategory, name, minRating }),
  );
};

/** GET /listings/nearby/:id: the product page. */
export const offerHandler: RequestHandler = async (req, res) => {
  res.json(await getOffer(String(req.params.id)));
};

/** GET /listings/nearby/:id/photo */
export const offerPhotoHandler: RequestHandler = async (req, res) => {
  const photo = await getOfferPhoto(String(req.params.id));
  res.type(photo.type).send(photo.data);
};

// Every protected route and the role groups it is open to, in one place (IF-COM-04, NFR-09c). Each route is mounted
// behind `authenticate` and `requireRole`, and tests/rbac.test.ts checks every route against every role group, so a
// route added here is covered automatically. Only POST /auth/register, POST /auth/login and GET /health are public.
import type { RequestHandler, Router } from 'express';
import { ROLE_GROUPS, type RoleGroup } from '../../domain/roles.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { decideHandler, listApplicationsHandler } from './admin.js';
import { logoutHandler } from './auth.js';
import { createCardTokenHandler } from './mockBank.js';
import { assistantChatHandler, assistantMessageHandler } from './assistant.js';
import { nearbyOffersHandler, offerHandler, offerPhotoHandler } from './feed.js';
import {
  acceptOfferHandler,
  cancelPickupHandler,
  getOfferHandler,
  listOffersHandler,
  listPickupsHandler,
  listingPartnerPickupHandler,
  getAutoCharityHandler,
  setAutoCharityHandler,
  listingAutoOfferHandler,
} from './partnerOffers.js';
import { categoryHoursHandler } from './perishability.js';
import { myNotificationsHandler, readNotificationsHandler } from './notifications.js';
import { donateZakatHandler, myZakatHandler, zakatCharitiesHandler, zakatReceiptHandler } from './zakat.js';
import { getRamadanHandler, setRamadanHandler } from './ramadan.js';
import { myShopRatingsHandler, offerReviewsHandler, rateReservationHandler } from './ratings.js';
import {
  decideFlagHandler,
  decideReportHandler,
  listAccountsHandler,
  listFlagsHandler,
  listReportsHandler,
  reinstateAccountHandler,
  removeAccountHandler,
  reportBadBagHandler,
  reportPhotoHandler,
  suspendAccountHandler,
  uploadReportPhotoHandler,
} from './moderation.js';
import { getImpactHandler, recordLandfillHandler } from './impact.js';
import {
  addBranchHandler,
  chooseDestinationHandler,
  createListingHandler,
  estimatePerishabilityHandler,
  getDestinationsHandler,
  markUnfitHandler,
  previewPickByHandler,
  updateBranchHoursHandler,
  createQuickPostHandler,
  getListingHandler,
  getListingPhotoHandler,
  getMyListingsHandler,
  getShopHandler,
  publishListingHandler,
  updateShopHandler,
  uploadPhotoHandler,
} from './listings.js';
import {
  cancelReservationHandler,
  checkInHandler,
  declineWaitlistHandler,
  joinWaitlistHandler,
  leaveWaitlistHandler,
  myWaitlistHandler,
  getReservationHandler,
  myReservationsHandler,
  noShowStandingHandler,
  reserveHandler,
} from './reservations.js';
import {
  changePasswordHandler,
  getMeHandler,
  getMyApplicationHandler,
  patchMeHandler,
  sendApplicationAgainHandler,
} from './users.js';
import {
  completePickupHandler,
  listingReservationsHandler,
  verifyPickupHandler,
} from './vendorReservations.js';

export interface ProtectedRoute {
  method: 'get' | 'post' | 'patch' | 'delete';
  path: string;
  roles: readonly RoleGroup[];
  /** E-ACC-05: only Approved vendors and partners (posting or receiving food). */
  approvedOnly?: boolean;
  notApprovedError?: 'E-ACC-05' | 'E-LST-06';
  handler: RequestHandler;
}

// E-LST-06: a vendor whose account is not Approved may not create or publish a listing.
const APPROVED_VENDOR = { roles: ['vendor'], approvedOnly: true, notApprovedError: 'E-LST-06' } as const;

const EVERYONE = ROLE_GROUPS;

export const protectedRoutes: readonly ProtectedRoute[] = [
  { method: 'post', path: '/auth/logout', roles: EVERYONE, handler: logoutHandler },
  { method: 'get', path: '/users/me', roles: EVERYONE, handler: getMeHandler },
  // US-34 (FR-RES-11, IF-SW-06, D-121): the notifications shown in the app.
  { method: 'get', path: '/notifications', roles: EVERYONE, handler: myNotificationsHandler },
  { method: 'post', path: '/notifications/read', roles: EVERYONE, handler: readNotificationsHandler },
  { method: 'patch', path: '/users/me', roles: EVERYONE, handler: patchMeHandler },
  // FR-ACC-06 (D-95): every logged-in user may change their password.
  { method: 'post', path: '/users/me/password', roles: EVERYONE, handler: changePasswordHandler },
  // D-105: vendors and partners (any status) see their application and send a rejected one again.
  {
    method: 'get',
    path: '/users/me/application',
    roles: ['vendor', 'partner'],
    handler: getMyApplicationHandler,
  },
  {
    method: 'post',
    path: '/users/me/application',
    roles: ['vendor', 'partner'],
    handler: sendApplicationAgainHandler,
  },
  // D-70: what each perishability category means in hours (BR-01).
  { method: 'get', path: '/perishability/categories', roles: EVERYONE, handler: categoryHoursHandler },
  // US-45 (FR-TGI-08, D-107): consumers read the Ramadan times; the administrator sets them.
  { method: 'get', path: '/ramadan', roles: ['consumer', 'admin'], handler: getRamadanHandler },
  { method: 'patch', path: '/admin/ramadan', roles: ['admin'], handler: setRamadanHandler },
  // US-44 (FR-TGI-07, D-118): every user sees the impact numbers.
  { method: 'get', path: '/impact', roles: EVERYONE, handler: getImpactHandler },
  { method: 'get', path: '/admin/applications', roles: ['admin'], handler: listApplicationsHandler },
  {
    method: 'post',
    path: '/admin/applications/:userId/approve',
    roles: ['admin'],
    handler: decideHandler('approve'),
  },
  {
    method: 'post',
    path: '/admin/applications/:userId/reject',
    roles: ['admin'],
    handler: decideHandler('reject'),
  },
  // US-08 (FR-ACC-08, D-133): suspend, remove or reinstate accounts.
  { method: 'get', path: '/admin/accounts', roles: ['admin'], handler: listAccountsHandler },
  {
    method: 'post',
    path: '/admin/accounts/:userId/suspend',
    roles: ['admin'],
    handler: suspendAccountHandler,
  },
  { method: 'post', path: '/admin/accounts/:userId/remove', roles: ['admin'], handler: removeAccountHandler },
  {
    method: 'post',
    path: '/admin/accounts/:userId/reinstate',
    roles: ['admin'],
    handler: reinstateAccountHandler,
  },
  // US-49 (FR-TGI-10, D-133): bad-bag reports; US-42 (FR-TGI-04, D-133): flagged customers.
  { method: 'get', path: '/admin/reports', roles: ['admin'], handler: listReportsHandler },
  { method: 'get', path: '/admin/reports/:id/photo', roles: ['admin'], handler: reportPhotoHandler },
  { method: 'post', path: '/admin/reports/:id/decide', roles: ['admin'], handler: decideReportHandler },
  { method: 'get', path: '/admin/flags', roles: ['admin'], handler: listFlagsHandler },
  { method: 'post', path: '/admin/flags/:id/decide', roles: ['admin'], handler: decideFlagHandler },
  // US-10, US-11, US-13 (SDD C-05).
  { method: 'get', path: '/vendors/me', roles: ['vendor'], handler: getShopHandler },
  // US-40 (FR-TGI-02, D-129): the vendor sees its own ratings.
  { method: 'get', path: '/vendors/me/ratings', roles: ['vendor'], handler: myShopRatingsHandler },
  // D-62: the vendor sets the shop's opening hours.
  { method: 'patch', path: '/vendors/me', roles: ['vendor'], handler: updateShopHandler },
  // D-64: the vendor's branches.
  { method: 'post', path: '/vendors/me/branches', roles: ['vendor'], handler: addBranchHandler },
  { method: 'patch', path: '/vendors/me/branches/:id', roles: ['vendor'], handler: updateBranchHoursHandler },
  { method: 'post', path: '/listings/pick-by', ...APPROVED_VENDOR, handler: previewPickByHandler },
  { method: 'post', path: '/listings/photo', ...APPROVED_VENDOR, handler: uploadPhotoHandler },
  { method: 'post', path: '/listings/quick', ...APPROVED_VENDOR, handler: createQuickPostHandler },
  { method: 'post', path: '/listings', ...APPROVED_VENDOR, handler: createListingHandler },
  // US-26 (FR-RES-01, D-65): consumers browse offers near them. Before /listings/:id, which would match "nearby".
  { method: 'get', path: '/listings/nearby', roles: ['consumer'], handler: nearbyOffersHandler },
  { method: 'get', path: '/listings/nearby/:id', roles: ['consumer'], handler: offerHandler },
  { method: 'get', path: '/listings/nearby/:id/photo', roles: ['consumer'], handler: offerPhotoHandler },
  // US-40 (FR-TGI-02, D-129): the vendor's rating and reviews on its offer.
  { method: 'get', path: '/listings/nearby/:id/reviews', roles: ['consumer'], handler: offerReviewsHandler },
  // US-40 (FR-TGI-01, D-129): the consumer rates the vendor of a Completed reservation, once.
  { method: 'post', path: '/reservations/:id/rating', roles: ['consumer'], handler: rateReservationHandler },
  // US-48 (FR-TGI-09, D-133): the consumer reports a bad bag, with an optional photo.
  { method: 'post', path: '/reports/photo', roles: ['consumer'], handler: uploadReportPhotoHandler },
  { method: 'post', path: '/reservations/:id/report', roles: ['consumer'], handler: reportBadBagHandler },
  // US-43 (FR-TGI-05, FR-TGI-06, D-113 to D-116): Zakat donation and its receipt.
  {
    method: 'get',
    path: '/listings/nearby/:id/charities',
    roles: ['consumer'],
    handler: zakatCharitiesHandler,
  },
  { method: 'post', path: '/listings/nearby/:id/zakat', roles: ['consumer'], handler: donateZakatHandler },
  { method: 'get', path: '/zakat', roles: ['consumer'], handler: myZakatHandler },
  { method: 'get', path: '/zakat/:id', roles: ['consumer', 'partner'], handler: zakatReceiptHandler },
  { method: 'get', path: '/listings/:id', roles: ['vendor'], handler: getListingHandler },
  // US-15 (FR-LST-06) and the listing photo: a vendor sees only their own listings.
  { method: 'get', path: '/listings', roles: ['vendor'], handler: getMyListingsHandler },
  { method: 'get', path: '/listings/:id/photo', roles: ['vendor'], handler: getListingPhotoHandler },
  // US-18 (SDD C-06) and US-19 (SDD C-07): only Approved vendors change a listing before publishing (E-LST-06).
  {
    method: 'post',
    path: '/listings/:id/perishability/estimate',
    ...APPROVED_VENDOR,
    handler: estimatePerishabilityHandler,
  },
  { method: 'get', path: '/listings/:id/destinations', ...APPROVED_VENDOR, handler: getDestinationsHandler },
  {
    method: 'post',
    path: '/listings/:id/destination',
    ...APPROVED_VENDOR,
    handler: chooseDestinationHandler,
  },
  { method: 'post', path: '/listings/:id/unfit', ...APPROVED_VENDOR, handler: markUnfitHandler },
  { method: 'post', path: '/listings/:id/publish', ...APPROVED_VENDOR, handler: publishListingHandler },
  // US-25 (FR-RTE-13, D-117): after the pickup window, the vendor records the bags nobody took as landfill.
  { method: 'post', path: '/listings/:id/landfill', ...APPROVED_VENDOR, handler: recordLandfillHandler },
  // US-32, US-33 (D-101): the vendor's reservations of a listing and the pickup code at the counter.
  {
    method: 'get',
    path: '/listings/:id/reservations',
    roles: ['vendor'],
    handler: listingReservationsHandler,
  },
  // US-23 (FR-RTE-11, D-112): automatic charity offers.
  { method: 'get', path: '/vendors/me/auto-charity', roles: ['vendor'], handler: getAutoCharityHandler },
  { method: 'patch', path: '/vendors/me/auto-charity', roles: ['vendor'], handler: setAutoCharityHandler },
  { method: 'get', path: '/listings/:id/auto-charity', roles: ['vendor'], handler: listingAutoOfferHandler },
  // US-22 (D-108 to D-110): the charity that collects a Donation, for the vendor.
  {
    method: 'get',
    path: '/listings/:id/partner-pickup',
    roles: ['vendor'],
    handler: listingPartnerPickupHandler,
  },
  { method: 'post', path: '/listings/:id/pickups/verify', ...APPROVED_VENDOR, handler: verifyPickupHandler },
  {
    method: 'post',
    path: '/listings/:id/pickups/complete',
    ...APPROVED_VENDOR,
    handler: completePickupHandler,
  },
  // US-22 (FR-RTE-10, D-108): Approved charity partners take Donations and schedule the pickup (E-ACC-05 otherwise).
  {
    method: 'get',
    path: '/partner/offers',
    roles: ['partner'],
    approvedOnly: true,
    handler: listOffersHandler,
  },
  {
    method: 'get',
    path: '/partner/offers/:id',
    roles: ['partner'],
    approvedOnly: true,
    handler: getOfferHandler,
  },
  {
    method: 'post',
    path: '/partner/offers/:id/accept',
    roles: ['partner'],
    approvedOnly: true,
    handler: acceptOfferHandler,
  },
  {
    method: 'get',
    path: '/partner/pickups',
    roles: ['partner'],
    approvedOnly: true,
    handler: listPickupsHandler,
  },
  {
    method: 'post',
    path: '/partner/pickups/:id/cancel',
    roles: ['partner'],
    approvedOnly: true,
    handler: cancelPickupHandler,
  },
  // US-28, US-30 (SDD C-09): consumers reserve without a card and check in. /no-show-standing before /:id.
  // D-99: the pretend bank's card page (stands in for the payment gateway; the card never reaches NoWaste).
  { method: 'post', path: '/mock-bank/tokens', roles: ['consumer'], handler: createCardTokenHandler },
  // US-36, US-37 (D-124): the AI assistant, typed search and questions.
  { method: 'post', path: '/assistant/messages', roles: ['consumer'], handler: assistantMessageHandler },
  // D-127: the grounded chat (the model calls the app's own search, offer and reservation tools).
  { method: 'post', path: '/assistant/chat', roles: ['consumer'], handler: assistantChatHandler },
  { method: 'post', path: '/reservations', roles: ['consumer'], handler: reserveHandler },
  // FR-RES-08 (D-94): the customer's active or past reservations.
  { method: 'get', path: '/reservations', roles: ['consumer'], handler: myReservationsHandler },
  {
    method: 'get',
    path: '/reservations/no-show-standing',
    roles: ['consumer'],
    handler: noShowStandingHandler,
  },
  { method: 'get', path: '/reservations/:id', roles: ['consumer'], handler: getReservationHandler },
  { method: 'post', path: '/reservations/:id/checkin', roles: ['consumer'], handler: checkInHandler },
  // US-35 (FR-RES-12, FR-RES-13, D-120): cancel a reservation.
  {
    method: 'post',
    path: '/reservations/:id/cancel',
    roles: ['consumer'],
    handler: cancelReservationHandler,
  },
  // US-29 (FR-RES-06, D-117 to D-119): the waitlist. Accepting an offer is POST /reservations with waitlistEntryId.
  {
    method: 'post',
    path: '/listings/nearby/:id/waitlist',
    roles: ['consumer'],
    handler: joinWaitlistHandler,
  },
  { method: 'get', path: '/waitlist', roles: ['consumer'], handler: myWaitlistHandler },
  { method: 'post', path: '/waitlist/:id/leave', roles: ['consumer'], handler: leaveWaitlistHandler },
  { method: 'post', path: '/waitlist/:id/decline', roles: ['consumer'], handler: declineWaitlistHandler },
];

export function mountProtectedRoutes(
  router: Pick<Router, ProtectedRoute['method']>,
  routes: readonly ProtectedRoute[] = protectedRoutes,
): void {
  for (const route of routes) {
    router[route.method](route.path, authenticate, requireRole(route.roles, route), route.handler);
  }
}

/**
 * Every call the event manage pages make, in one place (T-518).
 *
 * The same pages run in two places:
 *
 *   - Cobuntu's own apps (the community app and the admin) call the app's
 *     routes: `${apiBaseUrl}/api/communities/:tag/events/:id/...` and a few
 *     older ones (`/api/events/:id/hosts`, `/api/event-listings/...`).
 *   - A partner site (TEJÁ House's tejahouse.com) calls the v1 partner
 *     contract instead: `.../me/events/:eventId/manage/...`, thin routes over
 *     the same services, documented in the backend's
 *     docs/features/partner-event-manage-contract.md. A partner never reaches
 *     the app's internal routes, so a Cobuntu release cannot break its site.
 *
 * Components never build a URL. They name an operation and pass its params;
 * the client picks the path for where it runs. A guard test
 * (src/__tests__/eventManageClient.guard.test.ts) fails if a component builds
 * an API path itself, and checks every operation the partner supports against
 * the contract's route list.
 *
 * An operation the partner contract does not have (`partner: null`) is either
 * Cobuntu-account work a partner site does elsewhere (connecting Shotgun or
 * Google Calendar to an account, listing the event in another community) or
 * something the host app supplies through its config instead (tag search,
 * image upload, the Stripe check). `supports()` says which, so the page hides
 * the button instead of showing a control that cannot work; a request to one
 * answers 404 NOT_SUPPORTED, which every caller already treats as "nothing".
 */

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** What an operation's path is built from. Only the ids it names are read. */
export interface OpParams {
  communityTag: string;
  eventId?: string;
  /** The donations summary's partner route is public and keyed by slug. */
  eventSlug?: string | null;
  tierId?: string;
  pricingId?: string;
  agendaItemId?: string;
  broadcastId?: string;
  attendanceId?: string;
  invitationId?: string;
  hostUserId?: string;
  listingId?: string;
  productId?: string;
  saleId?: string;
  /** "approve" | "reject" for guests.decide. */
  action?: string;
  /** A sub-path of the Integrations tab, e.g. "/luma/connect". */
  path?: string;
  /** Someone's @usertag, for people.byTag. */
  usertag?: string;
  /** An affiliate link, for referrals.disable / referrals.enable. */
  linkId?: string;
  /** One review, for reviews.update. */
  reviewId?: string;
}

interface Operation {
  method: HttpMethod;
  /** The app's route, after `${apiBaseUrl}`. */
  platform: (p: OpParams) => string;
  /** The partner contract's route, after the partner base; null when it has none. */
  partner: ((p: OpParams) => string) | null;
}

const enc = encodeURIComponent;
const need = (v: string | null | undefined, name: string): string => {
  if (!v) throw new Error(`eventManageClient: ${name} is required`);
  return enc(v);
};
/** The app's community and event prefixes. */
const C = (p: OpParams) => `/api/communities/${need(p.communityTag, "communityTag")}`;
const E = (p: OpParams) => `${C(p)}/events/${need(p.eventId, "eventId")}`;
/** The partner contract's event prefix. */
const M = (p: OpParams) => `/me/events/${need(p.eventId, "eventId")}/manage`;
const sub = (p: OpParams) => (p.path ? (p.path.startsWith("/") ? p.path : `/${p.path}`) : "");

const op = (method: HttpMethod, platform: Operation["platform"], partner: Operation["partner"]): Operation =>
  ({ method, platform, partner });

export const OPERATIONS = {
  // ── The event ──────────────────────────────────────────────────────────
  "event.read": op("GET", E, (p) => `${M(p)}/event`),
  "event.update": op("PUT", E, (p) => `${M(p)}/event`),
  "event.overview": op("GET", (p) => `/api/events/${need(p.eventId, "eventId")}/overview`, (p) => `${M(p)}/overview`),
  "event.cancel": op("POST", (p) => `${E(p)}/cancel`, (p) => `${M(p)}/cancel`),
  "event.reopen": op("POST", (p) => `${E(p)}/reopen`, (p) => `${M(p)}/reopen`),
  "event.duplicate": op("POST", (p) => `${E(p)}/duplicate`, (p) => `${M(p)}/duplicate`),
  "event.setSlug": op("PATCH", (p) => `${E(p)}/slug`, (p) => `${M(p)}/slug`),
  "event.setCurrency": op("PUT", (p) => `${E(p)}/currency`, (p) => `${M(p)}/currency`),
  "event.activity": op("GET", (p) => `${E(p)}/activity`, (p) => `${M(p)}/activity`),
  "event.categories": op("GET", (p) => `${C(p)}/events/categories`, (p) => `${M(p)}/categories`),
  "event.donationsSummary": op(
    "GET",
    (p) => `${E(p)}/donations/summary`,
    // Public in both: the v1 public route answers the app's shape, by slug.
    (p) => `/events/${need(p.eventSlug, "eventSlug")}/donations/summary`,
  ),
  /** A product's summary (the same card on the product page): Cobuntu's own. */
  "product.donationsSummary": op("GET", (p) => `${C(p)}/products/${need(p.productId, "productId")}/donations/summary`, null),
  "event.groupChat": op("GET", (p) => `${E(p)}/group-chat`, (p) => `${M(p)}/group-chat`),
  "event.createGroupChat": op("POST", (p) => `${E(p)}/group-chat`, (p) => `${M(p)}/group-chat`),

  // ── What the shared pickers and editor call (T-518 batch 8) ──────────
  // The shared package builds these app URLs itself unless the host routes
  // them (SharedRoutesProvider, DiscountCodesEndpoint.url); the page passes
  // these on a partner site. A partner page searches its own community only.
  "people.search": op("GET", (p) => `${C(p)}/members/search`, (p) => `${M(p)}/people/search`),
  "people.byTag": op("GET", (p) => `/api/users/${need(p.usertag, "usertag")}`, (p) => `${M(p)}/people/by-tag/${need(p.usertag, "usertag")}`),
  "community.roster": op("GET", (p) => `${C(p)}/memberships`, (p) => `${M(p)}/roster`),
  "editor.descriptionImage": op("POST", () => "/api/users/me/description-images", (p) => `${M(p)}/description-images`),
  "discountCodes.list": op("GET", (p) => `${E(p)}/discount-codes`, (p) => `${M(p)}/discount-codes`),
  "discountCodes.preview": op("POST", (p) => `${E(p)}/discount-codes/preview`, (p) => `${M(p)}/discount-codes/preview`),

  // ── Pricing ────────────────────────────────────────────────────────────
  "tiers.list": op("GET", (p) => `${E(p)}/tiers`, (p) => `${M(p)}/tiers`),
  "tiers.create": op("POST", (p) => `${E(p)}/tiers`, (p) => `${M(p)}/tiers`),
  "tiers.reorder": op("PUT", (p) => `${E(p)}/tiers/reorder`, (p) => `${M(p)}/tiers/reorder`),
  "tiers.update": op("PUT", (p) => `${E(p)}/tiers/${need(p.tierId, "tierId")}`, (p) => `${M(p)}/tiers/${need(p.tierId, "tierId")}`),
  "tiers.delete": op("DELETE", (p) => `${E(p)}/tiers/${need(p.tierId, "tierId")}`, (p) => `${M(p)}/tiers/${need(p.tierId, "tierId")}`),
  "tier.form": op("GET", (p) => `${C(p)}/tiers/${need(p.tierId, "tierId")}/form`, (p) => `${M(p)}/tiers/${need(p.tierId, "tierId")}/form`),
  "tier.setForm": op("PUT", (p) => `${C(p)}/tiers/${need(p.tierId, "tierId")}/form`, (p) => `${M(p)}/tiers/${need(p.tierId, "tierId")}/form`),
  "tier.followEventForm": op(
    "PUT",
    (p) => `${C(p)}/tiers/${need(p.tierId, "tierId")}/form/follow-event`,
    (p) => `${M(p)}/tiers/${need(p.tierId, "tierId")}/form/follow-event`,
  ),
  "tier.memberPricing": op(
    "GET",
    (p) => `${C(p)}/tiers/${need(p.tierId, "tierId")}/member-pricing`,
    (p) => `${M(p)}/tiers/${need(p.tierId, "tierId")}/member-pricing`,
  ),
  "tier.addMemberPricing": op(
    "POST",
    (p) => `${C(p)}/tiers/${need(p.tierId, "tierId")}/member-pricing`,
    (p) => `${M(p)}/tiers/${need(p.tierId, "tierId")}/member-pricing`,
  ),
  "tier.deleteMemberPricing": op(
    "DELETE",
    (p) => `${C(p)}/tiers/${need(p.tierId, "tierId")}/member-pricing/${need(p.pricingId, "pricingId")}`,
    (p) => `${M(p)}/tiers/${need(p.tierId, "tierId")}/member-pricing/${need(p.pricingId, "pricingId")}`,
  ),
  "tier.setMemberPricingSource": op(
    "PUT",
    (p) => `${C(p)}/tiers/${need(p.tierId, "tierId")}/member-pricing-source`,
    (p) => `${M(p)}/tiers/${need(p.tierId, "tierId")}/member-pricing-source`,
  ),
  "memberPricing.segments": op(
    "GET",
    (p) => `${C(p)}/member-pricing/segments`,
    // Partner reads are per event; the create wizard (no event yet) runs on the platform client.
    (p) => `${M(p)}/member-pricing/segments`,
  ),
  "event.memberPricing": op("GET", (p) => `${E(p)}/member-pricing`, (p) => `${M(p)}/member-pricing`),
  "event.addMemberPricing": op("POST", (p) => `${E(p)}/member-pricing`, (p) => `${M(p)}/member-pricing`),
  "event.updateMemberPricing": op(
    "PUT",
    (p) => `${E(p)}/member-pricing/${need(p.pricingId, "pricingId")}`,
    (p) => `${M(p)}/member-pricing/${need(p.pricingId, "pricingId")}`,
  ),
  "event.deleteMemberPricing": op(
    "DELETE",
    (p) => `${E(p)}/member-pricing/${need(p.pricingId, "pricingId")}`,
    (p) => `${M(p)}/member-pricing/${need(p.pricingId, "pricingId")}`,
  ),
  "event.capacity": op("GET", (p) => `${E(p)}/capacity`, (p) => `${M(p)}/capacity`),
  "event.setCapacity": op("PUT", (p) => `${E(p)}/capacity`, (p) => `${M(p)}/capacity`),
  "event.vatOptions": op("GET", (p) => `${E(p)}/vat-options`, (p) => `${M(p)}/vat-options`),
  "event.setDonations": op("PUT", (p) => `${E(p)}/donations`, (p) => `${M(p)}/donations`),
  "event.sharedForm": op("GET", (p) => `${E(p)}/shared-form`, (p) => `${M(p)}/shared-form`),
  "event.setSharedForm": op("PUT", (p) => `${E(p)}/shared-form`, (p) => `${M(p)}/shared-form`),
  "event.setAfterCheckout": op("PUT", (p) => `${E(p)}/after-checkout`, (p) => `${M(p)}/after-checkout`),
  /** The community's membership tiers, hidden ones included (the after-checkout upsell; leaders only in both). */
  "community.segments": op("GET", (p) => `${C(p)}/segments`, (p) => `${M(p)}/member-pricing/segments?scope=community`),
  "event.addons": op("GET", (p) => `${E(p)}/addons`, (p) => `${M(p)}/addons`),
  "event.setAddons": op("PUT", (p) => `${E(p)}/addons`, (p) => `${M(p)}/addons`),
  "event.addonsCheckout": op("POST", (p) => `${E(p)}/addons/checkout`, (p) => `${M(p)}/addons/checkout`),
  "event.offeredAddons": op("GET", (p) => `${C(p)}/my-addons?contentType=EVENT`, (p) => `${M(p)}/offered-addons`),

  // ── Agenda ─────────────────────────────────────────────────────────────
  "agenda.list": op("GET", (p) => `${E(p)}/agenda`, (p) => `${M(p)}/agenda`),
  "agenda.create": op("POST", (p) => `${E(p)}/agenda`, (p) => `${M(p)}/agenda`),
  "agenda.reorder": op("PUT", (p) => `${E(p)}/agenda/reorder`, (p) => `${M(p)}/agenda/reorder`),
  "agenda.update": op(
    "PUT",
    (p) => `${E(p)}/agenda/${need(p.agendaItemId, "agendaItemId")}`,
    (p) => `${M(p)}/agenda/${need(p.agendaItemId, "agendaItemId")}`,
  ),
  "agenda.delete": op(
    "DELETE",
    (p) => `${E(p)}/agenda/${need(p.agendaItemId, "agendaItemId")}`,
    (p) => `${M(p)}/agenda/${need(p.agendaItemId, "agendaItemId")}`,
  ),

  // ── The event's team ───────────────────────────────────────────────────
  "hosts.list": op("GET", (p) => `/api/events/${need(p.eventId, "eventId")}/hosts`, (p) => `${M(p)}/hosts`),
  "hosts.add": op("POST", (p) => `/api/events/${need(p.eventId, "eventId")}/hosts`, (p) => `${M(p)}/hosts`),
  "hosts.remove": op(
    "DELETE",
    (p) => `/api/events/${need(p.eventId, "eventId")}/hosts/${need(p.hostUserId, "hostUserId")}`,
    (p) => `${M(p)}/hosts/${need(p.hostUserId, "hostUserId")}`,
  ),
  "hosts.setRole": op(
    "PATCH",
    (p) => `/api/events/${need(p.eventId, "eventId")}/hosts/${need(p.hostUserId, "hostUserId")}`,
    (p) => `${M(p)}/hosts/${need(p.hostUserId, "hostUserId")}`,
  ),
  /** Who is looking: the app answers { user: { id } } or { id }, the partner { profile: { id } }. */
  "viewer.me": op("GET", () => "/api/users/me", () => "/me/profile"),

  // ── Guests ─────────────────────────────────────────────────────────────
  "guests.pending": op("GET", (p) => `${E(p)}/pending-attendees`, (p) => `${M(p)}/pending-attendees`),
  /** Waiting places whose card is charged only on approval. No partner route yet. */
  "guests.cardRequests": op("GET", (p) => `${E(p)}/card-requests`, null),
  "guests.sources": op("GET", (p) => `${E(p)}/integrations/attendee-sources`, (p) => `${M(p)}/integrations/attendee-sources`),
  "guests.decide": op(
    "POST",
    (p) => `${E(p)}/attendees/${need(p.attendanceId, "attendanceId")}/${need(p.action, "action")}`,
    (p) => `${M(p)}/attendees/${need(p.attendanceId, "attendanceId")}/${need(p.action, "action")}`,
  ),
  "guests.rename": op(
    "PATCH",
    (p) => `${E(p)}/attendees/${need(p.attendanceId, "attendanceId")}/name`,
    (p) => `${M(p)}/attendees/${need(p.attendanceId, "attendanceId")}/name`,
  ),
  "guests.remove": op(
    "POST",
    (p) => `${E(p)}/attendees/${need(p.attendanceId, "attendanceId")}/remove`,
    (p) => `${M(p)}/attendees/${need(p.attendanceId, "attendanceId")}/remove`,
  ),
  "guests.add": op("POST", (p) => `${E(p)}/add-attendees`, (p) => `${M(p)}/add-attendees`),
  "guests.recentInvitees": op("GET", (p) => `${E(p)}/recent-invitees`, (p) => `${M(p)}/recent-invitees`),
  "guests.regulars": op("GET", (p) => `${C(p)}/frequent-attendees`, (p) => `${M(p)}/frequent-attendees`),
  "invitations.list": op("GET", (p) => `${E(p)}/invitations`, (p) => `${M(p)}/invitations`),
  "invitations.send": op("POST", (p) => `${E(p)}/invitations`, (p) => `${M(p)}/invitations`),
  "invitations.resend": op(
    "POST",
    (p) => `${E(p)}/invitations/${need(p.invitationId, "invitationId")}/resend`,
    (p) => `${M(p)}/invitations/${need(p.invitationId, "invitationId")}/resend`,
  ),
  "email.eventPreview": op("GET", (p) => `${E(p)}/email-templates/event/preview`, (p) => `${M(p)}/email-templates/event/preview`),
  "email.updatePreview": op("POST", (p) => `${E(p)}/update-email-preview`, (p) => `${M(p)}/update-email-preview`),
  "broadcasts.list": op("GET", (p) => `${E(p)}/broadcasts`, (p) => `${M(p)}/broadcasts`),
  "broadcasts.send": op("POST", (p) => `${E(p)}/broadcasts`, (p) => `${M(p)}/broadcasts`),
  "broadcasts.read": op(
    "GET",
    (p) => `${E(p)}/broadcasts/${need(p.broadcastId, "broadcastId")}`,
    (p) => `${M(p)}/broadcasts/${need(p.broadcastId, "broadcastId")}`,
  ),

  // ── The door ───────────────────────────────────────────────────────────
  "checkIn.summary": op("GET", (p) => `${E(p)}/check-in/summary`, (p) => `${M(p)}/check-in/summary`),
  "checkIn.checkIn": op("POST", (p) => `${E(p)}/check-in`, (p) => `${M(p)}/check-in`),
  "checkIn.undo": op("POST", (p) => `${E(p)}/check-in/undo`, (p) => `${M(p)}/check-in/undo`),
  "checkIn.scan": op("POST", (p) => `${E(p)}/check-in/scan`, (p) => `${M(p)}/check-in/scan`),

  // ── Tickets soon (docs/features/tickets-soon.md in the backend) ───────
  // App only for now: the partner contract has no sign-up routes yet, so a
  // partner site hides the Sign-up opens tile and card (supports() is false).
  "signup.update": op("PUT", (p) => `${E(p)}/signup`, null),
  "signup.open": op("POST", (p) => `${E(p)}/signup/open`, null),
  "signup.preview": op("POST", (p) => `${E(p)}/signup/preview`, null),
  "signup.interestList": op("GET", (p) => `${E(p)}/interest-list`, null),

  // ── Money ──────────────────────────────────────────────────────────────
  /** The app's community ledger; the partner's is narrowed to this event (finances). */
  "sales.list": op("GET", (p) => `${C(p)}/sales`, (p) => `${M(p)}/sales`),
  /** Refunds: the app's need Manage payouts in the community; the partner's are scoped to this event's sales. */
  "sales.refund": op("POST", (p) => `${C(p)}/sales/${need(p.saleId, "saleId")}/refund`, (p) => `${M(p)}/sales/${need(p.saleId, "saleId")}/refund`),
  "sales.refundOrder": op("POST", (p) => `${C(p)}/sales/refund-order`, (p) => `${M(p)}/sales/refund-order`),
  /** The Ledger tab: every money movement of this event (EventLedgerPanel). */
  "event.ledger": op("GET", (p) => `/api/events/${need(p.eventId, "eventId")}/ledger`, (p) => `${M(p)}/ledger`),

  // ── Affiliate links (EventReferralsPanel) ──────────────────────────────
  // The app keys them by community and event; the partner by its own event.
  "referrals.list": op("GET", (p) => `${C(p)}/referrals/events/${need(p.eventId, "eventId")}`, (p) => `${M(p)}/referrals`),
  /** Body { ownerUserId, commissionPct, label } in both. */
  "referrals.create": op("POST", (p) => `${C(p)}/referrals/events/${need(p.eventId, "eventId")}`, (p) => `${M(p)}/referrals`),
  "referrals.disable": op(
    "DELETE",
    (p) => `${C(p)}/referrals/events/${need(p.eventId, "eventId")}/${need(p.linkId, "linkId")}`,
    (p) => `${M(p)}/referrals/${need(p.linkId, "linkId")}`,
  ),
  "referrals.enable": op(
    "PATCH",
    (p) => `${C(p)}/referrals/events/${need(p.eventId, "eventId")}/${need(p.linkId, "linkId")}/enable`,
    (p) => `${M(p)}/referrals/${need(p.linkId, "linkId")}/enable`,
  ),

  // ── Reviews (EventReviewsPanel) ────────────────────────────────────────
  "reviews.list": op("GET", (p) => `/api/events/${need(p.eventId, "eventId")}/manage/reviews`, (p) => `${M(p)}/reviews`),
  "reviews.update": op(
    "PATCH",
    (p) => `/api/events/${need(p.eventId, "eventId")}/manage/reviews/${need(p.reviewId, "reviewId")}`,
    (p) => `${M(p)}/reviews/${need(p.reviewId, "reviewId")}`,
  ),
  "reviews.settings": op("PATCH", (p) => `/api/events/${need(p.eventId, "eventId")}/manage/reviews-settings`, (p) => `${M(p)}/reviews-settings`),

  // ── Where the event is listed ──────────────────────────────────────────
  "listing.list": op("GET", (p) => `/api/event-listings/event/${need(p.eventId, "eventId")}`, (p) => `${M(p)}/listing`),
  "listing.setVisibility": op(
    "PATCH",
    (p) => `/api/event-listings/${need(p.listingId, "listingId")}/visibility`,
    // The partner's listing is the site's own: no id in the path.
    (p) => `${M(p)}/listing/visibility`,
  ),
  "listing.setStatus": op(
    "PATCH",
    (p) => `/api/event-listings/${need(p.listingId, "listingId")}/status`,
    (p) => `${M(p)}/listing/status`,
  ),
  "listing.pauseAll": op("POST", (p) => `/api/event-listings/event/${need(p.eventId, "eventId")}/pause-all`, (p) => `${M(p)}/listings/pause-all`),
  /** Listing the event in another community is Cobuntu-app work. */
  "listing.selfList": op("POST", () => "/api/event-listings/self-list", null),
  "listing.request": op("POST", () => "/api/event-listings/request", null),

  // ── A venue booking ────────────────────────────────────────────────────
  "privateHire.read": op("GET", (p) => `${E(p)}/private-hire`, (p) => `${M(p)}/private-hire`),
  "privateHire.depositCheckout": op("POST", (p) => `${E(p)}/private-hire/deposit-checkout`, (p) => `${M(p)}/private-hire/deposit-checkout`),
  "privateHire.chargeFinalInvoice": op(
    "POST",
    (p) => `${E(p)}/private-hire/charge-final-invoice`,
    (p) => `${M(p)}/private-hire/charge-final-invoice`,
  ),

  // ── The Integrations tab ───────────────────────────────────────────────
  /** The tab's own subtree (`path` "", "/luma/connect", "/shotgun/history" ...). Same subtree in the contract. */
  "integrations.tab": op("GET", (p) => `${E(p)}/integrations${sub(p)}`, (p) => `${M(p)}/integrations${sub(p)}`),
  /** Connecting an account (Shotgun, Google Calendar): Cobuntu-app work. */
  "integrations.communityPlatforms": op("GET", (p) => `${C(p)}/event-platforms${sub(p)}`, null),
  "integrations.myAccount": op("GET", (p) => `/api/users/me/integrations${sub(p)}`, null),

  // ── Supplied by the host app's config on a partner site ────────────────
  "community.stripeConnected": op("GET", (p) => `${C(p)}/stripe/connected`, null),
  "viewer.stripeStatus": op("GET", () => "/api/users/me/stripe/status", null),
  "community.uploadEventImage": op("POST", (p) => `${C(p)}/event-images`, null),
  // A gallery video (lib/eventVideos.ts): both places have these two, outside
  // the event's manage prefix, like the photo upload is on the app.
  "community.eventVideoSession": op("POST", (p) => `${C(p)}/event-videos/upload-session`, () => "/me/event-videos/upload-session"),
  "community.eventVideoComplete": op("POST", (p) => `${C(p)}/event-videos/upload-complete`, () => "/me/event-videos/upload-complete"),
  "community.eventImageRules": op("GET", (p) => `${C(p)}/event-image-rules`, null),
  "tags.search": op("GET", () => "/api/events/search-tags", null),
  "tags.create": op("POST", () => "/api/tags", null),
} satisfies Record<string, Operation>;

export type EventManageOp = keyof typeof OPERATIONS;

export type Query = Record<string, string | number | boolean | null | undefined>;

/** fetch's own options, plus a query string built for you (null and undefined are left out). */
export type ClientInit = RequestInit & { query?: Query };

export interface EventManageClient {
  readonly kind: "platform" | "partner";
  /** Whether this place has the operation at all (hide the control when not). */
  supports(op: EventManageOp): boolean;
  /** The full URL, for the few callers that hand a URL on (a form editor, a preview). */
  url(op: EventManageOp, params: OpParams, query?: Query): string;
  /**
   * fetch, with the URL taken from the operation. The method defaults to the
   * operation's; the auth headers are always added (the caller's own headers
   * win), and a string body gets a JSON Content-Type. Answers like fetch:
   * check `res.ok`.
   */
  fetch(op: EventManageOp, params: OpParams, init?: ClientInit): Promise<Response>;
  /** The auth headers the requests carry. */
  authHeaders(): Record<string, string>;
}

function withQuery(url: string, query?: Query): string {
  if (!query) return url;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== null && v !== undefined) qs.set(k, String(v));
  const s = qs.toString();
  return s ? `${url}${url.includes("?") ? "&" : "?"}${s}` : url;
}

function flatHeaders(h: HeadersInit | undefined): Record<string, string> {
  if (!h) return {};
  if (typeof Headers !== "undefined" && h instanceof Headers) return Object.fromEntries(h.entries());
  if (Array.isArray(h)) return Object.fromEntries(h);
  return { ...(h as Record<string, string>) };
}

function notSupported(): Response {
  return new Response(JSON.stringify({ error: "Not available here", code: "NOT_SUPPORTED" }), {
    status: 404,
    headers: { "Content-Type": "application/json" },
  });
}

function makeClient(
  kind: "platform" | "partner",
  base: (communityTag: string) => string,
  pathOf: (o: Operation) => Operation["partner"],
  authHeaders: () => Record<string, string>,
  fetchImpl?: typeof fetch,
): EventManageClient {
  const f = (input: string, init: RequestInit) => (fetchImpl ?? fetch)(input, init);
  const url = (name: EventManageOp, params: OpParams, query?: Query) => {
    const path = pathOf(OPERATIONS[name]);
    if (!path) throw new Error(`eventManageClient: "${name}" is not available on the ${kind} client`);
    return withQuery(`${base(params.communityTag)}${path(params)}`, query);
  };
  return {
    kind,
    supports: (name) => pathOf(OPERATIONS[name]) !== null,
    url,
    authHeaders: () => authHeaders(),
    async fetch(name, params, init = {}) {
      if (!pathOf(OPERATIONS[name])) return notSupported();
      const { query, headers, ...rest } = init;
      return f(url(name, params, query), {
        ...rest,
        method: rest.method ?? OPERATIONS[name].method,
        headers: {
          ...(typeof rest.body === "string" ? { "Content-Type": "application/json" } : {}),
          ...authHeaders(),
          ...flatHeaders(headers),
        },
      });
    },
  };
}

/**
 * Cobuntu's own apps: the app's routes on `apiBaseUrl` (absolute for the
 * admin, empty for the community app's same-origin cookie session).
 */
export function platformClient(cfg: {
  apiBaseUrl: string;
  authHeaders: () => Record<string, string>;
  fetchImpl?: typeof fetch;
}): EventManageClient {
  return makeClient("platform", () => cfg.apiBaseUrl ?? "", (o) => o.platform, cfg.authHeaders, cfg.fetchImpl);
}

/**
 * A partner site: the v1 contract under `base(communityTag)`, which is the
 * site's own server proxy (tejahouse.com: "/api/cobuntu", which adds the
 * secret key and the member's session and forwards to
 * /api/v1/communities/tejahouse/...).
 */
export function partnerClient(cfg: {
  base: (communityTag: string) => string;
  authHeaders?: () => Record<string, string>;
  fetchImpl?: typeof fetch;
}): EventManageClient {
  return makeClient("partner", cfg.base, (o) => o.partner, cfg.authHeaders ?? (() => ({})), cfg.fetchImpl);
}

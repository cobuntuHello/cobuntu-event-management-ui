import type * as React from "react";
import type { CreateOutcome, CreateStepId, MemberFeeModel, SubmitAction } from "@cobuntu/management-ui-shared";
import type { CategoryOption } from "../components/CategoryPickerRow";
import type { EventCreateWizardCopy } from "./i18n";
import type { EventImageRules, UploadedEventImage } from "../lib/eventImages";
import type { PresetPrices, QuickTier } from "../components/PriceEditModal/presets";

/**
 * EventCreateWizard's contract with its host.
 *
 * The wizard owns the flow (steps, validation, the create body, drafts, gates)
 * and the markup. The host owns everything the wizard must not know about:
 * where the API is and how it authenticates (`transport`), where links go and
 * how to follow them (`navigation`), and what the words are (`copy`).
 *
 * The community app passes its same-origin /api/* calls and Next router;
 * Cobuntu Embed passes its public v1 calls and the site's own routes.
 */

/** An unfinished wizard, as the "Continue where you left off" step lists it. */
export interface EventDraftSummary {
  id: string;
  kind: "event";
  name: string | null;
  /** Where they stopped. Null for drafts written before the pointer existed. */
  draftStep: string | null;
  /** ISO timestamp. */
  updatedAt: string;
  /** Set when the draft is being built for the community rather than the person. */
  communityId: string | null;
}

/** A stored draft row. Everything is optional by design: resume fails soft. */
export interface EventDraftRow {
  id?: string;
  communityId?: string | null;
  draftStep?: string | null;
  [key: string]: unknown;
}

/** What autosave writes: the fields worth keeping between keystrokes. */
export type EventDraftSnapshot = Record<string, unknown>;

/** A fee package (arrangement) the member may host under. `rate` is 0..1. */
export interface EventFeePackage {
  id: string;
  name: string;
  description: string | null;
  rate: number;
}

export interface MemberStripeStatus {
  connected: boolean;
  chargesEnabled: boolean;
}

export interface EventWizardPermissions {
  /** EVENTS_MANAGE in this community: may create on the community's behalf. */
  eventsCreate: boolean;
}

export interface EventWizardTier {
  id: string;
  name: string;
}

export interface EventWizardTag {
  id: string;
  name: string;
  searchName?: string;
}

/** The answer to a draft save. A 409 means the row is no longer a draft. */
export type SaveDraftResult = { ok: true } | { ok: false; status: number };

/** The create call's answer. */
export type RequestListingResult = { ok: true } | { ok: false; status?: number; message?: string };

export type CreateEventResult =
  | { ok: true; event: { id: string; slug?: string | null; [key: string]: unknown } }
  | {
      ok: false;
      status?: number;
      /** Machine code from the API, e.g. "STRIPE_REQUIRED". */
      code?: string;
      /** Human message from the API (`error` or `message`). */
      message?: string;
    };

/**
 * Every network call the wizard makes, as async functions.
 *
 * Each maps 1:1 onto an existing endpoint (see the plan doc's table). The
 * functions are bound to the community and the signed-in member by the host;
 * none of them takes a community tag.
 */
export interface EventCreateWizardTransport {
  /** The member's unfinished event drafts in this community. */
  listDrafts(): Promise<EventDraftSummary[]>;
  /** One draft, or null when it cannot be read (the wizard then opens empty). */
  getDraft(id: string): Promise<EventDraftRow | null>;
  /**
   * Upsert the draft row `id` (the wizard mints it; it is the idempotency key).
   * `keepalive` is set for the flush on page hide.
   */
  saveDraft(id: string, snapshot: EventDraftSnapshot, opts?: { keepalive?: boolean }): Promise<SaveDraftResult>;
  /** Delete a draft. Resolve when deleted or already gone (404); throw otherwise. */
  deleteDraft(id: string): Promise<void>;
  /** Fee packages for a personal listing (productType EVENT). Empty when none. */
  myPackages(): Promise<EventFeePackage[]>;
  /** The member's OWN Stripe (paid events pay out to the member). */
  stripeStatus(): Promise<MemberStripeStatus>;
  /** Only called when the host does not pass `canCreateForCommunity`. */
  permissions(): Promise<EventWizardPermissions>;
  /** Event categories of this community. Empty hides the picker. */
  categories(): Promise<CategoryOption[]>;
  /** Membership tiers (segments/public), for the access step and member pricing. */
  tiers(): Promise<EventWizardTier[]>;
  searchTags(query: string): Promise<EventWizardTag[]>;
  createTag(name: string): Promise<EventWizardTag>;
  /** POST the create body (see buildCreateEventBody) and report the result. */
  createEvent(body: Record<string, unknown>): Promise<CreateEventResult>;
  /**
   * Creation wizard v2 (flow="v2"): ask the community to list an event that
   * already exists, under the package the host picked. The app posts it to
   * POST /api/event-listings/request { eventId, communityTag, packageId }.
   * Required for flow="v2" with a personal event; unused by v1.
   */
  requestListing?(body: { eventId: string; communityTag: string; packageId: string | null }): Promise<RequestListingResult>;
  /** PUT donation settings on the new event. Best effort: a throw only warns. */
  saveDonations(eventId: string, payload: Record<string, unknown>): Promise<void>;
  /**
   * Write the event's member prices (T-448) once it exists: POST each row to
   * /api/communities/:tag/events/:eventId/member-pricing. Optional: without it
   * the wizard posts them itself through the config's apiBaseUrl (same origin
   * by default). A throw tells the host in the wizard that the prices were
   * not saved (and calls onItemPricesNotSaved("failed")); the event stands.
   */
  saveItemMemberPricing?(eventId: string, rows: Array<{ segmentId: string; mode: string; value?: number }>): Promise<unknown>;
  /**
   * Upload one cropped event image (a data URL) under the community's image
   * rules: backend POST /communities/:tag/event-images, or v1
   * me/event-images for Embed. `confirmed` is the uploader's tick. Optional:
   * without it the wizard keeps the single inline cover and no gallery.
   * Reject with the backend's message (and `code`) so the editor can show it.
   */
  uploadEventImage?(image: string, opts: { confirmed: boolean }): Promise<UploadedEventImage>;
}

/** Props a host's link component receives (see `navigation.renderLink`). */
export interface WizardLinkProps {
  href: string;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
  "aria-label"?: string;
  onClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
  onMouseEnter?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
  onMouseLeave?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
}

export interface EventCreateWizardHrefs {
  /** The events list: breadcrumb parent and the default Cancel target. */
  events: string;
  /** Where a member connects their own Stripe. */
  connectStripe: string;
  /**
   * Where a leader connects the COMMUNITY's Stripe (the admin app's
   * /<community>/connect-stripe). A community-owned event pays out to the
   * community, so its paid gate links here, never to `connectStripe`: that is
   * the member's own account, already connected for most leaders, and sending
   * them there was a loop (Impact Hub Porto, 26 Nov 2026). Omitted → the gate
   * explains but offers no link.
   */
  connectCommunityStripe?: string;
  /** "How it works" (selling in this community). Empty hides the button. */
  howItWorks: string;
  /** The selling guide linked from the first-time explainer. */
  sellingGuide: string;
  /** "Read the full guide" in the first-time explainer. */
  fullGuide: string;
  /** A fresh create flow ("Create another event"). */
  createAnother: string;
  viewEvent: (slugOrId: string) => string;
  manageEvent: (slugOrId: string) => string;
  /** The listing review thread for a pending listing. */
  reviewListing: (slugOrId: string) => string;
  /** Cobuntu Premium, for the package step's upsell (flow="v2"). Omit to hide it. */
  premium?: string;
  /**
   * Where Done goes on the "it's live" step (flow="v2", community-owned).
   * Omitted, it opens the event page. The admin app passes its events list:
   * the public page is one of the step's own buttons, and Done there means
   * "back to my back office".
   */
  done?: string;
}

/** What onDone receives once the event exists. */
export interface EventCreateWizardResult {
  event: { id: string; slug: string; name: string };
  /** What happened to the listing: published, pending, unlisted, saved. */
  outcome: CreateOutcome;
  /** The button pressed. */
  action: SubmitAction["kind"];
  ownership: "community" | "personal";
  /** Answers to `extraSteps`, keyed by step id. Never sent to Cobuntu. */
  extraValues: Record<string, unknown>;
}

export interface EventCreateWizardNavigation {
  hrefs: EventCreateWizardHrefs;
  /** Follow an href (the host router). Default: window.location.assign. */
  navigate?: (href: string) => void;
  /** Render a link (e.g. next/link). Default: a plain <a>. */
  renderLink?: (props: WizardLinkProps) => React.ReactNode;
  /** Cancel on the first step. Default: navigate(hrefs.events). */
  onCancel?: () => void;
  /** Called once the event is created, before the confirmation step shows. */
  onDone?: (result: EventCreateWizardResult) => void;
  /**
   * Open a draft from the Continue step. The app navigates to its own
   * `?draft=` URL; omitted, the wizard resumes it in place.
   */
  onResumeDraft?: (draft: { id: string; draftStep: string | null }) => void;
  /**
   * Whether the breadcrumb's back arrow should pop browser history rather than
   * follow its href (the app: when there is in-app history to go back to).
   * Default: never.
   */
  shouldUseHistoryBack?: () => boolean;
  /**
   * Open every "Connect Stripe" in a NEW TAB instead of leaving the form
   * (0.109.2). Leaving loses the answers a draft does not keep: a saved draft
   * holds the name, description and dates, not the photos, the category or
   * the tickets, so a host who came back from Stripe met a form that looked
   * restarted. In a new tab nothing is left, and the wizard asks Stripe again
   * each time its tab is shown, so Paid entry opens as soon as the account is
   * ready. Default (unset): leave the page, as before.
   */
  connectStripeInNewTab?: boolean;
}

/** A host-defined step appended after the last Cobuntu step, before submit. */
export interface EventCreateWizardExtraStep<V = unknown> {
  /** Unique, and not one of the built-in step ids. */
  id: string;
  /**
   * Put THIS step after a named built-in step, overriding `extraStepsAfter`.
   *
   * `extraStepsAfter` moves the whole block, which is all a host needed while
   * its steps were one group of questions. A venue's flow is not: the room and
   * the date belong early, because everything after them is priced off them,
   * while a review of what has been chosen can only be last. `"end"` puts it
   * after every built-in step, which is where a checkout goes.
   *
   * Omitted, the step travels with the block, so existing hosts are unchanged.
   */
  after?: string;
  /** The name on the progress rail. */
  label: string;
  /** Page heading on this step. */
  title: string;
  subtitle?: string;
  render: (ctx: {
    value: V | undefined;
    onChange: (next: V) => void;
    /** True once the person tried to leave the step with it invalid. */
    showErrors: boolean;
    disabled: boolean;
  }) => React.ReactNode;
  /** Return an error message to block Next / submit, or null when valid. */
  validate?: (value: V | undefined) => string | null;
}

/**
 * Branding for a host that is not the community app. Each value becomes the
 * CSS variable the wizard already reads; anything omitted is inherited.
 * Setting a theme also brands the portalled modals (they mount inside the
 * wizard's themed wrapper instead of on document.body).
 */
export interface EventCreateWizardTheme {
  textColor?: string;
  bgColor?: string;
  brandColor?: string;
  /** Text on brand-coloured fills. */
  brandContrast?: string;
  primaryButtonBg?: string;
  buttonRadius?: string;
  cardRadius?: string;
  headingFont?: string;
  bodyFont?: string;
}

export interface EventCreateWizardCommunity {
  tag: string;
  id: string;
  name: string;
  iconUrl?: string | null;
  /** The community's payments capability; undefined when unknown (permissive). */
  payments?: { connected: boolean; chargesEnabled: boolean };
  /** What Cobuntu charges this community for events (0..1). */
  platformFeeRate?: number;
  /** The member-event fee model; null when member listing is off. */
  memberFeeModel: MemberFeeModel | null;
  /** Whether member event submissions are reviewed before going live. */
  memberRequireApproval: boolean;
  /**
   * The community's own cancellation terms, when it publishes some (T-296).
   *
   * Present means the HOST DOES NOT CHOOSE a refund policy: a venue owns its
   * terms and every event booked there inherits them, so the settings step
   * STATES them instead of offering a picker. The backend copies the same
   * policy onto the event at creation, so this is a display of what will
   * happen rather than a second source of truth.
   *
   * Absent or empty leaves the existing picker exactly as it was, which is
   * every community that has not set house terms.
   */
  refundBands?: { days: number; pct: number }[] | null;
  /** Names the house in that statement, e.g. "TEJÁ's cancellation terms". */
  refundTitle?: string;
  /**
   * What a host reads on the ownership step when `ownershipMode="personalOnly"`
   * (see EventCreateWizardProps). A venue that never offers community ownership
   * still needs that first screen to say something — this is where it names
   * whatever perk the host's own tier carries (a discount, free equipment,
   * whatever the community decided), since the two-card choice it used to show
   * instead is gone.
   */
  ownershipPerksNote?: React.ReactNode;
  /**
   * The community's rules for event images (its storefront config's
   * eventImageRules; `readEventImageRules` reads it). Null or absent = none.
   * Applied by the image editor before upload; the backend applies them again.
   */
  eventImageRules?: EventImageRules | null;
  /**
   * The shape the photos editor frames every event image to, width / height
   * (0.8 = 4:5 portrait, Instagram's portrait post). Absent = square, as
   * event images always were. Becomes config.eventImageAspect.
   */
  eventImageAspect?: number;
}

/** Why the event's member prices were not saved (see onItemPricesNotSaved). */
export type ItemPricesNotSavedReason = "failed" | "notListed";

export interface EventCreateWizardProps {
  community: EventCreateWizardCommunity;
  /** The signed-in member, for the ownership card's avatar. */
  viewer?: { name?: string | null; profileImage?: string | null };
  /**
   * The seller has an active Cobuntu Premium subscription (Premium Phase 3):
   * Cobuntu charges them no member seller fee, only Stripe's processing. The
   * host knows it (users.isPremium); omitted, the member pays the Free fee.
   */
  sellerPremium?: boolean;
  /**
   * The event's member prices (T-448) staged on the tickets step were NOT
   * saved. The wizard already tells the host in place ("failed": set them in
   * the event's Pricing tab; "notListed": send the listing request first, as
   * that tab only prices a listed event); this lets the app log it or remind
   * them later.
   *   "failed":    the write after create was refused or did not reach core.
   *   "notListed": a host's own event left the flow without asking the
   *                community to list it; member prices only exist for an
   *                event listed in that community.
   */
  onItemPricesNotSaved?: (reason: ItemPricesNotSavedReason) => void;
  transport: EventCreateWizardTransport;
  navigation: EventCreateWizardNavigation;
  copy?: EventCreateWizardCopy;
  /**
   * `"choice"` (default): a leader with permission sees the community-vs-
   * personal toggle, as today.
   *
   * `"personalOnly"`: the ownership step still exists — a venue that never
   * offers community ownership still gets to use its first screen — but shows
   * ONE card, always "personal", with nothing to choose. The backend was
   * already never offered anything but personal ownership for a host like
   * this; what changes is the UI stops presenting a choice it would have
   * refused. Pair with `community.ownershipPerksNote` so the screen says
   * something rather than standing in for a removed control.
   *
   * `"communityOnly"`: the mirror image. The host reached this form ONLY
   * through a create role (EVENTS_MANAGE): member hosting is off in the
   * community, or their tier may not host. They create for the community and
   * nothing else, so the step shows ONE card, always "community", plus a line
   * saying so, and the first-time "It's yours" pop-up is skipped (it describes
   * hosting as yourself). The backend refuses a personal event here anyway.
   * Only meaningful with `canCreateForCommunity` true.
   */
  ownershipMode?: "choice" | "personalOnly" | "communityOnly";
  /**
   * No-op, kept so hosts that pass it still compile. It added a "Member
   * prices" step after Pricing; member prices are now set once for the whole
   * event from the tickets step's "Member prices" row (T-448), and each ticket
   * can keep its own, so a separate step would be a second place to set them.
   */
  withMemberPricesStep?: boolean;
  extraSteps?: EventCreateWizardExtraStep<any>[];
  /**
   * Where `extraSteps` go: right after this built-in step id (e.g. "details").
   * Omitted, or an id not in this flow, they stay after the last Cobuntu step,
   * as before. Opt-in, so no other host changes.
   */
  extraStepsAfter?: string;
  /**
   * Drop the arrangement step when it holds no decision.
   *
   * The step exists to name the commission a personal seller goes up under,
   * and it is unconditional precisely so a seller with one package still sees
   * what they are paid. A venue whose hosts hire a room has the opposite
   * problem: the flow ends on a screen about ticket commission when the thing
   * the host is about to owe money for is the room, and the arrangement was
   * never theirs to pick.
   *
   * SELF-LIMITING, on purpose. It is honoured only while the seller has at
   * most one package to go up under, because the wizard auto-selects a lone
   * package and submits happily without the step. With two or more the step
   * comes back whatever this says: hiding a real choice would leave `needsPackage`
   * true forever and block the submit button with no way to satisfy it.
   */
  hideArrangementStep?: boolean;
  /**
   * Built-in steps to leave out of this flow. For a venue's private hire there
   * is nothing to sell, so the host passes `["commerce"]` and never sees ticket
   * tiers, entry types or donations.
   *
   * Only steps whose form state is already valid untouched may go: "commerce"
   * seeds a free, published "Standard" tier, so an event created without the
   * step is a plain free RSVP event, exactly what an untouched step submits.
   * "settings" (Policies) qualifies too: every value on it starts at the
   * server's own default (approval off, listed, attendee list and address
   * public, the standard refund window). The create sends the first four
   * as those defaults when the step is never shown, and sends no refund
   * policy at all, which the server reads as the standard one.
   * "details" can never be hidden (it is the event), and the host's own
   * `extraSteps` are not built-in steps. Read on every render, so it may change
   * while the wizard is mounted (a choice made before it, for instance).
   *
   * flow="v2" honours only "ownership", and only while `ownershipMode` pins
   * the owner ("communityOnly" or "personalOnly"): the step is then one card
   * with nothing to choose. The admin app passes it, since everything made
   * there is the community's. With a real choice the step stays.
   */
  hideSteps?: CreateStepId[];
  /**
   * v1 flow, for host apps (TEJÁ): the event-wide rows on the pricing step.
   * The event's own sign-up form, asked by every ticket that has none of its
   * own (T-421), and the event's capacity shared by every ticket
   * (T-422/T-440), both sent with the create. v2's tickets step always has
   * them. Off by default.
   */
  eventWideRows?: boolean;
  /**
   * v1 flow, for host apps (TEJÁ): what the pricing ("commerce") step draws.
   *
   * "presets" (default): the classic step, three entry-type cards over the
   * ticket list, exactly as before.
   *
   * "sections": the v2 tickets step's sections in its place: Tickets,
   * Donations, Registration (the event's capacity, its own sign-up form,
   * approval) and Ticket extras (member prices, "What buyers get"). Same form
   * state and the same create body as the classic step; the event's capacity
   * and sign-up form are sent with the create as with `eventWideRows`, and
   * member prices are offered whatever `ownershipMode` says, with their
   * "amount off larger than a ticket" check holding Next on this step.
   *
   * flow="v2" ignores it: v2 always draws its own tickets step.
   */
  ticketsLayout?: "presets" | "sections";
  /** v1 flow, for host apps (TEJÁ): a price box on each ticket card of the pricing step. Off by default. */
  inlineTierPrice?: boolean;
  /**
   * v1 flow, for host apps (TEJÁ): suggested prices a ticket starts with,
   * e.g. `{ paid: 11, pwyw: { suggested: 10, min: 5 } }`. Unset by default:
   * a paid ticket starts blank (the package never makes up an amount).
   */
  presetPrices?: PresetPrices;
  /** v1 flow, for host apps (TEJÁ): one-tap tickets, e.g. `[{ name: "Early bird", price: 7 }]`. Unset by default. */
  quickTiers?: QuickTier[];
  /**
   * Grey out Next while the host step on screen is invalid, instead of
   * letting it be pressed and answering with an error.
   *
   * The default stays "press it and find out", which is right where the
   * missing answer is one field among many and the error can point at it. It
   * is wrong on a step that is ONE compound choice: a venue's date step is
   * not valid until a day, a length and a start time are all in, and pressing
   * Next to be told "pick a start time" when the start times are the thing
   * filling the screen is a worse answer than the button simply not being
   * ready yet.
   *
   * EXTRA STEPS ONLY. The built-in steps validate on leaving (a details form
   * with thirty fields would sit behind a dead button with no clue which one
   * is wrong), and this does not touch them.
   */
  disableNextOnInvalidExtraStep?: boolean;
  theme?: EventCreateWizardTheme;
  /**
   * Where portalled layers mount. "inline" (default) mounts them inside the
   * wizard root, so the scoped prebuilt stylesheet and a theme reach them;
   * "body" keeps document.body (the community app, whose modals stay light).
   */
  portal?: "inline" | "body";
  googleMapsApiKey?: string;
  /**
   * The API the form's own reads go to, for a host whose API is NOT its
   * same origin with a cookie session (the admin app: another host, Bearer
   * token). Omitted, the wizard keeps "" and no headers, as the community app
   * needs.
   *
   * What reads it on create: the member-pricing memberships list (the
   * "Member prices" row and a ticket's own prices) and the event's member
   * prices write when the transport has no saveItemMemberPricing. Every other
   * config-driven call needs a saved event and does not run in the wizard.
   */
  api?: { baseUrl: string; authHeaders: () => Record<string, string> };
  /**
   * EVENTS_MANAGE, when the host already knows it (the app reads it from its
   * membership context). Omitted, the wizard asks transport.permissions().
   */
  canCreateForCommunity?: boolean;
  /**
   * Unfinished drafts, when the host resolved them before render (the app does,
   * on the server, so the opening step is right on first paint). Omitted, the
   * wizard asks transport.listDrafts() and waits for the answer.
   */
  initialDrafts?: EventDraftSummary[];
  /** The draft being continued (the app's ?draft=). */
  draftId?: string | null;
  /** Where they were when they last moved (the app's ?step=). */
  draftStepFromUrl?: string | null;
  /** Mirror the step onto ?step= while continuing a draft. Default true. */
  syncStepToUrl?: boolean;
  /**
   * Creation wizard v2 (T-445): the event is created on the access step and
   * then listed (created -> package -> sent), or is live at once when the
   * community owns it. "v1" (the default) is the flow every host had before,
   * and it is a SUPPORTED flow, not a leftover: host apps build on it (TEJÁ
   * House's host form runs v1 with its own steps, copy and CSS), and v2 does
   * not run `extraSteps`. The host-app contract tests
   * (src/__tests__/hostApp.v1Contract.*.test.tsx) pin what such an app relies
   * on; a change that breaks them breaks a live host form.
   */
  flow?: "v1" | "v2";
}

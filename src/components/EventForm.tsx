"use client";

import { formTiersHavePaid } from "../lib/paidEvent";
import { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from "react";
import { Button } from "../ui/button";
import { Switch } from "../ui/switch";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogBody, DialogFooter,
} from "../ui/dialog";
import { EventTimestamps } from "../ui/event-timestamps";
import { LISTING_NAME_MAX, NAME_COUNTER_FROM, listingNameTooLong } from "../lib/listingNameLimit";
import { EventLocationsField, LocationAddButtons, addLocation, makeLocation, locationErrors, type EventLocationValue } from "../ui/event-locations-field";
import { EventTags } from "../ui/event-tags";
import { EventImagesEditor, imageKey, type EventImage } from "./EventImagesEditor";
import { DescriptionDialog, coverFromEvent, type MediaCover } from "@cobuntu/management-ui-shared";
import { markdownToPlainText } from "../lib/htmlToPlainText";
import { CategoryPickerRow, type CategoryOption } from "./CategoryPickerRow";
import {
  Users, X,
  Check, ChevronRight, ClipboardList, MapPin, FileText, Tag as TagIcon,
  PenLine, Wallet, Ticket, CreditCard, Heart, Info, Shield, ListChecks, CalendarClock, BadgePercent, CircleCheck, Banknote,
} from "lucide-react";
import type { CommunitySegment } from "./PriceEditModal/member-pricing";
import { ticketTakesMemberPricing } from "./memberPricesRow";
import { ItemMemberPricesModal } from "./ItemMemberPricesModal";
import {
  firstFlatOffOverPriceError, flatOffFreeWarning, flatOffOverPriceError, hasPaidTicket, itemMemberPricingSummary, tierMemberPricingSource, ITEM_MEMBER_PRICES_NS,
  type ItemMemberPrice, type MemberPricingSource,
} from "./itemMemberPricing";
import { capacityOutcome } from "./PriceEditModal/EventCapacitySection";
import { parseCapacity, ticketLimitLabel } from "./PriceEditModal/capacity";
import { PriceEditModal } from "./PriceEditModal";
import type { MemberPricingScope } from "./MemberPricingSection";
import type { DraftTier, DonationDraft } from "./PriceEditModal/types";
import type { MemberPricingUpsert } from "./PriceEditModal/member-pricing";
import { blankTier, blankDonation, formSummary, getSymbol, tierFormMode } from "./PriceEditModal/helpers";
import { PresetPricesContext, presetAmount, isPresetAmount, type PresetPrices, type QuickTier } from "./PriceEditModal/presets";
import { DonationsField } from "./PriceEditModal/DonationsField";
import { StripeOwnerBanner, StripeOwnerPair, StripeOwnerProvider, type StripeOwnerValue } from "../ui/stripe-owner";
import { V2Section } from "../ui/v2-section";
import { EventCapacityWindow } from "./EventCapacityWindow";
import { SignupOpensWindow } from "../signup/SignupOpensWindow";
import { formatOpensAt, SIGNUP_DEFAULT, withPriceTba } from "../signup/format";
import type { SignupDraft } from "../signup/api";
import { EventCurrencyWindow, currencyDisplayName, currencySymbolOf } from "./EventCurrencyWindow";
import { EventLocationWindow } from "./EventLocationWindow";
import {
  V2AddButton, V2Row, V2TicketRow, V2ToggleRow, V2WindowProvider, WizardMotionStyles,
} from "@cobuntu/management-ui-shared";
// `StripeRequiredWarning` deliberately not imported — see openTierModal for
// why configuring a price is the wrong moment to check a payment account.
// `useStripeStatus` IS imported now (it wasn't before this file's preset
// cards shipped): the tier-opening gate above and the "Paid entry" preset
// card gate below are different concerns. Opening the editor to look at or
// correct a price should never be blocked — that reasoning doesn't apply to
// a preset that commits to charging money, which the spec explicitly
// requires gating on a connected account. Use it ONLY for that gate; don't
// let it creep back into gating tier-opening.
import { useStripeStatus } from "./stripe-status";
import { useEventManagementConfig, useEventManageClient, useEventImageAspect, useEventImageRules, useUploadEventImage } from "../config";
import { InfoBanner, DismissibleTipBanner } from "../create-wizard/banners";
import { useEventT } from "../create-wizard/i18n";
import {
  AccessAxisControl,
  AccessSummaryCard,
  toTierAccessValue,
  fromTierAccessValue,
  ceilingFor,
  clampToCeiling,
  tierAccessConsequence,
  type TierAccessValue,
  type MembershipTier,
  PolicyRow,
  type AudienceLevel,
  RefundPolicyField,
  RefundScheduleStatement,
  type RefundBand,
  type RefundPolicyValue,
  DiscardPrompt,
  ConfirmLeaveModal,
  ValueLinesModal,
  sumValueLines,
  formatMoney,
  type ValueLine,
} from "@cobuntu/management-ui-shared";

// ─── Currencies ────────────────────────────────────────────────

const SUPPORTED_CURRENCIES = [
  { code: "EUR", name: "Euro", symbol: "€", flag: "🇪🇺" },
  { code: "USD", name: "US Dollar", symbol: "$", flag: "🇺🇸" },
  { code: "GBP", name: "British Pound", symbol: "£", flag: "🇬🇧" },
  { code: "BRL", name: "Brazilian Real", symbol: "R$", flag: "🇧🇷" },
  { code: "CHF", name: "Swiss Franc", symbol: "CHF", flag: "🇨🇭" },
  { code: "CAD", name: "Canadian Dollar", symbol: "$", flag: "🇨🇦" },
  { code: "AUD", name: "Australian Dollar", symbol: "$", flag: "🇦🇺" },
  { code: "JPY", name: "Japanese Yen", symbol: "¥", flag: "🇯🇵" },
];

function getCurrencySymbol(code: string): string {
  return SUPPORTED_CURRENCIES.find(c => c.code === code)?.symbol || code;
}

function formatPrice(amount: number, currency: string): string {
  return `${getCurrencySymbol(currency)}${amount.toFixed(2)}`;
}

// ─── Types ─────────────────────────────────────────────────────

interface Tag { id: string; name: string; }

export interface TierItem {
  localId: string;
  name: string;
  description: string;
  price: string;
  currency: string;
  capacity: string;
  isRecurring: boolean;
  recurringInterval: "monthly" | "yearly";
  /**
   * Registration form staged in the tier modal before the event exists.
   * Carried on TierItem purely so it survives the DraftTier -> TierItem
   * round-trip below; the consumer forwards it on the create payload and the
   * backend writes it with the tier. Undefined for a tier with no form.
   */
  draftForm?: { fields: any[]; stepLabels?: string[] } | null;
  /** What the ticket asks (T-421): the event's form or its own. See DraftTier.formMode. */
  formMode?: "event" | "own";
  /**
   * Community member (tier) pricing staged in the tier modal before the event
   * exists. Same reason as draftForm: this interface is a field allowlist in
   * BOTH directions, so a field not named here is dropped on every modal close.
   * Carried here so the per-segment overrides survive the DraftTier ->
   * TierItem round-trip and reach the create payload (draftTiersToCreatePayload
   * emits body.memberPricing). Undefined for a tier with no overrides.
   */
  draftMemberPricing?: MemberPricingUpsert[] | null;
  /**
   * The event's member prices or the ticket's own (T-448). Carried for the
   * same allowlist reason as draftMemberPricing; the create payload sends it
   * and only an OWN ticket sends its rows. Undefined reads as ITEM (or OWN for
   * a ticket that already has rows), see tierMemberPricingSource.
   */
  memberPricingSource?: MemberPricingSource;
  /**
   * Publish state, staged before the event exists. Same reason as draftForm:
   * this interface is a field allowlist, so a field not named here is dropped
   * on every modal close — which is what silently reset every tier to
   * published before the row toggle existed.
   */
  publishedAt?: string | null;
  /**
   * Pricing model + plan + sales window.
   *
   * All of these are configurable in the tier modal (BasicsStep offers
   * pay-what-you-want and an installment plan; ConfigStep offers a sales
   * window) and all of them are accepted by the backend's TierData on inline
   * event-tier create. They were simply not named on this interface, which is
   * a field allowlist in BOTH directions — so a host could set up PWYW or an
   * installment plan, watch the modal show it back correctly, and have the
   * whole thing vanish the moment the modal closed. Found 2026-08-09 while
   * auditing the create payloads after the photo-upload bug.
   */
  priceMode?: "fixed" | "pwyw";
  pwywMin?: string;
  installmentEnabled?: boolean;
  installmentTotal?: string;
  installmentCount?: string;
  installmentInterval?: string;
  autoScheduleEnabled?: boolean;
  salesStartAt?: string;
  salesEndAt?: string;
}

/**
 * Who may see an event's attendee roster. Mirrors the backend enum
 * `AttendeeVisibility`; the gate is enforced there, not here.
 */
export type AttendeeVisibility = "PUBLIC" | "ATTENDEES_ONLY" | "COUNT_ONLY" | "HIDDEN";

/** The four choices, in the order the picker offers them: most open first. */
export const ATTENDEE_VISIBILITY_OPTIONS: {
  /** `label`/`hint` are the English; the form renders `labelKey`/`hintKey` through the host translator. */
  value: AttendeeVisibility; label: string; hint: string; labelKey: string; hintKey: string; level: AudienceLevel;
}[] = [
  /*
   * `level` is how much of the audience each choice lets in, which is what
   * the row's meter pictures. It is declared HERE, beside the options, so the
   * scale and the wording are read and changed together -- a level set in the
   * component would drift from the option it describes the first time one of
   * these is reordered.
   *
   * COUNT_ONLY is the approximate one: "just the number" is not really fewer
   * PEOPLE seeing it, it is everyone seeing LESS. It sits at 1 because what
   * the meter answers is "how much is shared", and a bare count is the least
   * you can share without sharing nothing.
   */
  { value: "PUBLIC", label: "Everyone", hint: "Anyone who can see the event sees who is going", labelKey: "attendeeVisPublic", hintKey: "attendeeVisPublicHint", level: 3 },
  { value: "ATTENDEES_ONLY", label: "Attendees only", hint: "The list appears once someone has a ticket", labelKey: "attendeeVisAttendees", hintKey: "attendeeVisAttendeesHint", level: 2 },
  { value: "COUNT_ONLY", label: "Just the number", hint: "How many are going, but no names or faces", labelKey: "attendeeVisCount", hintKey: "attendeeVisCountHint", level: 1 },
  { value: "HIDDEN", label: "Nobody", hint: "No list and no number", labelKey: "attendeeVisHidden", hintKey: "attendeeVisHiddenHint", level: 0 },
];

/**
 * Who may see an event's PHYSICAL location. Mirrors the backend enum
 * `LocationVisibility`; the gate is enforced there, not here. The online
 * meeting link is a separate, always-attendee-only rule and is NOT covered by
 * this control.
 */
export type LocationVisibility = "PUBLIC" | "ATTENDEES_ONLY";

/** The two choices, most open first. */
export const LOCATION_VISIBILITY_OPTIONS: {
  value: LocationVisibility; label: string; hint: string; labelKey: string; hintKey: string; level: AudienceLevel;
}[] = [
  { value: "PUBLIC", label: "Everyone", hint: "Anyone who can see the event sees the address", labelKey: "locationVisPublic", hintKey: "locationVisPublicHint", level: 3 },
  { value: "ATTENDEES_ONLY", label: "Attendees only", hint: "The address appears once someone has a ticket", labelKey: "locationVisAttendees", hintKey: "locationVisAttendeesHint", level: 2 },
];

/** One location as sent to the server (Phase 2). Mirrors backend EventLocationInput. */
export interface EventLocationPayload {
  kind: "PHYSICAL" | "ONLINE";
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  url?: string | null;
  isPrimary?: boolean;
  sortOrder?: number;
}

export interface EventFormData {
  name: string;
  description: string;
  /** Community taxonomy. null = unfiled. Sub-category is only ever set with its parent. */
  categoryId: string | null;
  subCategoryId: string | null;
  /** The cover: the first of the event's images. */
  bannerUrl: string;
  /**
   * The gallery: the event's other square images after the cover, as hosted
   * URLs in order (backend docs/features/event-gallery.md). Undefined when
   * the host app has not wired image uploads, so a save leaves the gallery
   * alone; see EventImagesEditor.
   */
  media?: string[];
  /**
   * The made cover the host chose over the photos (backend
   * docs/features/listing-covers.md): one of the nine ids, or null for "the
   * first photo is the cover". Present only once the host changed it, or when
   * `initialData` carried it, so a form that never offered the picker never
   * clears a stored choice.
   */
  coverStyle?: string | null;
  startDate: Date | null;
  endDate: Date | null;
  /**
   * "Date to be announced" (T-320). When true the host chose NOT to date the
   * event yet: callers send no dates (the pickers keep their values only so
   * switching back does not lose them). The server keeps a dateless event
   * display only until a date is saved.
   */
  dateTba?: boolean;
  startTime: string;
  endTime: string;
  timezone: string;
  physicalLocation: string;
  onlineUrl: string;
  /**
   * The map pin for `physicalLocation`, when the host picked the address from
   * the Google suggestion list rather than typing it.
   *
   * Optional on the type so consumers written before this shipped still
   * type-check (same reason as `viewability` below). null means "no pin":
   * either nothing was picked, or the host hand-edited the address afterwards,
   * in which case the old pin is deliberately dropped rather than left to
   * disagree with the text.
   *
   * These were silently discarded on create until 2026-09-16 — the form
   * rendered EventLocationSelector without `onCoordinatesChange`, and the
   * selector calls it optionally, so every resolved pin went on the floor and
   * the detail page fell back to "Location to be announced".
   */
  physicalLatitude?: number | null;
  physicalLongitude?: number | null;
  /**
   * Phase 2 event-locations: the full set of locations. When present it is the
   * source of truth on the server; the flat fields above mirror its PRIMARY
   * row for back-compat. Optional so consumers from before Phase 2 type-check
   * (they keep sending just the flat fields, which the server still accepts).
   */
  locations?: EventLocationPayload[];
  // Action gate — who can RSVP (existing field, "Attendance" toggle below).
  accessibility: "PUBLIC" | "MEMBERS_ONLY";
  // View gate — who can SEE the event detail page (new, PR 8 of
  // feat/visibility-overrides). Optional on the type so callers from
  // before the rollout still type-check; the form defaults it to
  // "PUBLIC" if not provided.
  viewability?: "PUBLIC" | "MEMBERS_ONLY";
  requiresApproval: boolean;
  /**
   * Discovery gate (T-288) — may this event appear on a LIST at all.
   *
   * A SEPARATE axis from viewAccess/buyAccess above, not a fourth option on
   * them. Those answer who may SEE and who may REGISTER; this answers whether
   * the event can be FOUND by browsing. A private hire is often open to
   * anyone holding the link, which is LESS exclusive than members-only, so it
   * is not another rung on that ladder.
   *
   * Optional so callers from before the rollout still type-check; the backend
   * column defaults to true, which is today's behaviour.
   */
  listed?: boolean;
  /**
   * The event's places (T-422), when the create wizard sets them on its
   * tickets step (v2, T-440). "" = none. Edited inside the ticket editor.
   */
  eventCapacity?: string;
  /**
   * Tickets soon: when sign-up opens, from the "Sign-up opens" row on the v2
   * tickets step. Absent = opens with the event (today's behaviour). The
   * create sends it as `signup`; the manage page saves it on its own tile.
   */
  signup?: SignupDraft;
  /**
   * The event's own sign-up form (T-421), set on the v2 tickets step: asked by
   * every ticket that has none of its own, tickets added later too. null = no
   * questions. Only on the v2 slices; the manage page saves it directly.
   */
  sharedForm?: { fields: any[]; stepLabels?: string[] } | null;
  /** The host's refund policy. null = Standard (platform default window);
   *  { mode:'default', customBuyerWindowDays:0 } = no self-service refunds. */
  refundPolicy?: RefundPolicyValue;
  /**
   * What buyers get, each line with a value in cents (PBN feedback L2). The
   * event page and the order summary show them as a value stack ending with
   * the member discount from member pricing. Same editor as products.
   */
  valueLines?: ValueLine[];
  /**
   * Who may see the attendee roster on the customer-facing portal.
   *
   * Optional on the type so consumers written before this shipped still
   * type-check (same reason as `viewability`). Omitted means the server's
   * column default, PUBLIC, which is what every event did before this existed.
   *
   * The gate itself is SERVER-side (transformEvent + the v1 public API); this
   * field only carries the host's choice to the create/update payload. It has
   * no effect in the admin app or on /manage, which always ask for the roster
   * as management. See docs/features/attendee-visibility.md in the backend.
   */
  attendeeVisibility?: AttendeeVisibility;
  /**
   * Who may see the PHYSICAL location on the customer-facing portal.
   *
   * Optional on the type (same back-compat reason as `viewability` /
   * `attendeeVisibility`). Omitted means the server's column default, PUBLIC —
   * the address stays public, as every event did before this existed.
   *
   * Gate is SERVER-side (transformEvent + the v1 public API); this only
   * carries the host's choice. The online link is always attendee-only and is
   * not affected by this. See docs/features/event-locations-p1.md in the backend.
   */
  locationVisibility?: LocationVisibility;
  /**
   * Membership tiers granted view / register access.
   *
   * EMPTY means "every tier", not "nobody" - the same rule the backend applies
   * (no rows means unrestricted). Consumers send these alongside viewability /
   * accessibility; the pair is the whole answer.
   */
  viewTierIds: string[];
  buyTierIds: string[];
  tiers: TierItem[];
  /**
   * The first member-price problem the wizard must refuse on, or null: an
   * amount off for the whole event LARGER than a paid ticket's price (T-448),
   * which the backend refuses ("Creators membership gets €45 off, more than
   * Standard costs (€40). ..."). The wizard's Next on the tickets step and its
   * create both stay put and show it. Derived on every change, never stored.
   */
  memberPricingError?: string | null;
  /**
   * The event's member prices (T-448), set once on the tickets step "for the
   * whole event" and inherited by every paid ticket on ITEM. Money values in
   * the smallest unit. The create endpoint has no field for them, so the host
   * writes them once the event exists (saveItemMemberPricing; the create
   * wizard does it itself). Empty when none are set.
   */
  itemMemberPricing?: ItemMemberPrice[];
  /**
   * Event-level donation sidecar (independent of tiers). Optional on the type
   * so consumers written before donations shipped still type-check. The
   * create flow does NOT accept a donationConfig inline (unlike products); the
   * consumer sends this to `PUT /communities/:tag/events/:eventId/donations`
   * after the event is created via `donationDraftToPayload(donation)`, which
   * returns null when donations are disabled. Mirrors ProductForm.donation.
   */
  donation?: DonationDraft;
  tags: Tag[];
}

interface EventFormProps {
  /**
   * The community's own cancellation terms, when it publishes some (T-296).
   *
   * Present means the HOST DOES NOT CHOOSE: a venue owns its refund policy and
   * every event booked there inherits it, so the form states the terms instead
   * of offering a picker. The backend copies the same policy onto the event at
   * creation, so this is a display of what WILL happen, not a second source of
   * truth the form has to keep in sync.
   */
  houseRefundBands?: RefundBand[] | null;
  /** Names the house in the statement, e.g. "TEJÁ's cancellation terms". */
  houseRefundTitle?: string;
  communityTag: string;
  /**
   * The community's EVENT categories, loaded by the CONSUMER.
   *
   * Not fetched here: this form runs the create wizard without a configured
   * API base, so a fetch would quietly break embedding. The row hides itself
   * when empty, so a community with no taxonomy sees no picker rather than an
   * empty one. Mirrors ProductForm.
   */
  categories?: CategoryOption[];
  initialData?: Partial<EventFormData>;
  /**
   * The event's id: the wizard's draft row, which the created event keeps.
   * Given, the photos offer the cover picker, and the made cover shown is the
   * one the event will have (it is picked from the id). Absent, the first
   * photo is the cover, as before.
   */
  listingId?: string;
  onChange?: (data: EventFormData) => void;
  showErrors?: boolean;
  ownership?: "community" | "personal" | null;
  onOwnershipChange?: (v: "community" | "personal") => void;
  communityName?: string;
  communityIcon?: string | null;
  userName?: string;
  userAvatar?: string | null;
  /**
   * When true, the built-in Visibility + Attendance rows (viewability +
   * accessibility — the members-only community gates) are NOT rendered. Used
   * by the community-app create flow for MEMBER submissions: a member can't
   * set members-only gating (that's a community-leader capability), so the
   * consumer hides the controls and the form emits its default PUBLIC/PUBLIC.
   * Leaders creating in-context pass `false` and configure them inline.
   * Mirrors ProductForm's `hideVisibility`. The backend independently clamps
   * member submissions to PUBLIC, so this is a UI affordance, not the guard.
   */
  hideVisibility?: boolean;
  /**
   * The community's membership tiers, for the access picker. Passed in rather
   * than fetched: the form makes no API calls of its own during create, and an
   * empty list simply renders "no membership tiers yet".
   */
  membershipTiers?: MembershipTier[];
  /** Tier ids currently granted view / register access, from the listing. */
  initialViewTierIds?: string[];
  initialBuyTierIds?: string[];
  /**
   * Tailwind max-width class applied to both content sections (name/banner/
   * schedule, and the ticket tiers below it). Defaults to `max-w-3xl`
   * — the form's original fixed width, kept as the default so existing
   * consumers embedding this in a wider page shell (which was relying on
   * the form self-narrowing) don't change. A consumer whose OWN page
   * wrapper already caps the available width (e.g. a `max-w-[1080px]`
   * page shell) can pass `"max-w-none"` here to let the form fill that
   * width instead of narrowing further on top of it.
   */
  maxWidthClassName?: string;
  /**
   * Which half of the form to render, so a wizard can put pricing + approval on
   * their own step. Mirrors ProductForm's `page`:
   *   - "listing"  → the event's own details: name, banner, schedule, location,
   *                  description, tags, category, CTA.
   *   - "commerce" → ticket tiers (pricing) and the host's Require-approval gate.
   *   - "all" (default) → everything on one page, so the manage/edit drawer and
   *                  any single-page consumer are byte-identical to before.
   * The state is shared regardless of page, so a wizard can mount ONE form and
   * flip `page` between steps without losing what was typed. Community access
   * (visibility) is unaffected — it stays gated by `hideVisibility` and, in the
   * wizard, lives on its own access step.
   */
  /**
   * Creation wizard v2 (T-445) cuts the form into three steps instead:
   * "details" (today's listing slice), "tickets" (commerce plus the approval
   * and refund rows) and "access" (who can see it, who can register, what that
   * adds up to, guest list and location). The older values stay for the
   * wizard's v1 flow, which is supported for host apps (TEJÁ), and "all"
   * for the manage drawer and admin.
   */
  page?: "listing" | "commerce" | "settings" | "members" | "details" | "tickets" | "access" | "all";
  /**
   * Host apps on the v1 flow (TEJÁ): show the event-wide rows on the pricing
   * (commerce) step, the event's own sign-up form (T-421) and its capacity
   * shared by every ticket (T-422/T-440), and send both with the create. v2's
   * tickets step always has them. Off by default.
   */
  eventWideRows?: boolean;
  /**
   * Host apps on the v1 flow (TEJÁ): a price box on each ticket card while
   * Paid entry is picked, so a host sets the price without opening the
   * ticket. Off by default (the card says "Price needed").
   */
  inlineTierPrice?: boolean;
  /**
   * Host apps on the v1 flow (TEJÁ): suggested prices a ticket starts with
   * (see PresetPrices). Unset by default: a paid ticket starts blank.
   */
  presetPrices?: PresetPrices;
  /**
   * Host apps on the v1 flow (TEJÁ): one-tap tickets beside "Add ticket tier"
   * while Paid entry is picked, e.g. Early bird at EUR 7. Unset by default.
   */
  quickTiers?: QuickTier[];
  /**
   * No-op, kept so existing hosts still compile. It turned on a "Member
   * prices" step of its own and hid the row and the ticket editor's section;
   * no wizard shows that step any more (the v2 wizard never did), so hiding
   * the row only left hosts with no way to set a member price. The one place
   * now is the "Member prices" row for the whole event (T-448).
   */
  memberPricesStep?: boolean;
  /**
   * Surfaces community member (tier) pricing inside the draftMode tier wizard
   * so per-segment discount overrides can be configured at CREATE time (they
   * ride the create payload, created atomically with each tier). Community-
   * owned events only — the consumer passes its own ownership signal
   * (e.g. `ownership === "community"`). Off → the section is not rendered,
   * matching a member creating their own event. Default false. Mirrors
   * ProductForm's `showMemberPricing`.
   *
   * Since 2026-11-09 a host's own event can carry member prices for the
   * community it is submitted to; pass `memberPricingScope="seller"` with it.
   */
  showMemberPricing?: boolean;
  /** Whose member prices the tier editor sets; see PriceEditModal. Default "community". */
  memberPricingScope?: MemberPricingScope;
  /**
   * Lets the host app hand this form a USER-scoped Stripe-readiness answer it
   * already computed, instead of trusting the internal `useStripeStatus`
   * hook here — which hits the COMMUNITY-scoped, ACCESS_ADMIN_APP-gated
   * `/stripe/connected` endpoint (see the long comment on that hook). A
   * member creating their own event is never an admin of the community, so
   * that check 403s for them and the "Paid" preset card locks for every
   * member regardless of whether THEIR OWN Stripe account is ready. The
   * community app already knows the member's Stripe readiness (it computes
   * it for other member-selling flows) and passes it through here so the
   * gate asks the right question. Omitted → falls back to the internal hook,
   * unchanged from before this prop existed.
   *
   * `connectInNewTab` (0.109.2): "Continue to Stripe" opens `connectUrl` in a
   * new tab and this form stays as it is (see the create wizard's
   * `navigation.connectStripeInNewTab`). Unset: the page is left, as before.
   */
  stripeStatusOverride?: { connected: boolean; connectUrl?: string | null; copy?: StripeGateCopy; connectInNewTab?: boolean };
}

/**
 * Words for the paid/donation gate when the account it checks is not the
 * viewer's own: a COMMUNITY-owned event pays out to the community, so the tile
 * hint and the leave-for-Stripe pop-up say the community needs Stripe, and the
 * host's connectUrl opens the community's Stripe setup. Each field omitted
 * keeps the form's own wording.
 */
export interface StripeGateCopy {
  /** Under the locked "Paid entry" tile. */
  paidHint?: string;
  /** Under the locked "Free with donations" tile. */
  donationsHint?: string;
  /** The pop-up's title, message and confirm button. */
  title?: string;
  message?: string;
  confirm?: string;
}

export type { EventFormProps };

// ─── Component ─────────────────────────────────────────────────

/**
 * The form, with every dialog opened from it taking the playful window look when
 * it is one of the wizard's slices (V2WindowProvider crosses portals). On the
 * single-page form and in the manage drawer it is off, so those dialogs look as
 * they always did.
 */
export function EventForm(props: EventFormProps) {
  const inWizard = props.page === "details" || props.page === "tickets" || props.page === "access";
  return (
    <V2WindowProvider on={inWizard}>
      <EventFormInner {...props} />
    </V2WindowProvider>
  );
}

function EventFormInner({ communityTag, initialData, listingId, onChange, showErrors, ownership, onOwnershipChange, communityName, communityIcon, userName, userAvatar, hideVisibility, categories, membershipTiers = [], initialViewTierIds, initialBuyTierIds, maxWidthClassName = "max-w-3xl", page = "all", showMemberPricing = false, memberPricingScope = "community", stripeStatusOverride, houseRefundBands, houseRefundTitle, eventWideRows = false, inlineTierPrice = false, presetPrices, quickTiers }: EventFormProps) {
  // Which part of the form this render shows. Default "all" → all true, so the
  // one-page consumers (manage/edit drawer, admin single-page) are unchanged.
  // The wizard splits across pages: "listing", "commerce" (tickets + donations +
  // attendees + community access) and "settings" ("Policies & access" — the
  // Require-Approval toggle, and the refund policy later). Explicit membership so
  // a new page can never fall into a block it does not own.
  const tf = useEventT("eventsUi.manageUi.eventForm");
  const tcap = useEventT("eventsUi.manageUi.eventCapacitySection");
  const showListing = page === "all" || page === "listing" || page === "details";
  const showCommerce = page === "all" || page === "commerce" || page === "tickets";
  const showSettings = page === "all" || page === "settings";
  // v2 splits the settings slice: approval and refunds decide who gets in and
  // on what terms, so they go with the tickets; discovery and the access and
  // privacy questions are the access step.
  const showAccessBlock = showSettings || page === "access";
  // On the v2 tickets step approval is a row of its own (above), not this block.
  const showApproval = showSettings;
  const showRefunds = showSettings || page === "tickets";
  const showDiscovery = showSettings || page === "access";
  // Form state
  const [name, setName] = useState(initialData?.name || "");
  const [description, setDescription] = useState(initialData?.description || "");
  // Collapsed-row preview. markdownToPlainText, not an inline strip: the
  // description is markdown source, so a preview needs its block markers and
  // inline delimiters stripped rather than just truncated. Same helper
  // EditEventDrawer already uses, so the create and edit rows agree.
  const descriptionPreview = markdownToPlainText(description);
  /*
   * THE EVENT'S IMAGES, cover first (EventImagesEditor). With an upload route
   * wired (config.uploadEventImage, or the default when apiBaseUrl is set),
   * every image is uploaded as it is cropped and the save carries URLs: the
   * first is the cover (`bannerUrl`), the rest the gallery (`media`). Without
   * one, it is the single inline cover it always was. Images still uploading
   * are left out of what the form reports, so a save never sends a half-done
   * one.
   */
  const uploadEventImage = useUploadEventImage(communityTag);
  // The wizard passes the community's rules; elsewhere they are fetched.
  // `undefined` = still loading: the editor waits (see below).
  const eventImageRules = useEventImageRules(communityTag);
  // The frame's shape: square unless the host app chose another (TEJÁ: 4:5).
  const eventImageAspect = useEventImageAspect();
  const [images, setImages] = useState<EventImage[]>(() => [
    ...(initialData?.bannerUrl ? [{ url: initialData.bannerUrl, key: imageKey() }] : []),
    ...(initialData?.media ?? []).map((url) => ({ url, key: imageKey() })),
  ]);
  const settledImages = useMemo(() => images.filter((i) => !i.uploading), [images]);
  const bannerUrl = settledImages[0]?.url ?? "";
  const media = useMemo(
    () => (uploadEventImage ? settledImages.slice(1).map((i) => i.url) : undefined),
    [uploadEventImage, settledImages],
  );
  const [startDate, setStartDate] = useState<Date | null>(initialData?.startDate || null);
  const [endDate, setEndDate] = useState<Date | null>(initialData?.endDate || null);
  // T-320. Off unless the caller says so: the host either picks a date or opts
  // in to "Date to be announced". A fresh form starts with NO date (see
  // pickStartDate below for why it is never pre-filled).
  const [dateTba, setDateTba] = useState<boolean>(initialData?.dateTba === true);
  const [startTime, setStartTime] = useState(initialData?.startTime || "15:00");
  const [endTime, setEndTime] = useState(initialData?.endTime || "16:00");
  const [timezone, setTimezone] = useState(initialData?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [physicalLocation, setPhysicalLocation] = useState(initialData?.physicalLocation || "");
  const [physicalLatitude, setPhysicalLatitude] = useState<number | null>(initialData?.physicalLatitude ?? null);
  const [physicalLongitude, setPhysicalLongitude] = useState<number | null>(initialData?.physicalLongitude ?? null);
  const [onlineUrl, setOnlineUrl] = useState(initialData?.onlineUrl || "");
  // Phase 2: the repeatable location set. Seeded from initialData.locations when
  // present, else synthesized from the legacy flat fields so an event created
  // before Phase 2 opens with its single location already in the list.
  const [locations, setLocations] = useState<EventLocationValue[]>(() => {
    const seed = initialData?.locations;
    if (seed && seed.length) {
      return seed.map((l, i) => ({
        key: `seed-${i}`,
        kind: l.kind,
        address: l.address || "",
        latitude: l.latitude ?? null,
        longitude: l.longitude ?? null,
        url: l.url || "",
        isPrimary: !!l.isPrimary,
      }));
    }
    const rows: EventLocationValue[] = [];
    if ((initialData?.physicalLocation || "").trim() || (initialData?.physicalLatitude != null && initialData?.physicalLongitude != null)) {
      const p = makeLocation("PHYSICAL", true);
      rows.push({ ...p, address: initialData?.physicalLocation || "", latitude: initialData?.physicalLatitude ?? null, longitude: initialData?.physicalLongitude ?? null });
    }
    if ((initialData?.onlineUrl || "").trim()) {
      const o = makeLocation("ONLINE", rows.length === 0);
      rows.push({ ...o, url: initialData?.onlineUrl || "" });
    }
    return rows;
  });

  // The wire shape of `locations`: drop empty rows, stamp sortOrder, and only
  // carry the field each kind actually uses. This is what the server persists.
  const locationsPayload = useMemo<EventLocationPayload[]>(() => locations
    .map((l, i): EventLocationPayload => ({
      kind: l.kind,
      address: l.kind === "PHYSICAL" ? (l.address.trim() || null) : null,
      latitude: l.kind === "PHYSICAL" ? l.latitude : null,
      longitude: l.kind === "PHYSICAL" ? l.longitude : null,
      url: l.kind === "ONLINE" ? (l.url.trim() || null) : null,
      isPrimary: l.isPrimary,
      sortOrder: i,
    }))
    .filter((l) => l.kind === "PHYSICAL" ? (!!l.address || (l.latitude != null && l.longitude != null)) : !!l.url),
    [locations]);

  // Keep the legacy flat fields (physicalLocation/…/onlineUrl) mirroring the
  // primary — the first physical + first online — so every existing consumer of
  // this form (summary, back-compat payload) keeps working unchanged while
  // `locations` is the real source of truth.
  const primaryPhysical = locationsPayload.find((l) => l.kind === "PHYSICAL");
  const primaryOnline = locationsPayload.find((l) => l.kind === "ONLINE");
  useEffect(() => {
    setPhysicalLocation(primaryPhysical?.address || "");
    setPhysicalLatitude(primaryPhysical?.latitude ?? null);
    setPhysicalLongitude(primaryPhysical?.longitude ?? null);
    setOnlineUrl(primaryOnline?.url || "");
  }, [primaryPhysical?.address, primaryPhysical?.latitude, primaryPhysical?.longitude, primaryOnline?.url]); // eslint-disable-line react-hooks/exhaustive-deps

  // Capacity is now per-tier (set inside the tier modal). Legacy event-level
  // capacity field was removed in the tier-only capacity refactor (PR C).
  const [accessibility, setAccessibility] = useState<"PUBLIC" | "MEMBERS_ONLY">(initialData?.accessibility || "PUBLIC");
  const [viewability, setViewability] = useState<"PUBLIC" | "MEMBERS_ONLY">(initialData?.viewability || "PUBLIC");
  /*
   * The picker's own shape. `MEMBERS_ONLY` with no granted tiers reads as
   * "all members", never as an empty selection - that is the no-backfill rule
   * surfacing in the UI, and it is why every event that predates this opens
   * as All members rather than as a picker with nothing ticked.
   */
  const [viewAccess, setViewAccess] = useState<TierAccessValue>(
    toTierAccessValue(initialData?.viewability ?? "PUBLIC", initialViewTierIds),
  );
  const [buyAccess, setBuyAccess] = useState<TierAccessValue>(
    toTierAccessValue(initialData?.accessibility ?? "PUBLIC", initialBuyTierIds),
  );
  const [requiresApproval, setRequiresApproval] = useState(initialData?.requiresApproval || false);
  // `?? true` and not `|| true`: an event deliberately set to false must open
  // as false, and `false || true` is true. The backend column defaults to
  // true, so an absent value genuinely means listed (T-288).
  const [listed, setListed] = useState(initialData?.listed ?? true);
  // The event's places (T-422/T-440), on v2's tickets step only. "" = none.
  const [eventCapacity, setEventCapacity] = useState<string>(initialData?.eventCapacity ?? "");
  /*
   * The v2 wizard's slices (details, tickets, access) share one mounted form,
   * and its last emit is what the wizard creates from. Values set on one slice
   * must ride every emit, or a change on a later slice drops them: the event's
   * places set on tickets were lost the moment the host touched the access
   * step (found 29 Nov 2026 with T-421).
   */
  const v2Slices = page === "details" || page === "tickets" || page === "access";
  /*
   * The same rows on the v1 pricing step, for a host app that asks for them
   * (eventWideRows, TEJÁ). Once on, both values ride every emit, as on v2.
   */
  const eventWide = !!eventWideRows;
  /*
   * A v1 host app that draws its pricing step as the tickets slice
   * (EventCreateWizard's ticketsLayout "sections") flips page between
   * "listing", "tickets" and "settings". Once the tickets slice has been on
   * screen its two values ride every emit, as on v2; otherwise a change on the
   * Policies step would emit without them and drop the event's places.
   */
  const ticketsShown = useRef(false);
  if (page === "tickets") ticketsShown.current = true;
  // The event's own sign-up form (T-421). Edited inside the ticket editor.
  const [sharedForm, setSharedForm] = useState<{ fields: any[]; stepLabels?: string[] } | null>(initialData?.sharedForm ?? null);
  const [eventFormOpen, setEventFormOpen] = useState(false);
  const eventCapNum = page === "tickets" && eventCapacity.trim() !== "" ? parseInt(eventCapacity, 10) : null;
  /*
   * Refund policy, seeded from initialData so an untouched edit re-emits what the
   * event already had. null = Standard (platform default); { customBuyerWindowDays: 0 }
   * = no self-service refunds. CreateEventData/update both accept `refundPolicy`.
   */
  const [refundPolicy, setRefundPolicy] = useState<RefundPolicyValue>(
    (initialData as { refundPolicy?: RefundPolicyValue } | undefined)?.refundPolicy ?? null,
  );
  // PUBLIC unless told otherwise — the server column defaults the same way, so
  // a form that never touches this reproduces today's behaviour exactly.
  const [attendeeVisibilityOpen, setAttendeeVisibilityOpen] = useState(false);
  const [attendeeVisibility, setAttendeeVisibility] = useState<AttendeeVisibility>(
    initialData?.attendeeVisibility || "PUBLIC",
  );
  // Who can see the physical address. PUBLIC unless told otherwise — matches
  // the server column default, so an untouched form reproduces today's behaviour.
  const [locationVisibilityOpen, setLocationVisibilityOpen] = useState(false);
  const [locationVisibility, setLocationVisibility] = useState<LocationVisibility>(
    initialData?.locationVisibility || "PUBLIC",
  );
  /*
   * THE COVER CHOICE (EventFormData.coverStyle). `coverStyleSent` records that
   * the host changed it (or the caller seeded it), so the field is emitted only
   * then. The made cover is drawn from what the form holds now: the name, the
   * start, the kind of place and whether the address is for attendees only.
   */
  const [coverStyle, setCoverStyle] = useState<string | null>(initialData?.coverStyle ?? null);
  const coverStyleSent = useRef(initialData?.coverStyle !== undefined);
  const chooseCoverStyle = useCallback((next: string | null) => {
    coverStyleSent.current = true;
    setCoverStyle(next);
  }, []);
  const imagesCover = useMemo<MediaCover | null>(() => {
    if (!listingId) return null;
    const at = (day: Date | null, time: string) => {
      if (!day || dateTba) return null;
      const d = new Date(day);
      const [h, m] = time.split(":").map(Number);
      if (Number.isFinite(h)) d.setHours(h, Number.isFinite(m) ? m : 0, 0, 0);
      return d;
    };
    return {
      listing: coverFromEvent({
        id: listingId,
        name,
        startDate: at(startDate, startTime),
        endDate: at(endDate, endTime),
        timezone,
        locationVisibility,
        locations: locationsPayload.map((l) => ({ kind: l.kind, isPrimary: l.isPrimary ?? null })),
      }),
      style: coverStyle,
      onStyleChange: chooseCoverStyle,
    };
  }, [listingId, name, startDate, endDate, startTime, endTime, dateTba, timezone, locationVisibility, locationsPayload, coverStyle, chooseCoverStyle]);
  /**
   * The default "Standard" ticket tier.
   *
   * ProductForm seeds one of these; this form used to start empty, so a host
   * creating a free event saw "Free event" and no row at all — and since
   * capacity and registration forms are BOTH per-tier (event-level capacity
   * was removed in the tier-only refactor above), there was nowhere to set
   * either one. A free event with limited spots or an application form was
   * simply unreachable from here.
   *
   * Published by default so that a host who does configure it can actually
   * list the event — EventListingService refuses to list an event whose tiers
   * are all draft.
   */
  const standardTier = (): TierItem => ({
    localId: crypto.randomUUID(),
    name: tf("tierStandard"),
    // "0", not "" — deliberately one step better than ProductForm's seed.
    // validateTier rejects an empty price, so a blank seed makes Save fail
    // with "Price required for Standard" the moment a host adds a SECOND
    // tier, which is a dead end they did nothing to cause. "0" renders
    // identically ("Free": both fail the price > 0 test) and saves cleanly.
    description: "", price: "0", currency: "EUR", capacity: "",
    isRecurring: false, recurringInterval: "monthly",
    publishedAt: new Date().toISOString(),
  });

  const [tiers, setTiers] = useState<TierItem[]>(
    initialData?.tiers && initialData.tiers.length > 0 ? initialData.tiers : [standardTier()],
  );
  const [tags, setTags] = useState<Tag[]>(initialData?.tags || []);
  /**
   * Event-level donation sidecar. Seeded from initialData when present (an
   * edit / resumed draft), otherwise a blank draft in the seed tier's
   * currency. Mirrors ProductForm's `donation` state. The create flow sends it
   * via a post-create PUT /donations (create does not accept it inline), so
   * this is emitted on every onChange for the consumer to forward.
   */
  const [donation, setDonation] = useState<DonationDraft>(
    initialData?.donation || blankDonation(initialData?.tiers?.[0]?.currency || "EUR"),
  );
  const [categoryId, setCategoryId] = useState<string | null>(initialData?.categoryId ?? null);
  const [subCategoryId, setSubCategoryId] = useState<string | null>(initialData?.subCategoryId ?? null);

  /*
   * ── Pricing presets ──────────────────────────────────────────────────
   *
   * Three one-tap shortcuts ("Free entry" / "Paid entry" / "Free with
   * donations") that set `tiers`/`donation` in bulk, plus a highlight that
   * shows which one the CURRENT state matches. The highlight is derived, not
   * stored — storing "which preset is active" as its own state would drift
   * from reality the moment someone edits a tier price by hand without going
   * through a preset.
   *
   * `presetDirty` is the guard against silently nuking a host's manual setup:
   * starts false (nothing to lose), flips true the moment ANYTHING outside a
   * preset click changes tier/donation config (handleTiersCommit,
   * DonationsField's onUpdate), and flips back false right after a preset
   * successfully applies. A preset click applies immediately while
   * !presetDirty; once dirty, it goes through `DiscardPrompt` first.
   * `pendingPresetClick` is which preset the confirm is for, so onConfirm
   * knows what to apply.
   */
  const [presetDirty, setPresetDirty] = useState(false);
  const [pendingPresetClick, setPendingPresetClick] = useState<"free" | "paid" | "donations" | null>(null);
  /* Confirm before leaving the wizard for Stripe Connect onboarding — a
     redirect with no warning was a jarring pattern interrupt (feedback).
     Holds the target URL rather than a bare boolean, so onConfirm doesn't
     need to recompute it. */
  const [pendingStripeLeaveUrl, setPendingStripeLeaveUrl] = useState<string | null>(null);

  // UI state
  const [isDescriptionOpen, setIsDescriptionOpen] = useState(false);
  const [isLocationOpen, setIsLocationOpen] = useState(false);
  /*
   * Location errors are only SHOWN once Done has been pressed (T-270). Marking
   * a row red the moment someone adds it would scold them for a field they are
   * on their way to filling in.
   */
  const [locationSubmitted, setLocationSubmitted] = useState(false);
  const locationRowErrors = locationErrors(locations);
  const [isTagsOpen, setIsTagsOpen] = useState(false);
  const [valueLines, setValueLines] = useState<ValueLine[]>(initialData?.valueLines ?? []);
  const [isValueLinesOpen, setIsValueLinesOpen] = useState(false);
  const [isCapacityOpen, setIsCapacityOpen] = useState(false);
  // Tickets soon: the "Sign-up opens" row and its window.
  const [signup, setSignup] = useState<SignupDraft>(initialData?.signup ?? SIGNUP_DEFAULT);
  const [isSignupOpen, setIsSignupOpen] = useState(false);
  const ts = useEventT("eventsUi.manageUi.signupOpens");
  // Price to be announced (board PtWizard): a switch at the top of Tickets.
  const tp = useEventT("eventsUi.manageUi.priceTba");
  const priceTba = signup.priceTba === true;
  const [isCurrencyOpen, setIsCurrencyOpen] = useState(false);
  const [showTierModal, setShowTierModal] = useState(false);
  // Which tier the modal opens on. The tier LIST lives inline in this form now,
  // so the modal jumps straight to the per-tier edit screen.
  const [editTierLocalId, setEditTierLocalId] = useState<string | undefined>(undefined);
  // NO Stripe gate on opening the tier editor — deliberately. See the long
  // comment on openTierModal below.

  // Convert the parent's flat TierItem shape into the PriceEditModal's
  // DraftTier shape on modal open. The events PriceEditModal doesn't
  // surface isRecurring (events checkout runs Stripe in payment mode,
  // not subscription); we drop those fields here and they reset to
  // false on round-trip — matching the events package's design.
  function tiersToDrafts(items: TierItem[]): DraftTier[] {
    if (items.length === 0) return [blankTier()];
    return items.map((t) => ({
      ...blankTier(t.currency || "EUR", 1),
      localId: t.localId,
      name: t.name,
      description: t.description,
      price: t.price,
      currency: t.currency,
      capacity: t.capacity,
      // Seed the staged form back so reopening the modal shows the questions
      // already added, rather than an empty builder that silently replaces
      // them on the next commit.
      draftForm: t.draftForm ?? null,
      ...(t.formMode ? { formMode: t.formMode } : {}),
      // Same for member pricing — reopening the modal must show the overrides
      // the host already configured (the seeding effect builds rows from this).
      draftMemberPricing: t.draftMemberPricing ?? null,
      ...(t.memberPricingSource ? { memberPricingSource: t.memberPricingSource } : {}),
      // Carried explicitly (allowlist — see TierItem.publishedAt). Only
      // overrides when the consumer actually set it: blankTier above defaults
      // publishedAt to "now", and defaulting undefined to null here would
      // silently unpublish every tier of a consumer that never sets the field.
      ...(t.publishedAt !== undefined ? { publishedAt: t.publishedAt } : {}),
      // Same allowlist caveat as publishedAt: only override when the caller
      // actually set it, so blankTier's defaults stand otherwise.
      ...(t.priceMode !== undefined ? { priceMode: t.priceMode } : {}),
      ...(t.pwywMin !== undefined ? { pwywMin: t.pwywMin } : {}),
      ...(t.installmentEnabled !== undefined ? { installmentEnabled: t.installmentEnabled } : {}),
      ...(t.installmentTotal !== undefined ? { installmentTotal: t.installmentTotal } : {}),
      ...(t.installmentCount !== undefined ? { installmentCount: t.installmentCount } : {}),
      ...(t.installmentInterval !== undefined ? { installmentInterval: t.installmentInterval } : {}),
      ...(t.autoScheduleEnabled !== undefined ? { autoScheduleEnabled: t.autoScheduleEnabled } : {}),
      ...(t.salesStartAt !== undefined ? { salesStartAt: t.salesStartAt } : {}),
      ...(t.salesEndAt !== undefined ? { salesEndAt: t.salesEndAt } : {}),
    }));
  }

  /**
   * Opens the tier editor UNCONDITIONALLY. There used to be a Stripe gate
   * here, and it was the most obstructive version of a mistake this codebase
   * has now removed in three places:
   *
   *   - It blocked OPENING the editor at all, so a host could not so much as
   *     LOOK at tiers they had already configured, let alone fix a price.
   *   - It tested the COMMUNITY's account, while the warning it raised offers
   *     a link to the USER's payouts onboarding — following it could never
   *     clear the block.
   *   - The status endpoint behind it is gated on ACCESS_ADMIN_APP and the
   *     hook maps ANY failure to not-ready, so for a non-admin host a 403 was
   *     indistinguishable from a genuinely unconnected community.
   *
   * Configuring a price is not when money moves. The account is needed only
   * when the event becomes BUYABLE, and the server enforces that at listing
   * time, where the applicable commission rate is actually known.
   */
  function openTierModal() {
    setShowTierModal(true);
  }

  /** Open the per-tier edit screen for an existing tier (edit) or a freshly
   *  appended blank tier (add). Ungated, per openTierModal above.
   *  `atMemberPricing`: scrolled to its Member pricing section (the step's
   *  "Member prices" row) rather than the top. */
  const [focusMemberPricing, setFocusMemberPricing] = useState(false);
  function openTierEditor(localId: string, atMemberPricing = false) {
    setEditTierLocalId(localId);
    setFocusMemberPricing(atMemberPricing);
    setShowTierModal(true);
  }

  /*
   * The community's tiers, for the "Member prices" row: it shows only when
   * there is a tier to price for, and names them in its summary. The same
   * read the ticket editor makes (a host's own submission reads the
   * community's public tiers; a leader, its own list).
   */
  // The create form has no event yet, so this always runs on the platform
  // client: the wizard mounts its own config provider without a partner `api`.
  const segmentsClient = useEventManageClient();
  /*
   * A leader's list is `member-pricing/segments?scope=community`, NOT the
   * leaders' `segments` route: that one is the tier ADMIN list and needs
   * COMMUNITY_MANAGE_TIERS, while creating the event needs only EVENTS_MANAGE,
   * so a leader who could create it got a 403 here and member pricing hid
   * itself without a word (Pathseekers, 2026-11-12).
   *
   * Read ONCE per community and scope rather than on every page switch, and
   * with a status, so the "Member prices" step can tell "still loading" and
   * "did not load" from "this community has no tiers".
   */
  const [pricingSegments, setPricingSegments] = useState<CommunitySegment[]>([]);
  const [segmentsStatus, setSegmentsStatus] = useState<"loading" | "ready" | "error">("loading");
  const fetchedSegmentsKey = useRef<string | null>(null);
  const wantsSegments = !!showMemberPricing && !!communityTag
    && (page === "all" || page === "commerce" || page === "tickets");
  const segmentsKey = `${communityTag}|${memberPricingScope}`;
  useEffect(() => {
    if (!wantsSegments || fetchedSegmentsKey.current === segmentsKey) return;
    fetchedSegmentsKey.current = segmentsKey;
    let cancelled = false;
    let done = false;
    setSegmentsStatus("loading");
    segmentsClient.fetch("memberPricing.segments", { communityTag },
      memberPricingScope === "seller" ? {} : { query: { scope: "community" } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d) => {
        done = true;
        if (cancelled) return;
        setPricingSegments(Array.isArray(d) ? d : []);
        setSegmentsStatus("ready");
      })
      .catch(() => {
        done = true;
        if (cancelled) return;
        // Not remembered as fetched, so "Try again" (or coming back) re-reads.
        fetchedSegmentsKey.current = null;
        setSegmentsStatus("error");
      });
    return () => {
      cancelled = true;
      // Left mid-flight (a page switch): forget it, so the next visit reads again.
      if (!done) fetchedSegmentsKey.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsSegments, segmentsKey, segmentsClient]);

  /*
   * The event's member prices (T-448): one set for the whole event, staged
   * here while creating and emitted as `itemMemberPricing` for the host to
   * write once the event exists. Every paid ticket on ITEM inherits them.
   */
  const [itemPrices, setItemPrices] = useState<ItemMemberPrice[]>(() =>
    Array.isArray(initialData?.itemMemberPricing) ? initialData!.itemMemberPricing! : [],
  );
  const [itemPricesOpen, setItemPricesOpen] = useState(false);
  const tim = useEventT(ITEM_MEMBER_PRICES_NS);
  /* T-519: the event's ONE currency. Every ticket carries it (the create
   * payload is per ticket), and the Currency row writes it to all of them, so
   * the first ticket's is the event's. */
  const eventCurrency = tiers[0]?.currency || "EUR";
  const itemPricesCurrency = tiers.find((t) => t.name.trim() && (parseFloat(t.price) || 0) > 0)?.currency || tiers[0]?.currency || "EUR";
  // Hidden only when the community answered with no memberships at all:
  // there is nothing a member price could be for.
  const showItemPricesRow = showMemberPricing && !(segmentsStatus === "ready" && pricingSegments.length === 0);
  const anyPaidTicket = hasPaidTicket(tiers);
  const itemPricesSummary = itemMemberPricingSummary(itemPrices, pricingSegments, itemPricesCurrency, tim);
  const itemPricesSub = !anyPaidTicket
    ? tim("rowNeedsPaid")
    : itemPrices.length === 0
      ? tim("rowOff")
      : segmentsStatus === "loading"
        ? tim("rowLoading")
        : itemPricesSummary ?? tim("rowOff");
  const openItemPrices = () => { if (anyPaidTicket) setItemPricesOpen(true); };
  // Tickets that keep their own member prices say so on their row (decision 3).
  const ownMemberPricesNote = (t: TierItem) =>
    showMemberPricing && ticketTakesMemberPricing(t) && tierMemberPricingSource(t) === "OWN" ? tim("ownMemberPrices") : null;
  /*
   * An inherited amount off vs a ticket's price (one added or re-priced after
   * the event's prices were set), said first on the ticket's row:
   *   - LARGER: the backend refuses the event's row, so it is an error, in red,
   *     and memberPricingError makes the wizard's Next and create refuse too;
   *   - EQUAL: those members get the ticket free, which is allowed: a warning.
   */
  const flatOffNote = (t: TierItem): { text: string; error: boolean } | null => {
    if (!showMemberPricing) return null;
    const over = flatOffOverPriceError(itemPrices, pricingSegments, t, tim);
    if (over) return { text: over.short, error: true };
    const free = flatOffFreeWarning(itemPrices, pricingSegments, t, tim);
    return free ? { text: free.short, error: false } : null;
  };
  const memberPricingError: string | null = showMemberPricing
    ? firstFlatOffOverPriceError(itemPrices, pricingSegments, tiers, tim)
    : null;
  /**
   * A tier being added but not yet committed.
   *
   * It is NOT written into `tiers` up front. It used to be — addAndEditTier
   * appended a blank TierItem and then opened the modal — and since the
   * modal's direct-open footer says "Cancel" and only calls onClose(), backing
   * out left the tier behind. Its name was "" so it surfaced as "Unnamed
   * tier"; cancelling three times produced three of them. Reported 2026-08-09
   * as "opening/closing the modal creates a new tier".
   *
   * handleTiersCommit is now the only thing that writes `tiers`.
   */
  const [pendingNewTier, setPendingNewTier] = useState<TierItem | null>(null);

  function addAndEditTier(seed?: QuickTier) {
    // Named by position rather than left blank, so a second tier reads
    // "Tier 2" instead of another "Unnamed tier" (matches products).
    const live = tiers.filter((t) => t.name.trim()).length;
    // With suggested prices (a host app's presetPrices), a ticket added under
    // Paid entry starts at the house price instead of blank; a quick tier
    // brings its own.
    const startPrice = seed ? presetAmount(seed.price)
      : presetPrices?.paid !== undefined && selectedPreset === "paid" ? presetAmount(presetPrices.paid) : "";
    const nt: TierItem = {
      localId: crypto.randomUUID(),
      name: seed ? seed.name : live === 0 ? tf("tierStandard") : tf("tierNumbered", { n: live + 1 }),
      // The event's currency, not a fixed EUR: a ticket added after the host
      // picked dollars must not sell in euros (T-519).
      description: "", price: startPrice, currency: eventCurrency,
      capacity: "", isRecurring: false, recurringInterval: "monthly",
      publishedAt: new Date().toISOString(),
    };
    setPendingNewTier(nt);
    openTierEditor(nt.localId);
  }

  /** Shared by every path that closes the modal — commit or not. */
  function closeTierModal() {
    setShowTierModal(false);
    setEventFormOpen(false);
    setPendingNewTier(null);
    setEditTierLocalId(undefined);
    setFocusMemberPricing(false);
  }

  function handleTiersCommit({ tiers: drafts, eventCapacity: nextCapacity, sharedForm: nextSharedForm }: { tiers: DraftTier[]; donation: DonationDraft; eventCapacity?: string; sharedForm?: { fields: any[]; stepLabels?: string[] } | null }) {
    if (nextCapacity !== undefined) setEventCapacity(nextCapacity);
    if (nextSharedForm !== undefined) setSharedForm(nextSharedForm);
    // Manual edit through the tier modal, not a preset click — this is
    // exactly the path presetDirty exists to catch. Presets apply via
    // setTiers/setDonation directly (never through this function), so this
    // can't recursively dirty itself from its own application.
    setPresetDirty(true);
    // Round-trip DraftTier[] → TierItem[]. localId is preserved so the
    // list re-renders stably; new tiers get a fresh uuid from the modal.
    setTiers(
      drafts.map((d) => ({
        localId: d.localId || crypto.randomUUID(),
        name: d.name,
        description: d.description,
        price: d.price,
        currency: d.currency,
        capacity: d.capacity,
        // Carried explicitly: this mapping is a field allowlist, so anything
        // not named here is dropped silently on every modal close.
        draftForm: d.draftForm ?? null,
        formMode: d.formMode,
        // The folded member pricing (Save writes it onto the draft) — carried
        // so it reaches EventFormData.tiers and the create payload.
        draftMemberPricing: d.draftMemberPricing ?? null,
        memberPricingSource: d.memberPricingSource,
        publishedAt: d.publishedAt ?? null,
        // Carried explicitly — see TierItem. Omitting any of these silently
        // reverted the host's pricing model, plan or sales window on close.
        priceMode: d.priceMode,
        pwywMin: d.pwywMin,
        installmentEnabled: d.installmentEnabled,
        installmentTotal: d.installmentTotal,
        installmentCount: d.installmentCount,
        installmentInterval: d.installmentInterval,
        autoScheduleEnabled: d.autoScheduleEnabled,
        salesStartAt: d.salesStartAt,
        salesEndAt: d.salesEndAt,
        // Recurring fields aren't surfaced by the events PriceEditModal
        // (events don't support subscription tiers); reset to defaults.
        isRecurring: false,
        recurringInterval: "monthly",
      })),
    );
    closeTierModal();
  }
  const [ownershipOpen, setOwnershipOpen] = useState(false);

  // Validation
  const [formErrors] = useState<Record<string, string>>({});

  /*
   * NO DATE UNTIL THE HOST PICKS ONE (Dec 2026).
   *
   * A fresh form used to pre-fill today with the next half hour. Stella at
   * Pathseekers created a series of monthly sessions and left the date as it
   * was on two of them: both started at 18:00 that day, went live the minute
   * they were saved, and a live event cannot be re-dated (EventLifecycleService
   * .updateEvent), so they were stuck. A date the host never chose is a guess,
   * and a wrong guess here is expensive, so the form starts empty: the wizard
   * asks for a start date (or "Date to be announced") before it goes on.
   *
   * Picking a start date fills an empty end date with the same day (most
   * events end the day they start), and moves an end date that would now be
   * before the start, so the host only has to pick one day.
   */
  const pickStartDate = (d: Date | null) => {
    setStartDate(d);
    if (d && (!endDate || endDate < d)) setEndDate(d);
  };

  /*
   * One translation, used by both the payload and the icons, so they cannot
   * drift: the picker's three modes collapse to an enum plus a tier list.
   */
  const viewResolved = fromTierAccessValue(viewAccess);
  const buyResolved = fromTierAccessValue(buyAccess);
  /*
   * ── Buying is a subset of seeing ──────────────────────────────────
   *
   * These were two independent pieces of state, so "visible to Founding
   * only" plus "anyone can buy it" was reachable and saveable. Not a hole -
   * the view gate runs first, so a non-member never reaches the buy button -
   * but the card asserted something untrue, and whoever set it believed they
   * had opened sales to the public.
   *
   * The buy picker is handed a ceiling instead of being validated after the
   * fact: an option the view setting excludes is never offered. Narrowing
   * view drags buy back with it, which is why view goes through a setter
   * rather than being set directly.
   */
  const buyCeiling = ceilingFor(viewAccess);
  const changeViewAccess = (next: TierAccessValue) => {
    setViewAccess(next);
    setBuyAccess((prev) => clampToCeiling(prev, ceilingFor(next)));
  };

  // Notify parent — use useLayoutEffect to ensure data is synced before unmount
  /**
   * What actually gets submitted.
   *
   * Used to drop an untouched "Standard" seed on the theory that opening it
   * was a decision and never opening it meant "plain free event, no ticket
   * tier at all" — a tier-less RSVP path distinct from a ticketed one
   * (attendances with no tierId). That path is retired: at least one tier is
   * now a hard requirement to publish an event (2026-10-31, same decision as
   * products and courses — the backend backfilled a Standard tier onto every
   * live tier-less event in prod rather than leave the RSVP path standing).
   * The untouched seed is exactly what satisfies that requirement for a
   * plain free event, so it is submitted now, same as every other tier —
   * same fix, same reasoning as ProductForm's identical history.
   *
   * Still memoised (now effectively `tiers` itself) so the emit effect below
   * keeps a stable dependency rather than firing on every render.
   */
  /*
   * A ticket that stopped charging (set back to free after its member prices
   * were set) is not listed on the "Member prices" step, so its rows could
   * neither be seen nor removed there: dropped from the emitted tiers. Set a
   * price again and they come back (state keeps them).
   */
  const submittableTiers = useMemo(
    () => tiers.map((t) => (t.draftMemberPricing && !ticketTakesMemberPricing(t) ? { ...t, draftMemberPricing: null } : t)),
    [tiers],
  );

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useLayoutEffect(() => {
    onChangeRef.current?.({
      name, description, bannerUrl, media, startDate, endDate, dateTba, startTime, endTime, timezone,
      physicalLocation, physicalLatitude, physicalLongitude, onlineUrl,
      ...(coverStyleSent.current ? { coverStyle } : {}),
      // Phase 2: the full set. The flat fields above stay as the primary mirror.
      locations: locationsPayload,
      /*
       * `submittableTiers` (main #111/#112), not raw `tiers`: the raw list
       * includes rows the host has not configured, and emitting those dropped
       * pay-what-you-want and installment plans on create.
       *
       * categoryId / subCategoryId ride alongside — they are listing
       * properties, not tier properties, so they sit outside the tier list.
       */
      /*
       * The picker is the source of truth for both access axes now. It owns
       * one list where the stored shape is two things - an enum plus grant
       * rows - so the enum is DERIVED here rather than tracked separately,
       * which is what stops the summary and the rows disagreeing.
       */
      accessibility: buyResolved.visibility,
      viewability: viewResolved.visibility,
      viewTierIds: viewResolved.tierIds,
      buyTierIds: buyResolved.tierIds,
      requiresApproval, listed, refundPolicy, attendeeVisibility, locationVisibility, tiers: submittableTiers, tags,
      // v2's slices only; everywhere else the endpoints own them (T-422, T-421).
      ...(v2Slices || eventWide || ticketsShown.current ? { eventCapacity, sharedForm } : {}),
      // Tickets soon: only the v2 step has the row; elsewhere it is never sent.
      ...(v2Slices ? { signup } : {}),
      // Only when set: an untouched create must not send an empty list.
      ...(valueLines.length > 0 ? { valueLines } : {}),
      categoryId, subCategoryId,
      /*
       * Donation sidecar — emitted so the create clients can PUT it to
       * /donations after the event is created (create takes no inline
       * donationConfig). Always present; disabled donations collapse to null
       * via donationDraftToPayload on the consumer side. Mirrors ProductForm.
       */
      donation,
      memberPricingError,
      itemMemberPricing: itemPrices,
    });
  }, [name, description, bannerUrl, media, startDate, endDate, dateTba, startTime, endTime, timezone,
      physicalLocation, physicalLatitude, physicalLongitude, onlineUrl, locationsPayload,
      viewAccess, buyAccess, requiresApproval, listed, refundPolicy, attendeeVisibility, locationVisibility, submittableTiers, tags,
      categoryId, subCategoryId, donation, valueLines, memberPricingError, itemPrices, eventCapacity, sharedForm, signup, coverStyle]); // eslint-disable-line react-hooks/exhaustive-deps

  /*
   * ── Preset gate + derived highlight ───────────────────────────────────
   *
   * Stripe is checked here, not at tier-open (see the long comment on
   * `useStripeStatus` import above): committing to a "Paid entry" preset is
   * the moment that matters, unlike merely opening the editor to look.
   */
  const internalStripeStatus = useStripeStatus(communityTag);
  const stripeStatus = stripeStatusOverride
    ? {
        connected: stripeStatusOverride.connected,
        chargesEnabled: stripeStatusOverride.connected,
        loading: false,
        known: true,
      }
    : internalStripeStatus;
  const { stripeConnectUrl } = useEventManagementConfig();

  /*
   * Whose account would be paid, for the wizard's Stripe banner and the ticket
   * window's notice. Only the creation wizard's pages get it; the manage form
   * keeps its plain notice. The banner itself shows only on a PROVEN
   * "not connected" (`known`), never on a failed or forbidden lookup.
   */
  const stripeConnectHref = stripeStatusOverride?.connectUrl ?? (stripeConnectUrl ? stripeConnectUrl(communityTag) : undefined);
  const stripeOwnerValue: StripeOwnerValue | null = v2Slices
    ? {
        ownership: ownership === "community" ? "community" : "personal",
        userName,
        userAvatar,
        communityName,
        communityIcon,
        connectUrl: stripeConnectHref || null,
        connected: !!stripeStatus.connected,
      }
    : null;
  const stripeBannerOwner = stripeOwnerValue && stripeStatus.known && !stripeStatus.connected ? stripeOwnerValue : null;

  /*
   * The FIRST tier is the source of truth for "is this priced", matching the
   * precedent already set by `donation`'s currency seed above
   * (`blankDonation(initialData?.tiers?.[0]?.currency || "EUR")`) — when
   * multiple tiers disagree there is no single right answer, so this picks
   * the same tier that precedent already picks.
   */
  const primaryTierPrice = parseFloat(tiers[0]?.price || "0");
  const primaryTierHasPrice = !Number.isNaN(primaryTierPrice) && primaryTierPrice > 0;
  /*
   * "Paid entry" was chosen and the price is still to be typed.
   *
   * Choosing Paid deliberately BLANKS the price (we never invent an amount),
   * and the highlighted card is derived from the price. So the moment a host
   * clicked Paid, the price was empty, the derivation said "free", and the
   * card they had just clicked stayed unselected: it read as "I can't select
   * Paid entry" (PBN host, 2026-11-05). This flag carries the choice across
   * exactly that gap. It only counts while the price is BLANK: a real price
   * decides as before, and an explicit "0" still reads as Free, so the card
   * keeps reflecting the actual state rather than a stale tap.
   */
  const [paidIntent, setPaidIntent] = useState(false);
  const primaryTierPriceBlank = (tiers[0]?.price ?? "").trim() === "";

  type PresetKey = "free" | "paid" | "donations";
  const selectedPreset: PresetKey | null = useMemo(() => {
    if (primaryTierHasPrice) return "paid"; // price>0 wins regardless of donation.enabled, per spec
    if (paidIntent && primaryTierPriceBlank) return "paid"; // chosen, price not typed yet
    return donation.enabled ? "donations" : "free";
  }, [primaryTierHasPrice, paidIntent, primaryTierPriceBlank, donation.enabled]);

  /** Actually mutates tiers/donation for the given preset. Goes through
   *  setTiers/setDonation directly — NOT handleTiersCommit/DonationsField's
   *  onUpdate — so applying a preset can never mark itself dirty. */
  function applyPreset(key: PresetKey) {
    if (key === "free") {
      setTiers((ts) => ts.map((t) => ({ ...t, price: "0" })));
      setDonation((d) => ({ ...d, enabled: false }));
      setPaidIntent(false);
    } else if (key === "paid") {
      setPaidIntent(true);
      // Never fabricate an amount. A tier that already has a price keeps it;
      // one that doesn't is left blank so the tier editor's own input
      // naturally prompts for a number instead of silently charging €10 (or
      // whatever a made-up default would be) for something the host never
      // typed.
      // The exception is a host app's suggested price (presetPrices, TEJÁ):
      // a published house price the host sees on the card and can change.
      const start = presetAmount(presetPrices?.paid);
      setTiers((ts) => ts.map((t) => {
        const p = parseFloat(t.price || "0");
        return !Number.isNaN(p) && p > 0 ? t : { ...t, price: start };
      }));
      setDonation((d) => ({ ...d, enabled: false }));
    } else {
      setTiers((ts) => ts.map((t) => ({ ...t, price: "0" })));
      setDonation((d) => ({ ...d, enabled: true }));
      setPaidIntent(false);
    }
    setPresetDirty(false);
  }

  /** Entry point for clicking a preset card. Applies immediately when
   *  nothing would be lost; otherwise defers to DiscardPrompt.
   *
   *  "Paid entry" without Stripe connected is NOT an inert card: clicking it
   *  sends the host to connect Stripe instead of silently doing nothing. A
   *  disabled-looking card that also does nothing on click reads as broken
   *  rather than as "not available yet" — this way the click always does
   *  something useful, it just branches on whether paying actually works. */
  function handlePresetClick(key: PresetKey) {
    // "Paid entry" and "Free with donations" both collect money from the
    // buyer, so both need somewhere for it to land — same check, same
    // redirect-to-Connect fallback. ("Free entry" never moves money.)
    if ((key === "paid" || key === "donations") && !(stripeStatus.known && stripeStatus.connected)) {
      const url = stripeStatusOverride?.connectUrl ?? (stripeConnectUrl ? stripeConnectUrl(communityTag) : undefined);
      if (url) setPendingStripeLeaveUrl(url);
      return;
    }
    if (!presetDirty) {
      applyPreset(key);
      return;
    }
    setPendingPresetClick(key);
  }

  const selectedAttendeeOption = ATTENDEE_VISIBILITY_OPTIONS.find(o => o.value === attendeeVisibility);
  const selectedLocationOption = LOCATION_VISIBILITY_OPTIONS.find(o => o.value === locationVisibility);
  const hasLocation = locationsPayload.length > 0;
  // Summary line under the "Location" row: the primary, plus a "+N more" when
  // the event carries several locations.
  const locationSummary = (() => {
    if (locationsPayload.length === 0) return "";
    const primary = locationsPayload.find((l) => l.isPrimary) || locationsPayload[0];
    const primaryLabel = primary.kind === "PHYSICAL" ? (primary.address || tf("inPerson")) : tf("online");
    const extra = locationsPayload.length - 1;
    return extra > 0 ? tf("locationSummaryMore", { primary: primaryLabel, extra }) : primaryLabel;
  })();

  /*
   * "What buyers get", each line with a value (PBN feedback L2). The lines carry
   * money, so while creating they are asked for on the pricing step and nowhere
   * else: the v2 step draws its own row under "Optional", the older wizard
   * (page="commerce") draws this one beside Donations. The details step never
   * asks. The one-page form (page="all", editing) keeps it with the details.
   */
  const valueLinesRow = (
    <button type="button" onClick={() => setIsValueLinesOpen(true)}
      data-emui="row" className="group w-full flex items-center gap-3 rounded-2xl bg-zinc-50 ring-1 ring-zinc-100/0 px-4 py-3 text-left transition-all duration-150 hover:-translate-y-0.5 hover:ring-zinc-200 hover:shadow-[0_10px_22px_-16px_rgba(60,40,30,0.5)] active:translate-y-0 cursor-pointer">
      {valueLines.length > 0 ? (
        <span data-emui="row-icon" className="flex items-center justify-center w-[22px] h-[22px] rounded-full shrink-0" style={{ background: "var(--brand-color, #18181b)", color: "var(--brand-on, #fff)" }}><Check className="h-3 w-3" strokeWidth={3.5} /></span>
      ) : (
        <span data-emui="row-icon" className="flex items-center justify-center w-[22px] h-[22px] rounded-full bg-emerald-100 shrink-0">
          <ListChecks className="h-[13px] w-[13px] text-emerald-600" />
        </span>
      )}
      <span className="flex-1 min-w-0">
        <span className={`block text-sm truncate ${valueLines.length > 0 ? "font-medium text-zinc-800" : "text-zinc-500"}`}>{valueLines.length > 0 ? tf("whatBuyersGet") : tf("addWhatBuyersGet")}</span>
        <span className="block text-[12.5px] text-zinc-500 truncate">
          {valueLines.length > 0
            ? tf("whatBuyersGetSummary", { count: valueLines.length, total: formatMoney(sumValueLines(valueLines), tiers[0]?.currency || "EUR") })
            : tf("addWhatBuyersGetHint")}
        </span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400" />
    </button>
  );

  return (
    <StripeOwnerProvider value={stripeOwnerValue}>
    <div>
      {/* ─── LISTING — the event's own details (title, banner, schedule,
            location, description, tags, category). Hidden on the wizard's
            pricing step (page="commerce"); shown alone on page="listing". ─── */}
      {showListing && (
      <div className={`space-y-5 ${maxWidthClassName}`}>
          {/* Ownership selector */}
          {ownership && onOwnershipChange && (
            <div className="relative inline-block">
              <button type="button" onClick={() => setOwnershipOpen(!ownershipOpen)}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-zinc-100 hover:bg-zinc-200/70 transition-colors cursor-pointer text-[13px] text-zinc-700">
                {ownership === "community" ? (
                  communityIcon ? <img src={communityIcon} alt="" className="w-4 h-4 rounded object-cover" /> : <div className="w-4 h-4 rounded bg-zinc-300 flex items-center justify-center text-[8px] font-bold text-white">{communityName?.[0]}</div>
                ) : (
                  userAvatar ? <img src={userAvatar} alt="" className="w-4 h-4 rounded-full object-cover" /> : <div className="w-4 h-4 rounded-full bg-zinc-300 flex items-center justify-center text-[8px] font-bold text-white">{userName?.[0]}</div>
                )}
                <span><span className="text-zinc-400">{tf("ownedBy")} </span><span className="font-medium">{ownership === "community" ? communityName : userName}</span></span>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-zinc-400"><polyline points="6 9 12 15 18 9" /></svg>
              </button>
              {ownershipOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setOwnershipOpen(false)} />
                  <div className="absolute left-0 top-full mt-1 z-20 bg-white rounded-xl shadow-lg ring-1 ring-zinc-200 py-1 min-w-[240px]">
                    <button type="button" onClick={() => { onOwnershipChange("community"); setOwnershipOpen(false); }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-zinc-50 cursor-pointer">
                      {communityIcon ? <img src={communityIcon} alt="" className="w-6 h-6 rounded object-cover" /> : <div className="w-6 h-6 rounded bg-zinc-200 flex items-center justify-center text-[10px] font-bold text-zinc-500">{communityName?.[0]}</div>}
                      <div className="flex-1 text-left">
                        <p className="text-sm font-medium text-zinc-800">{communityName}</p>
                        <p className="text-[11px] text-zinc-400">{tf("communityEvent")}</p>
                      </div>
                      {ownership === "community" && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-emerald-500 shrink-0"><polyline points="20 6 9 17 4 12" /></svg>}
                    </button>
                    <button type="button" onClick={() => { onOwnershipChange("personal"); setOwnershipOpen(false); }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-zinc-50 cursor-pointer">
                      {userAvatar ? <img src={userAvatar} alt="" className="w-6 h-6 rounded-full object-cover" /> : <div className="w-6 h-6 rounded-full bg-zinc-200 flex items-center justify-center text-[10px] font-bold text-zinc-500">{userName?.[0]}</div>}
                      <div className="flex-1 text-left">
                        <p className="text-sm font-medium text-zinc-800">{userName}</p>
                        <p className="text-[11px] text-zinc-400">{tf("personalEvent")}</p>
                      </div>
                      {ownership === "personal" && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-emerald-500 shrink-0"><polyline points="20 6 9 17 4 12" /></svg>}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Decorative orientation banner — no input lives inside it, it just
              tells a host what this step is for before the name field asks
              for anything. Lavender rather than FormNoticeBanner's amber: this
              is not a warning, there's nothing to fix here. */}
          {/* Not in the creation wizard: the approved mock goes straight from the step title to the name field,
              and the name field's own label and helper line already say what this step is for. */}
          {page !== "details" && (
            <InfoBanner
              title={tf("basicsTitle")}
              body={tf("basicsBody")}
              icon={<PenLine className="h-[12px] w-[12px]" strokeWidth={2.6} />}
            />
          )}

          {/* Event name */}
          <div>
            {page === "details" ? (
              /*
               * In the wizard the name is the one field people skipped: it read as a
               * pale heading, not an input. It now has a label, a visible box and an
               * ink border on focus, and it takes the cursor on load. A press of Next
               * with no name shows the red line (showErrors) and the form scrolls here.
               */
              <>
                <div className="mb-2 flex items-baseline justify-between">
                  <label htmlFor="ev-name" className="text-[13px] font-semibold text-zinc-900">{tf("nameLabel")}</label>
                  <span className="text-xs text-zinc-500">{tf("nameRequiredTag")}</span>
                </div>
                <input
                  id="ev-name"
                  autoFocus={!initialData?.name}
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder={tf("namePlaceholder")}
                  aria-invalid={listingNameTooLong(name) || (showErrors && !name.trim()) || undefined}
                  aria-required="true"
                  className={`cw2-name h-[60px] w-full rounded-xl border bg-white px-4 text-[20px] font-semibold text-zinc-900 outline-none transition-shadow placeholder:font-medium placeholder:text-zinc-500 ${
                    showErrors && !name.trim() ? "border-red-600" : "border-zinc-300 focus:border-zinc-900"
                  }`}
                />
                {/* The limit is always on screen (n/100), not a surprise in the last 20 characters. */}
                <div className="mt-2 flex items-start justify-between gap-3">
                  {showErrors && !name.trim() ? (
                    <p className="m-0 text-[13px] font-medium text-red-600" role="alert">{tf("nameRequiredShort")}</p>
                  ) : (
                    <p className="m-0 text-[13px] text-zinc-500">{tf("nameHelper")}</p>
                  )}
                  <span
                    data-testid="name-count"
                    aria-live="polite"
                    className={`shrink-0 text-[13px] tabular-nums ${listingNameTooLong(name) ? "font-medium text-red-600" : "text-zinc-500"}`}
                  >
                    {name.trim().length}/{LISTING_NAME_MAX}
                  </span>
                </div>
              </>
            ) : (
              <>
            <input value={name} onChange={e => setName(e.target.value)}
              placeholder={tf("namePlaceholder")}
              aria-invalid={listingNameTooLong(name) || undefined}
              className="w-full text-[28px] font-bold text-zinc-900 placeholder:text-zinc-300 bg-transparent border-none outline-none p-0 leading-tight" />
            {showErrors && !name.trim() && (
              <p className="mt-2 flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1.5 text-[13px] text-amber-700">
                <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                </span>
                {tf("nameRequired")}
              </p>
            )}
              </>
            )}
            {/*
              * Silent until it is nearly relevant, then a countdown, then a
              * plain statement of how much has to go. The rename modal and the
              * edit drawer have capped this at 100 all along; creation is only
              * now honouring it. See lib/listingNameLimit.
              */}
            {(page === "details" ? listingNameTooLong(name) : LISTING_NAME_MAX - name.trim().length <= NAME_COUNTER_FROM) && (
              <p className={`mt-2 text-[13px] tabular-nums ${listingNameTooLong(name) ? "text-red-600 font-medium" : "text-zinc-400"}`}>
                {listingNameTooLong(name)
                  ? tf("nameTooLong", { over: name.trim().length - LISTING_NAME_MAX })
                  : tf("nameLeft", { left: LISTING_NAME_MAX - name.trim().length })}
              </p>
            )}
          </div>

          {/* The event's images: a cover, then (with an upload route) a
              gallery, all framed to one shape (square unless the host app
              set config.eventImageAspect). Pick → cropper → uploaded. The
              community's image rules apply here. See EventImagesEditor. */}
          <EventImagesEditor
            images={images}
            onChange={setImages}
            rules={eventImageRules ?? null}
            upload={uploadEventImage}
            disabled={eventImageRules === undefined}
            aspect={eventImageAspect}
            cover={imagesCover}
          />

          {/* Schedule — compact, inline (the creation wizard shows the approved flat Start/End panel with the timezone tile) */}
          <div className={page === "details" ? "" : "rounded-2xl bg-zinc-50 ring-1 ring-zinc-100/0 overflow-hidden"}>
            <EventTimestamps
              flat
              clean={page === "details"}
              startDate={startDate}
              endDate={endDate}
              startTime={startTime}
              endTime={endTime}
              timezone={timezone}
              onStartDateChange={pickStartDate}
              onEndDateChange={setEndDate}
              onStartTimeChange={setStartTime}
              onEndTimeChange={setEndTime}
              onTimezoneChange={setTimezone}
              errors={formErrors}
              tba={dateTba}
              onTbaChange={setDateTba}
            />
          </div>

          {/* Detail rows — done-states (check + snippet) + hover motion */}
          <div className="space-y-2.5">
            <button type="button" onClick={() => setIsLocationOpen(true)}
              data-emui="row" className="group w-full flex items-center gap-3 rounded-2xl bg-zinc-50 ring-1 ring-zinc-100/0 px-4 py-3 text-left transition-all duration-150 hover:-translate-y-0.5 hover:ring-zinc-200 hover:shadow-[0_10px_22px_-16px_rgba(60,40,30,0.5)] active:translate-y-0 cursor-pointer">
              {hasLocation ? (
                <span data-emui="row-icon" className="flex items-center justify-center w-[22px] h-[22px] rounded-full shrink-0" style={{ background: "var(--brand-color, #18181b)", color: "var(--brand-on, #fff)" }}><Check className="h-3 w-3" strokeWidth={3.5} /></span>
              ) : (
                /* Colored badge only in the UNANSWERED state — the moment a
                   location is set, the brand-color checkmark above takes
                   over and this never shows again. */
                <span data-emui="row-icon" className="flex items-center justify-center w-[22px] h-[22px] rounded-full bg-green-100 shrink-0">
                  <MapPin className="h-[13px] w-[13px] text-green-600" />
                </span>
              )}
              <span className="flex-1 min-w-0">
                <span className={`block text-sm truncate ${hasLocation ? "font-medium text-zinc-800" : "text-zinc-500"}`}>{hasLocation ? tf("location") : tf("addLocation")}</span>
                {/* Subtitle in BOTH states now: unanswered says what the field
                    is for, answered keeps showing the actual summary. */}
                <span className="block text-[12.5px] text-zinc-500 truncate">
                  {hasLocation ? locationSummary : tf("addLocationHint")}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400" />
            </button>

            <button type="button" onClick={() => setIsDescriptionOpen(true)}
              data-emui="row" className="group w-full flex items-center gap-3 rounded-2xl bg-zinc-50 ring-1 ring-zinc-100/0 px-4 py-3 text-left transition-all duration-150 hover:-translate-y-0.5 hover:ring-zinc-200 hover:shadow-[0_10px_22px_-16px_rgba(60,40,30,0.5)] active:translate-y-0 cursor-pointer">
              {descriptionPreview ? (
                <span data-emui="row-icon" className="flex items-center justify-center w-[22px] h-[22px] rounded-full shrink-0" style={{ background: "var(--brand-color, #18181b)", color: "var(--brand-on, #fff)" }}><Check className="h-3 w-3" strokeWidth={3.5} /></span>
              ) : (
                <span data-emui="row-icon" className="flex items-center justify-center w-[22px] h-[22px] rounded-full bg-amber-100 shrink-0">
                  <FileText className="h-[13px] w-[13px] text-amber-600" />
                </span>
              )}
              <span className="flex-1 min-w-0">
                <span className={`block text-sm truncate ${descriptionPreview ? "font-medium text-zinc-800" : "text-zinc-500"}`}>{descriptionPreview ? tf("description") : tf("addDescription")}</span>
                <span className="block text-[12.5px] text-zinc-500 truncate">
                  {descriptionPreview || tf("addDescriptionHint")}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400" />
            </button>

            <CategoryPickerRow
              categories={categories ?? []}
              categoryId={categoryId}
              subCategoryId={subCategoryId}
              noun="event"
              onChange={({ categoryId: c, subCategoryId: sc }) => {
                setCategoryId(c);
                setSubCategoryId(sc);
              }}
            />

            <button type="button" onClick={() => setIsTagsOpen(true)}
              data-emui="row" className="group w-full flex items-center gap-3 rounded-2xl bg-zinc-50 ring-1 ring-zinc-100/0 px-4 py-3 text-left transition-all duration-150 hover:-translate-y-0.5 hover:ring-zinc-200 hover:shadow-[0_10px_22px_-16px_rgba(60,40,30,0.5)] active:translate-y-0 cursor-pointer">
              {tags.length > 0 ? (
                <span data-emui="row-icon" className="flex items-center justify-center w-[22px] h-[22px] rounded-full shrink-0" style={{ background: "var(--brand-color, #18181b)", color: "var(--brand-on, #fff)" }}><Check className="h-3 w-3" strokeWidth={3.5} /></span>
              ) : (
                <span data-emui="row-icon" className="flex items-center justify-center w-[22px] h-[22px] rounded-full bg-purple-100 shrink-0">
                  <TagIcon className="h-[13px] w-[13px] text-purple-600" />
                </span>
              )}
              <span className="flex-1 min-w-0">
                <span className={`block text-sm truncate ${tags.length > 0 ? "font-medium text-zinc-800" : "text-zinc-500"}`}>{tags.length > 0 ? tf("tags") : tf("addTags")}</span>
                {/* Subtitle in BOTH states, matching every other row on this
                    step — was answered-only, leaving the unanswered row with
                    no hint of what it's for. */}
                <span className="block text-[12.5px] text-zinc-500 truncate">
                  {tags.length > 0 ? tags.map(t => t.name).join(" · ") : tf("addTagsHint")}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400" />
            </button>

            {/* Not in the creation wizards: there the row belongs to the pricing step. */}
            {page === "all" && valueLinesRow}
          </div>
      </div>
      )}


      {/* ─── Options — pricing (ticket tiers) + the host's approval gate, plus
            community access. On the wizard these are the pricing/approval step
            (page="commerce"), hidden on page="listing". Community access stays
            gated by hideVisibility within and, in the wizard, lives on its own
            access step. ─── */}
      {/* On md+ aligned with the form column (264px = image width 240 + gap 24).
          On mobile no left padding — section uses full container width. */}
      {/* ─── Tickets & sign-up (creation wizard v2) ───────────────────────────
          Built to the approved playful board: slim ticket rows, then what holds
          for the WHOLE event (capacity, the registration form, approval), then
          the optional extras (member prices, what buyers get, donations). The
          expanded ticket card with its Capacity / Sign-up form / Status strip,
          the lavender "business model" banner, the separate Approval block and
          the "Good to know" tip belonged to the old single page and are not on
          this step. Every other page keeps the layout below. */}
      {page === "tickets" && (() => {
        const visibleTiers = tiers;
        const own = tiers.filter((t) => t.name.trim() && tierFormMode(t) === "own").map((t) => t.name.trim());
        const asks = formSummary(sharedForm);
        const capacityOutcomeText = (() => {
          if (eventCapNum == null || !Number.isFinite(eventCapNum)) return tf("capacityOff");
          const o = capacityOutcome(eventCapNum, tiers.map((t) => parseCapacity(t.capacity)));
          return o.kind === "over" ? tcap("outcomeOver", { total: o.total, capacity: o.capacity })
            : o.kind === "under" ? tcap("outcomeUnder", { total: o.total, capacity: o.capacity })
            : o.kind === "uncapped" ? tcap("outcomeUncapped", { capacity: o.capacity })
            : tcap("hintSet");
        })();
        return (
          <div className={`${maxWidthClassName} mt-8 cw2`} data-testid="tickets-step-v2">
            <WizardMotionStyles />

            {/* T-320: tickets can be prepared on a dateless event, but a paid
                one keeps sign-up closed until it has a date. Said HERE, where the host sets prices. */}
            {dateTba && (
              <InfoBanner
                title={tf("tbaTicketsTitle")}
                body={tf("tbaTicketsBody")}
                icon={<CalendarClock className="h-[12px] w-[12px]" strokeWidth={2.6} />}
                className="mb-3"
              />
            )}

            {/* No account to be paid into yet: say whose it is, with the pair of icons. */}
            {stripeBannerOwner && <StripeOwnerBanner owner={stripeBannerOwner} />}

            <V2Section first title={tf("sectionTickets")} sub={priceTba ? tp("ticketsSub") : signup.opensLater ? ts("ticketsOptional") : tf("sectionTicketsSub")} rowTestId="v2-ticket-row">
              {/* Price to be announced: the prices stay with the host until
                  they announce them, and sign-up waits (it turns "Sign-up
                  opens" to Later). Turning it off leaves that as it is. */}
              <V2ToggleRow
                icon={<TagIcon size={19} strokeWidth={1.9} />}
                tint="indigo"
                title={tp("switchTitle")}
                sub={tp("switchSub")}
                checked={priceTba}
                onToggle={() => setSignup((s) => withPriceTba(s, !(s.priceTba === true)))}
                testId="price-tba-row"
              />
              {visibleTiers.map((t) => {
                const published = t.publishedAt !== null && t.publishedAt !== undefined;
                const limit = ticketLimitLabel(t.capacity, eventCapNum, tf);
                const form = tierFormMode(t) === "own" ? tf("ownForm") : sharedForm ? tf("eventsForm") : null;
                const blank = (t.price ?? "").trim() === "";
                const facts = [limit, form, ownMemberPricesNote(t), published ? null : tf("draft")].filter(Boolean).join(" · ");
                const flatOff = flatOffNote(t);
                return (
                  <V2TicketRow
                    key={t.localId}
                    icon={<Ticket size={19} strokeWidth={1.9} />}
                    name={t.name || tf("unnamedTier")}
                    sub={flatOff ? (
                      <>
                        <span
                          style={{ color: flatOff.error ? "#b42318" : "#b45309" }}
                          data-testid={flatOff.error ? "ticket-flat-off-over" : "ticket-flat-off-free"}
                        >
                          {flatOff.text}
                        </span>
                        {facts ? ` · ${facts}` : null}
                      </>
                    ) : facts}
                    price={blank ? tf("priceNeeded") : formatPrice(Math.max(parseFloat(t.price) || 0, 0), t.currency)}
                    priceNeeded={blank}
                    onClick={() => openTierEditor(t.localId)}
                  />
                );
              })}
              <V2AddButton onClick={() => addAndEditTier()}>{tf("addTicket")}</V2AddButton>
              {priceTba && <p className="mx-1 -mt-1 text-[13px] text-zinc-500" data-testid="price-tba-add-hint">{tp("addTicketHint")}</p>}

              {/* T-519: ONE currency for the whole event, set here and nowhere
                  else in the wizard. Saving it rewrites every ticket and the
                  donation, so a checkout never mixes currencies. Per-ticket
                  currencies are a later step. */}
              <V2Row
                icon={<Banknote size={19} strokeWidth={1.9} />}
                tint="indigo"
                title={tf("currencyRowTitle")}
                sub={tf("currencyRowSub", { currency: currencyDisplayName(eventCurrency), symbol: currencySymbolOf(eventCurrency) })}
                onClick={() => setIsCurrencyOpen(true)}
                testId="event-currency-row"
              />
            </V2Section>

            <V2Section title={tf("sectionDonations")} sub={tf("sectionDonationsSub")}>
              {/* One plain row, like capacity. It opens a window that holds the
                  on/off switch and every setting (T-529); nothing expands here. */}
              <div className="cw2-don">
                <DonationsField
                  renderRow={(row) => (
                    <V2Row
                      icon={<Heart size={19} strokeWidth={1.9} />}
                      tint="capacity"
                      title={row.title}
                      sub={row.sub}
                      value={row.value}
                      onClick={row.onOpen}
                      testId="donations-row"
                    />
                  )}
                  stripePair={stripeOwnerValue ? <StripeOwnerPair owner={stripeOwnerValue} size={36} ring="#fff" /> : undefined}
                  donation={donation}
                  onUpdate={(patch) => {
                    setPresetDirty(true);
                    setDonation((d) => ({ ...d, ...patch }));
                  }}
                  defaultCurrency={tiers[0]?.currency || "EUR"}
                  receive={stripeStatus.known ? {
                    ready: !!stripeStatus.connected,
                    onConnect: () => {
                      const url = stripeStatusOverride?.connectUrl ?? (stripeConnectUrl ? stripeConnectUrl(communityTag) : undefined);
                      if (url) setPendingStripeLeaveUrl(url);
                    },
                  } : undefined}
                />
              </div>
            </V2Section>

            <V2Section title={tf("sectionRegistration")} sub={tf("sectionRegistrationSub")}>
              {/* Tickets soon (board TsWizard): one row, like Event capacity.
                  "Later" publishes the event with nothing on sale yet. */}
              <V2Row
                icon={<CalendarClock size={19} strokeWidth={1.9} />}
                tint="capacity"
                title={ts("title")}
                sub={!signup.opensLater ? ts("rowSubNow")
                  : priceTba && !signup.opensAt ? (signup.interestList ? tp("signupRowSub") : tp("signupRowSubNoList"))
                  : signup.opensAt ? ts("rowSubDate", { date: formatOpensAt(signup.opensAt, timezone) })
                  : signup.interestList ? ts("rowSubLater") : ts("rowSubLaterNoList")}
                value={!signup.opensLater ? ts("rowValueNow") : signup.opensAt ? formatOpensAt(signup.opensAt, timezone) : ts("rowValueLater")}
                onClick={() => setIsSignupOpen(true)}
                testId="signup-opens-row"
              />
              <V2Row
                icon={<Users size={19} strokeWidth={1.9} />}
                tint="capacity"
                title={tf("capacityRowTitle")}
                sub={capacityOutcomeText}
                /* A host app on the classic flow (eventWideRows) shows "Off" while
                   unset, as its own capacity box did, so the row always holds a
                   value. The v2 wizard keeps an empty value there. */
                value={eventCapNum != null && Number.isFinite(eventCapNum)
                  ? tf("capacityPlaces", { count: eventCapNum })
                  : eventWide ? tf("capacityInputOff") : undefined}
                onClick={() => setIsCapacityOpen(true)}
                testId="event-capacity-row"
              />
              <V2Row
                icon={<ClipboardList size={19} strokeWidth={1.9} />}
                tint="form"
                title={tf("registrationForm")}
                sub={`${asks || tf("registrationFormEmpty")}${own.length > 0 ? ` · ${tf("registrationFormOwn", { tickets: own.join(", "), count: own.length })}` : ""}`}
                onClick={() => { setEditTierLocalId(undefined); setEventFormOpen(true); setShowTierModal(true); }}
                testId="event-form-row"
              />
              <V2ToggleRow
                icon={<CircleCheck size={19} strokeWidth={1.9} />}
                tint="approval"
                title={tf("requireApprovalRow")}
                sub={requiresApproval ? tf("approvalOn") : tf("approvalOff")}
                checked={requiresApproval}
                onToggle={() => setRequiresApproval(!requiresApproval)}
                testId="approval-row"
              />
            </V2Section>

            <V2Section title={tf("sectionExtras")} sub={priceTba ? tp("extrasSub") : tf("sectionExtrasSub")}>
              {/* T-448: the event's member prices, for every paid ticket now
                  and later (boards T448-TicketsSet / -TicketsOff / -TicketsAllFree).
                  Greyed while every ticket is free: free tickets never get a
                  member price, so there is nothing for it to change yet. */}
              {showItemPricesRow && (anyPaidTicket ? (
                <V2Row
                  icon={<BadgePercent size={19} strokeWidth={1.9} />}
                  tint="memberPrices"
                  title={tim("row")}
                  sub={itemPricesSub}
                  onClick={openItemPrices}
                  testId="item-member-prices-row"
                />
              ) : (
                <button
                  type="button"
                  className="cw2-row"
                  disabled
                  aria-disabled="true"
                  data-testid="item-member-prices-row"
                  data-emui="row"
                  style={{ cursor: "default", background: "var(--mg-wash,#fafafa)", borderColor: "var(--mg-line,#f1eeea)" }}
                >
                  <span aria-hidden className="cw2-bub" data-emui="row-icon" style={{ background: "var(--mg-well-flat,#f4f4f5)", color: "#a1a1aa" }}>
                    <BadgePercent size={19} strokeWidth={1.9} />
                  </span>
                  <span className="cw2-t">
                    <b style={{ color: "#a1a1aa" }}>{tim("row")}</b>
                    <span style={{ color: "#a1a1aa" }}>{itemPricesSub}</span>
                  </span>
                  <ChevronRight size={16} className="shrink-0" style={{ color: "var(--mg-track,#e4e4e7)" }} aria-hidden />
                </button>
              ))}
              <V2Row
                icon={<ListChecks size={19} strokeWidth={1.9} />}
                tint="included"
                title={valueLines.length > 0 ? tf("whatBuyersGet") : tf("addWhatBuyersGet")}
                sub={valueLines.length > 0
                  ? tf("whatBuyersGetSummary", { count: valueLines.length, total: formatMoney(sumValueLines(valueLines), tiers[0]?.currency || "EUR") })
                  : tf("addWhatBuyersGetHint")}
                onClick={() => setIsValueLinesOpen(true)}
                testId="what-buyers-get-row"
              />
            </V2Section>

            <ConfirmLeaveModal
              open={pendingStripeLeaveUrl !== null}
              onCancel={() => setPendingStripeLeaveUrl(null)}
              onConfirm={() => {
                const url = pendingStripeLeaveUrl;
                setPendingStripeLeaveUrl(null);
                if (!url) return;
                // Same as the classic step's dialog: a host that opens Stripe in
                // a new tab (connectStripeInNewTab) keeps this form where it is.
                if (stripeStatusOverride?.connectInNewTab) window.open(url, "_blank", "noopener");
                else window.location.href = url;
              }}
              title={stripeStatusOverride?.copy?.title ?? tf("connectStripePayments")}
              message={stripeStatusOverride?.copy?.message ?? tf(stripeStatusOverride?.connectInNewTab ? "stripeNewTabMessage" : "stripeLeaveMessage")}
              confirmLabel={stripeStatusOverride?.copy?.confirm ?? tf("continueToStripe")}
              cancelLabel={tf("notNow")}
            />
          </div>
        );
      })()}

      {isCurrencyOpen && (
        <EventCurrencyWindow
          value={eventCurrency}
          onSave={(next) => {
            setTiers((ts) => ts.map((t) => ({ ...t, currency: next })));
            setDonation((d) => ({ ...d, currency: next }));
            setPresetDirty(true);
            setIsCurrencyOpen(false);
          }}
          onClose={() => setIsCurrencyOpen(false)}
        />
      )}

      {isSignupOpen && (
        <SignupOpensWindow
          value={signup}
          onSave={(next) => { setSignup((s) => ({ ...s, ...next })); setIsSignupOpen(false); }}
          onClose={() => setIsSignupOpen(false)}
        />
      )}

      {isCapacityOpen && (
        <EventCapacityWindow
          value={eventCapacity}
          taken={0}
          tickets={tiers.filter((t) => t.name.trim()).map((t) => ({
            name: t.name.trim(),
            capacity: t.capacity.trim() === "" ? null : parseInt(t.capacity, 10),
          }))}
          onSave={(next) => {
            setEventCapacity(next);
            // No contradictions: lowering the event below a ticket's own limit
            // brings that ticket down to match.
            const n = parseInt(next, 10);
            if (Number.isFinite(n) && n > 0) {
              setTiers((ts) => ts.map((t) => {
                const own = parseInt(t.capacity, 10);
                return t.capacity.trim() !== "" && Number.isFinite(own) && own > n ? { ...t, capacity: String(n) } : t;
              }));
            }
            setPresetDirty(true);
            setIsCapacityOpen(false);
          }}
          onClose={() => setIsCapacityOpen(false)}
        />
      )}

      {showCommerce && page !== "tickets" && (
      <div className={`${maxWidthClassName} mt-8`}>
        {/*
          Ticket tiers, unwrapped.
          
          This used to be an "EVENT OPTIONS" eyebrow over a zinc-50 card that
          held the tier list and the Add button. Both are gone: the step is
          already titled "Pricing" and subtitled "Set your ticket tiers", so the
          eyebrow restated the heading two lines above it, and the card was a
          grey box whose only contents were cards of their own — a container
          around a list that already reads as a list, which on the cream
          storefront background put three nested surfaces behind every tier.
          
          The tier rows and the Add button now sit directly in the column, so
          each tier card is the only surface in the group.
        */}

        {/* Orientation banner, same lavender/decorative treatment as the
            basics step's — no dismiss, no action, just framing for the three
            preset cards right below it. */}
        <InfoBanner
          title={tf("businessModelTitle")}
          body={tf("businessModelBody")}
          icon={<Wallet className="h-[12px] w-[12px]" strokeWidth={2.6} />}
          className="mb-3"
        />

        {/* T-320: tickets can be prepared on a dateless event, but a paid
            one keeps sign-up closed until it has a date. Said HERE, where the host sets prices,
            so a "Date to be announced" event is never mistaken for one on
            sale. */}
        {dateTba && (
          <InfoBanner
            title={tf("tbaTicketsTitle")}
            body={tf("tbaTicketsBody")}
            icon={<CalendarClock className="h-[12px] w-[12px]" strokeWidth={2.6} />}
            className="mb-3"
          />
        )}

        {/*
          ── Pricing presets ──────────────────────────────────────────────
          Three cards, one tap each, that set tiers+donation in bulk. The
          highlighted card is DERIVED from current state (selectedPreset
          above) rather than tracked separately, so hand-editing a tier price
          and coming back here shows the truth instead of a stale tap.
        */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-5 items-stretch">
          {(() => {
            const paidGateKnown = stripeStatus.known && stripeStatus.connected;
            const cards: { key: PresetKey; title: string; body: string; icon: React.ReactNode; popular?: boolean; locked?: boolean; hint?: string }[] = [
              {
                key: "free", title: tf("presetFreeTitle"), icon: <Ticket className="h-[18px] w-[18px]" strokeWidth={2} />,
                body: tf("presetFreeBody"),
              },
              {
                key: "paid", title: tf("presetPaidTitle"), icon: <CreditCard className="h-[18px] w-[18px]" strokeWidth={2} />, popular: true,
                body: tf("presetPaidBody"),
                locked: !paidGateKnown,
                hint: paidGateKnown ? undefined : (stripeStatusOverride?.copy?.paidHint ?? tf("connectStripePayments")),
              },
              {
                key: "donations", title: tf("presetDonationsTitle"), icon: <Heart className="h-[18px] w-[18px]" strokeWidth={2} />,
                body: tf("presetDonationsBody"),
                // Donations are money too — same Stripe requirement as "Paid
                // entry", and the same lock/hint treatment.
                locked: !paidGateKnown,
                hint: paidGateKnown ? undefined : (stripeStatusOverride?.copy?.donationsHint ?? tf("connectStripeDonations")),
              },
            ];
            return cards.map((c) => {
              const isSelected = selectedPreset === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => handlePresetClick(c.key)}
                  aria-pressed={isSelected}
                  data-emui="kind"
                  className={`relative h-full flex flex-col items-start text-left rounded-xl px-3.5 py-3 transition-colors cursor-pointer ${
                    c.locked ? "opacity-70" : ""
                  } ${
                    isSelected ? "border-2 border-zinc-900" : "border border-zinc-200 hover:border-zinc-300"
                  }`}
                >
                  {c.popular && (
                    <span className="absolute top-2 right-2 text-[10px] font-semibold uppercase tracking-wide bg-zinc-900 text-white px-1.5 py-0.5 rounded-full">{tf("popular")}</span>
                  )}
                  {/* Same fixed badge size and top position on every card, so
                      the three stay aligned regardless of title/body length. */}
                  <span className={`flex items-center justify-center w-9 h-9 rounded-full mb-2 shrink-0 ${c.locked ? "bg-zinc-100 text-zinc-400" : "bg-zinc-100 text-zinc-700"}`}>
                    {c.icon}
                  </span>
                  <p className="text-[13.5px] font-semibold text-zinc-800">{c.title}</p>
                  <p className="mt-0.5 text-[12px] text-zinc-500 leading-snug">{c.body}</p>
                  {c.hint && (
                    // Still clickable as a whole card (handlePresetClick sends
                    // the host to Stripe Connect when locked) — this hint is
                    // just the explicit affordance text, not a separate
                    // disabled-vs-enabled gate.
                    <p className="mt-1.5 text-[11.5px] font-medium text-amber-700">{c.hint}</p>
                  )}
                </button>
              );
            });
          })()}
        </div>

        <div>
            {tiers.length > 0 && (
              <div className="space-y-2 mb-3">
                {tiers.map((t) => {
                  const published = t.publishedAt !== null && t.publishedAt !== undefined;
                  const formCount = t.draftForm?.fields?.length ?? 0;
                  // inlineTierPrice (host apps, TEJÁ): the price sits on the
                  // card while Paid entry is picked. paidIntent, not only the
                  // derived preset, so the box stays put while a host types
                  // through "0" on the way to "0.50".
                  const priceOnCard = inlineTierPrice && (selectedPreset === "paid" || paidIntent) && t.priceMode !== "pwyw";
                  const blankPrice = (t.price ?? "").trim() === "";
                  const suggested = !!presetPrices && (isPresetAmount(t.price, presetPrices.paid)
                    || !!quickTiers?.some((q) => q.name === t.name && isPresetAmount(t.price, q.price)));
                  const card = (
                  /*
                   * The WHOLE row opens the tier editor, matching the product
                   * variant row.
                   *
                   * It used to be a div holding a button and a publish Switch
                   * side by side, because the two could not be nested. That
                   * split was the tell: the row could not be a drill-in while
                   * it also carried a control, so half of it was clickable and
                   * the chevron every other row in this wizard has was missing.
                   *
                   * The switch is gone rather than moved — TierEditView already
                   * renders publish state in its own section (Eye/EyeOff +
                   * "Published"/"Draft" + the switch), and PriceEditModal passes
                   * `onTogglePublish` unconditionally, so it is there in the
                   * create wizard too, not just on the manage page. Keeping a
                   * copy out here was one control writing another's value.
                   *
                   * Draft state stays VISIBLE in the summary line. It is
                   * information, not a control: an unpublished tier is one
                   * buyers cannot see, which should not require opening the
                   * editor to discover.
                   */
                  /* An expanded, clickable card: the whole row opens the tier editor,
                     with a chevron as the drill-in cue. A fact strip below surfaces
                     capacity and publish status so a host sees what's set inside and
                     that the row is editable. */
                  <button
                    key={t.localId}
                    type="button"
                    onClick={() => openTierEditor(t.localId)}
                    data-emui="row"
                    className="group w-full text-left rounded-xl bg-zinc-50 border border-zinc-100 hover:bg-zinc-100 hover:border-zinc-200 transition-all duration-150 cursor-pointer overflow-hidden"
                  >
                    <div className={`flex items-center gap-3 px-4 py-3${priceOnCard ? " pr-[156px]" : ""}`}>
                      <div data-emui="row-icon" className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-zinc-200 text-zinc-600">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[14px] font-semibold text-zinc-800 truncate">{t.name || tf("unnamedTier")}</p>
                        {/* A BLANK price is not free: "Paid entry" blanks it on
                            purpose so the host types one, and Save refuses it.
                            Showing "Free" hid the one tier that needed attention. */}
                        {(t.price ?? "").trim() === "" ? (
                          <p className="text-[12px] font-medium text-amber-700 mt-0.5 truncate">{tf("priceNeeded")}</p>
                        ) : priceOnCard && suggested ? (
                          <p className="text-[12px] text-zinc-500 mt-0.5 truncate" data-testid="tier-price-suggested">{tf("priceSuggested")}</p>
                        ) : (
                          <p className="text-[12px] text-zinc-400 mt-0.5 truncate">{formatPrice(Math.max(parseFloat(t.price) || 0, 0), t.currency)}</p>
                        )}
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400" />
                    </div>
                    {/* Facts ALWAYS show (even unset, as "Unlimited" / "Not set")
                        so a host discovers these exist behind the card. */}
                    <div className="flex flex-wrap border-t border-zinc-100">
                      <div className="flex-1 min-w-[110px] px-4 py-2.5 border-r border-zinc-100">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">{tf("capacity")}</p>
                        <p className="text-[13px] font-medium text-zinc-800 mt-0.5 tabular-nums">{ticketLimitLabel(t.capacity, eventCapNum, tf)}</p>
                      </div>
                      <div className="flex-1 min-w-[110px] px-4 py-2.5 border-r border-zinc-100">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">{tf("signupForm")}</p>
                        <p className="text-[13px] font-medium text-zinc-800 mt-0.5">{eventWide
                          // T-421: which form this ticket asks.
                          ? (tierFormMode(t) === "own" ? tf("ownForm") : sharedForm ? tf("eventsForm") : tf("notSet"))
                          : formCount > 0 ? tf("questions", { count: formCount }) : tf("notSet")}</p>
                      </div>
                      <div className="flex-1 min-w-[110px] px-4 py-2.5">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">{tf("status")}</p>
                        <p className="text-[13px] font-medium mt-0.5" style={{ color: published ? "#15803d" : "#a16207" }}>{published ? tf("published") : tf("draft")}</p>
                      </div>
                    </div>
                  </button>
                  );
                  if (!priceOnCard) return card;
                  /* A sibling of the card, not inside it: an input cannot sit
                     in a button, and the card must stay one drill-in. */
                  return (
                    <div key={t.localId} className="relative">
                      {card}
                      <label className={`absolute right-10 top-1.5 flex items-center h-11 w-[116px] rounded-lg border bg-white px-2.5 transition-colors focus-within:ring-2 focus-within:ring-zinc-900/15 ${blankPrice ? "border-amber-300" : "border-zinc-200 focus-within:border-zinc-400"}`}
                        data-testid="tier-inline-price" data-emui="num">
                        <span className="text-[13px] text-zinc-500 mr-1">{getSymbol(t.currency || "EUR")}</span>
                        <input type="number" inputMode="decimal" min="0" step="0.01" placeholder="0.00"
                          value={t.price}
                          aria-label={tf("tierPriceLabel", { name: t.name || tf("unnamedTier") })}
                          onChange={(e) => {
                            const v = e.target.value;
                            setTiers((ts) => ts.map((x) => (x.localId === t.localId ? { ...x, price: v } : x)));
                            // A typed price is the host's own: switching entry type now asks first.
                            setPresetDirty(true);
                          }}
                          className="w-full min-w-0 bg-transparent text-[14px] font-semibold text-zinc-900 tabular-nums outline-none" />
                      </label>
                    </div>
                  );
                })}
              </div>
            )}
            {(() => {
              const addButton = (
            <button type="button" onClick={() => addAndEditTier()}
              onMouseEnter={e => { const b = "var(--brand-text, var(--brand-color, #b8336a))"; e.currentTarget.style.color = b; e.currentTarget.style.borderColor = "color-mix(in srgb, var(--brand-color, #b8336a) 35%, transparent)"; e.currentTarget.style.background = "color-mix(in srgb, var(--brand-color, #b8336a) 6%, transparent)"; }}
              onMouseLeave={e => { e.currentTarget.style.color = ""; e.currentTarget.style.borderColor = ""; e.currentTarget.style.background = ""; }}
              data-emui="add"
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-[13px] font-medium text-zinc-500 border border-dashed border-zinc-200 rounded-xl cursor-pointer transition-all duration-150">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              {tf("addTicketTier")}
            </button>
              );
              // TEJÁ 0.109.5 (quickTiers): one tap adds a named ticket at its
              // price while Paid entry is picked; gone once that ticket exists.
              const quick = (selectedPreset === "paid" || paidIntent)
                ? (quickTiers ?? []).filter((q) => !tiers.some((t) => t.name.trim().toLowerCase() === q.name.trim().toLowerCase()))
                : [];
              if (quick.length === 0) return addButton;
              return (
                <div className="flex flex-wrap gap-2">
                  {quick.map((q) => (
                    <button key={q.name} type="button" onClick={() => addAndEditTier(q)} data-testid="quick-tier" data-emui="add"
                      className="flex items-center justify-center gap-2 px-3 py-2 min-h-[44px] text-[13px] font-medium text-zinc-600 border border-dashed border-zinc-200 rounded-xl cursor-pointer transition-colors duration-150 hover:border-zinc-300 hover:bg-zinc-50">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                      {tf("quickTier", { name: q.name, price: formatPrice(q.price, "EUR") })}
                    </button>
                  ))}
                  <div className="flex-1 min-w-[160px]">{addButton}</div>
                </div>
              );
            })()}

            {/* ── Registration form ── (T-421, with event-wide rows): the event's own
                sign-up form, asked by every ticket without one of its own. */}
            {eventWide && (() => {
              const own = tiers.filter((t) => t.name.trim() && tierFormMode(t) === "own").map((t) => t.name.trim());
              const asks = formSummary(sharedForm);
              return (
                <>
                <p className="mt-6 text-[11px] font-semibold uppercase tracking-wider text-zinc-400" data-testid="whole-event-label">{tf("sectionWholeEvent")}</p>
                <button type="button" onClick={() => { setEditTierLocalId(undefined); setEventFormOpen(true); setShowTierModal(true); }}
                  className="mt-2 group w-full flex items-center gap-3 rounded-2xl bg-zinc-50 px-4 py-3 text-left transition-colors duration-150 hover:bg-zinc-100 cursor-pointer"
                  data-testid="event-form-row" data-emui="row">
                  <span data-emui="row-icon" className="flex items-center justify-center w-[30px] h-[30px] rounded-full bg-indigo-100 text-indigo-700 shrink-0"><ClipboardList className="h-4 w-4" /></span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium text-zinc-800">{tf("registrationForm")}</span>
                    <span className="block text-[12px] text-zinc-500 mt-0.5 truncate">
                      {asks || tf("registrationFormEmpty")}
                      {own.length > 0 ? ` · ${tf("registrationFormOwn", { tickets: own.join(", "), count: own.length })}` : ""}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400" />
                </button>
                {/* The event's places across every ticket (T-422/T-440). Typed
                    in place: one number does not need a window. Blank = off,
                    each ticket stops at its own limit. */}
                <div className="mt-2 flex items-center gap-3 rounded-2xl bg-zinc-50 px-4 py-3" data-testid="event-capacity-row" data-emui="row">
                  <span data-emui="row-icon" className="flex items-center justify-center w-[30px] h-[30px] rounded-full bg-emerald-100 text-emerald-700 shrink-0"><Users className="h-4 w-4" /></span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium text-zinc-800">{tf("capacityRowTitle")}</span>
                    <span className="block text-[12px] text-zinc-500 mt-0.5">
                      {eventCapacity.trim() ? tf("capacityPlacesAll", { count: Number(eventCapacity) }) : tf("capacityOff")}
                    </span>
                  </span>
                  <label data-emui="num" className="flex items-center h-11 w-[92px] shrink-0 rounded-lg border border-zinc-200 bg-white px-2.5 transition-colors focus-within:border-zinc-400 focus-within:ring-2 focus-within:ring-zinc-900/15">
                    <input type="text" inputMode="numeric" pattern="[0-9]*" placeholder={tf("capacityInputOff")}
                      aria-label={tf("capacityRowTitle")}
                      value={eventCapacity}
                      // Whole places only, and no "0": blank is how it turns off.
                      onChange={(e) => setEventCapacity(e.target.value.replace(/\D/g, "").replace(/^0+/, ""))}
                      className="w-full min-w-0 bg-transparent text-[14px] text-right tabular-nums text-zinc-900 outline-none placeholder:text-zinc-400" />
                  </label>
                </div>
                </>
              );
            })()}


            {/* v2: what the event's places and the tickets' limits add up to,
                in one line (whichever fills first stops sales). */}
            {eventCapNum != null && Number.isFinite(eventCapNum) && (
              <p className="mt-2 px-1 text-[12px] leading-relaxed text-zinc-600" data-testid="event-capacity-outcome">
                {(() => {
                  const o = capacityOutcome(eventCapNum, tiers.map((t) => parseCapacity(t.capacity)));
                  return o.kind === "over" ? tcap("outcomeOver", { total: o.total, capacity: o.capacity })
                    : o.kind === "under" ? tcap("outcomeUnder", { total: o.total, capacity: o.capacity })
                    : o.kind === "uncapped" ? tcap("outcomeUncapped", { capacity: o.capacity })
                    : tcap("hintSet");
                })()}
              </p>
            )}


            {/* ── Member prices ── for the whole event (T-448): one row, one
                set of prices every paid ticket inherits, in place of a row per
                ticket. A ticket that keeps its own says so in the window. */}
            {showItemPricesRow && (
              <button type="button" onClick={openItemPrices} disabled={!anyPaidTicket}
                data-testid="item-member-prices-row"
                data-emui="row"
                className="mt-3 group w-full flex items-center gap-3 rounded-2xl bg-zinc-50 px-4 py-3 text-left transition-colors duration-150 enabled:hover:bg-zinc-100 enabled:cursor-pointer disabled:opacity-60">
                {itemPrices.length > 0 && anyPaidTicket ? (
                  <span data-emui="row-icon" className="flex items-center justify-center w-[30px] h-[30px] rounded-full shrink-0" style={{ background: "var(--brand-color, #18181b)", color: "var(--brand-on, #fff)" }}><Check className="h-4 w-4" strokeWidth={3.5} /></span>
                ) : (
                  <span data-emui="row-icon" className="flex items-center justify-center w-[30px] h-[30px] rounded-full bg-amber-100 text-amber-600 shrink-0"><BadgePercent className="h-4 w-4" /></span>
                )}
                <span className="flex-1 min-w-0">
                  <span className="block text-sm truncate font-medium text-zinc-800">{tim("row")}</span>
                  <span className="block text-[12.5px] truncate text-zinc-500">{itemPricesSub}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400" />
              </button>
            )}
        </div>

      {page === "commerce" && <div className="mt-6">{valueLinesRow}</div>}

      {/* ─── Donations ─── listing-level; its own row that opens a modal
          (desktop) / drawer (mobile). Its own row, separate from the tiers,
          because a donation applies to the whole event, not a single tier. Create takes
          no inline donationConfig, so the consumer PUTs `donation` to
          /communities/:tag/events/:id/donations after create. */}
      <div className="mt-6" data-emui="donations">
        <DonationsField
          donation={donation}
          onUpdate={(patch) => {
            // Manual edit through the donations UI, not a preset click — see
            // presetDirty's comment above. Presets write donation via
            // setDonation directly inside applyPreset, never through here.
            setPresetDirty(true);
            setDonation((d) => ({ ...d, ...patch }));
          }}
          defaultCurrency={tiers[0]?.currency || "EUR"}
          /*
           * Donations need somewhere to land. While the status is still
           * loading (or unknown) the row behaves as before; once known and
           * not connected, it offers "Connect Stripe", the same redirect the
           * "Free with donations" preset already uses.
           */
          receive={stripeStatus.known ? {
            ready: !!stripeStatus.connected,
            onConnect: () => {
              const url = stripeStatusOverride?.connectUrl ?? (stripeConnectUrl ? stripeConnectUrl(communityTag) : undefined);
              if (url) setPendingStripeLeaveUrl(url);
            },
          } : undefined}
        />
      </div>

      {/* Reset-confirm guard: only shown once a preset click would actually
          discard something (presetDirty). Applying is deferred to onConfirm;
          cancel does nothing, leaving the host's manual setup untouched. */}
      <DiscardPrompt
        open={pendingPresetClick !== null}
        onCancel={() => setPendingPresetClick(null)}
        onConfirm={() => {
          if (pendingPresetClick) applyPreset(pendingPresetClick);
          setPendingPresetClick(null);
        }}
        title={tf("resetPresetTitle")}
        message={tf("resetPresetMessage")}
        confirmLabel={tf("reset")}
      />

      <ConfirmLeaveModal
        open={pendingStripeLeaveUrl !== null}
        onCancel={() => setPendingStripeLeaveUrl(null)}
        onConfirm={() => {
          const url = pendingStripeLeaveUrl;
          setPendingStripeLeaveUrl(null);
          if (!url) return;
          // A new tab keeps this form, and everything in it, where it is.
          if (stripeStatusOverride?.connectInNewTab) window.open(url, "_blank", "noopener");
          else window.location.href = url;
        }}
        title={stripeStatusOverride?.copy?.title ?? tf("connectStripePayments")}
        message={stripeStatusOverride?.copy?.message ?? tf(stripeStatusOverride?.connectInNewTab ? "stripeNewTabMessage" : "stripeLeaveMessage")}
        confirmLabel={stripeStatusOverride?.copy?.confirm ?? tf("continueToStripe")}
        cancelLabel={tf("notNow")}
      />

      {/* Dismissible tip, bottom of the pricing step. See DismissibleTipBanner
          for why dismissal is local-only (no persistence pattern to reuse). */}
      <div className="mt-6">
        <DismissibleTipBanner
          title={tf("goodToKnow")}
          body={tf("goodToKnowBody")}
        />
      </div>
      </div>
      )}

      {/* ─── Access & visibility (settings step) ─────────────────────────────
          Attendees, location and community access moved OFF the Pricing step —
          they are "who can see / who can buy / do I approve" controls, so Pricing
          stays tickets + donations only. They live on "Policies & access" with the
          Approval + Refund block below (all gated on showSettings; the "all" page
          shows everything). */}
      {showAccessBlock && (
      <div className={`${maxWidthClassName} mt-8`}>

      {/* Orientation banner, same treatment as the basics/pricing steps'
          — a Shield icon here rather than the pencil/wallet those steps
          use, since this step is specifically about access and policy,
          not naming or money. */}
      <InfoBanner
        title={tf("policiesTitle")}
        body={tf("policiesBody")}
        icon={<Shield className="h-[12px] w-[12px]" strokeWidth={2.6} />}
      />

      {/* ─── Attendees ───
          Who can see WHO ELSE is coming. A third visibility axis, and its own
          card rather than a row under Approval, because it is not about
          approval: `viewability` gates the event, `accessibility` gates
          registering, this gates the roster. They do not move together — a
          fully public event with a private guest list is the case hosts asked
          for.

          A row that opens a picker, not a dropdown: four mutually exclusive
          options where each needs a sentence to be understood, and a dropdown
          can only show the sentence for the one already chosen.

          The choice only affects the customer-facing portal. Hosts and
          community leaders reach the roster through the event's manage page,
          which always asks for it as management, so nothing here can lock a
          host out of their own attendee list. Same reason as requiresApproval
          above, it is NOT community-scoped: a member hosting their own event
          owns this decision about their own guest list. */}
      <div className="mt-6">
        <p className="text-[11px] font-medium text-zinc-400 uppercase tracking-wider mb-2">{tf("attendees")}</p>
        {/* A ROW that opens a picker, not a dropdown.

            Four options where each needs a sentence to be understood, and a
            <select> can only show the sentence for the one already chosen — so
            the consequence of the other three is invisible at the moment you
            are choosing between them. The sheet lists all four with their
            explanation and ticks the current one, which is the same shape the
            location, description and category rows on this form already use. */}
        {/* The hint is NOT repeated here. It explains the concept, which is
            only useful next to the alternatives it has to be weighed against
            -- so it lives in the sheet below, and the row states the answer. */}
        <PolicyRow
          icon={<Users className="h-[18px] w-[18px] text-zinc-400 shrink-0 transition-colors group-hover:text-zinc-500" />}
          title={tf("guestListTitle")}
          value={selectedAttendeeOption ? tf(selectedAttendeeOption.labelKey) : ""}
          level={selectedAttendeeOption?.level ?? 3}
          onClick={() => setAttendeeVisibilityOpen(true)}
        />
      </div>

      <Dialog open={attendeeVisibilityOpen} onOpenChange={setAttendeeVisibilityOpen}>
        {/* hideClose, then our own: the built-in X is a bare 16px glyph at 70%
            opacity with no hit area to speak of, which on a white sheet reads
            as a smudge rather than a control. */}
        <DialogContent hideClose>
          <button
            type="button"
            onClick={() => setAttendeeVisibilityOpen(false)}
            aria-label={tf("close")}
            className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100 text-zinc-600 transition-colors hover:bg-zinc-200 hover:text-zinc-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
          <DialogHeader>
            <DialogTitle>{tf("guestListTitle")}</DialogTitle>
            <DialogDescription>
              {tf("guestListDescription")}
            </DialogDescription>
          </DialogHeader>

          {/* Radio semantics, not a list of buttons: these are four mutually
              exclusive answers to one question, and a screen reader should say
              so. Picking closes the sheet — there is nothing to confirm when a
              single choice IS the whole decision. */}
          <div role="radiogroup" aria-label={tf("guestListTitle")} className="py-1">
            {ATTENDEE_VISIBILITY_OPTIONS.map((o) => {
              const selected = o.value === attendeeVisibility;
              return (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setAttendeeVisibility(o.value);
                    setAttendeeVisibilityOpen(false);
                  }}
                  className={`group w-full flex items-center gap-3 px-3 py-3 text-left rounded-xl transition-colors cursor-pointer ring-1 ${
                    selected
                      ? "bg-zinc-50 ring-zinc-200"
                      : "ring-transparent hover:bg-zinc-100 hover:ring-zinc-200"
                  }`}
                >
                  <span className="flex-1 min-w-0">
                    <span className={`block text-sm ${selected ? "font-semibold text-zinc-900" : "font-medium text-zinc-800"}`}>
                      {tf(o.labelKey)}
                    </span>
                    <span className="block text-[12.5px] text-zinc-500">{tf(o.hintKey)}</span>
                  </span>
                  {/* EVERY row carries the control, filled only on the chosen
                      one. Drawing it solely on the selection left the other
                      three looking like plain text, so there was nothing to
                      tell you they could be picked — the affordance appeared
                      only after you had already found it. Empty ring vs filled
                      tick is the same vocabulary AccessibilityEditModal's
                      RadioRow uses. */}
                  {selected ? (
                    <span
                      className="flex items-center justify-center w-[22px] h-[22px] rounded-full shrink-0"
                      style={{ background: "var(--brand-color, #18181b)", color: "var(--brand-on, #fff)" }}
                    >
                      <Check className="h-3 w-3" strokeWidth={3.5} />
                    </span>
                  ) : (
                    <span
                      aria-hidden="true"
                      className="w-[22px] h-[22px] rounded-full border-2 border-zinc-300 shrink-0 transition-colors group-hover:border-zinc-400"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* A Close button INSIDE a footer, not acting AS the footer. The
              negative margins undo DialogContent's own p-6 so the hairline runs
              edge to edge, while the button stays inset and keeps the sheet's
              corner radius. Muted, because closing is not the action here —
              picking an option is, and it already closes the sheet. */}
          <div className="-mx-6 -mb-6 mt-2 border-t border-zinc-100 px-6 py-4">
            <button
              type="button"
              onClick={() => setAttendeeVisibilityOpen(false)}
              className="w-full rounded-lg bg-zinc-100 px-4 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-200 cursor-pointer"
            >
              {tf("close")}
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── Who can see the location ───
          A FOURTH visibility axis, sibling to the guest-list one above. It
          governs the PHYSICAL address only: some hosts keep a venue back until
          you hold a ticket. The online meeting link is a separate rule the host
          does not control here — it is always attendee-only — so this row is
          only meaningful for an event with a physical location. Same server-side
          enforcement and same manage-page exemption as the guest list. */}
      <div className="mt-6">
        <p className="text-[11px] font-medium text-zinc-400 uppercase tracking-wider mb-2">{tf("location")}</p>
        <PolicyRow
          icon={<MapPin className="h-[18px] w-[18px] text-zinc-400 shrink-0 transition-colors group-hover:text-zinc-500" />}
          title={tf("locationVisTitle")}
          value={selectedLocationOption ? tf(selectedLocationOption.labelKey) : ""}
          level={selectedLocationOption?.level ?? 3}
          onClick={() => setLocationVisibilityOpen(true)}
        />
      </div>

      <Dialog open={locationVisibilityOpen} onOpenChange={setLocationVisibilityOpen}>
        <DialogContent hideClose>
          <button
            type="button"
            onClick={() => setLocationVisibilityOpen(false)}
            aria-label={tf("close")}
            className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100 text-zinc-600 transition-colors hover:bg-zinc-200 hover:text-zinc-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
          <DialogHeader>
            <DialogTitle>{tf("locationVisTitle")}</DialogTitle>
            <DialogDescription>
              {tf("locationVisDescription")}
            </DialogDescription>
          </DialogHeader>

          <div role="radiogroup" aria-label={tf("locationVisTitle")} className="py-1">
            {LOCATION_VISIBILITY_OPTIONS.map((o) => {
              const selected = o.value === locationVisibility;
              return (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setLocationVisibility(o.value);
                    setLocationVisibilityOpen(false);
                  }}
                  className={`group w-full flex items-center gap-3 px-3 py-3 text-left rounded-xl transition-colors cursor-pointer ring-1 ${
                    selected
                      ? "bg-zinc-50 ring-zinc-200"
                      : "ring-transparent hover:bg-zinc-100 hover:ring-zinc-200"
                  }`}
                >
                  <span className="flex-1 min-w-0">
                    <span className={`block text-sm ${selected ? "font-semibold text-zinc-900" : "font-medium text-zinc-800"}`}>
                      {tf(o.labelKey)}
                    </span>
                    <span className="block text-[12.5px] text-zinc-500">{tf(o.hintKey)}</span>
                  </span>
                  {selected ? (
                    <span
                      className="flex items-center justify-center w-[22px] h-[22px] rounded-full shrink-0"
                      style={{ background: "var(--brand-color, #18181b)", color: "var(--brand-on, #fff)" }}
                    >
                      <Check className="h-3 w-3" strokeWidth={3.5} />
                    </span>
                  ) : (
                    <span
                      aria-hidden="true"
                      className="w-[22px] h-[22px] rounded-full border-2 border-zinc-300 shrink-0 transition-colors group-hover:border-zinc-400"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="-mx-6 -mb-6 mt-2 border-t border-zinc-100 px-6 py-4">
            <button
              type="button"
              onClick={() => setLocationVisibilityOpen(false)}
              className="w-full rounded-lg bg-zinc-100 px-4 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-200 cursor-pointer"
            >
              {tf("close")}
            </button>
          </div>
        </DialogContent>
      </Dialog>

        {/* ─── Community access ───
            Visibility and Purchase exist ONLY because a community owns this
            event: the backend refuses both on a personal one
            (COMMUNITY_SCOPED_EVENT_FIELDS, 403). They used to sit in the card
            above and simply vanish for a member host, which read as two
            missing features rather than one rule. Grouped and labelled, the
            absence explains itself. */}
        {!hideVisibility && (
          <div className="mt-6">
            <p className="text-[11px] font-medium text-zinc-400 uppercase tracking-wider mb-2">{tf("communityAccess")}</p>

            {/* The two questions read back as ONE rule, promoted above the
                controls - the card used to ask them in two groups and never
                state the combined result, which is exactly where "visible to
                Founding, registerable by anyone" hid. Null for a fully public
                event - that needs no narrating. */}
            {tierAccessConsequence(viewAccess, buyAccess, membershipTiers, "register") && (
              <p className="text-[12px] text-zinc-600 mb-3 px-1 leading-relaxed">
                {tierAccessConsequence(viewAccess, buyAccess, membershipTiers, "register")}
              </p>
            )}

            <div className="flex flex-col gap-3">
              <AccessAxisControl
                label={tf("whoCanSee")}
                value={viewAccess}
                onChange={changeViewAccess}
                tiers={membershipTiers}
                publicLabel={tf("whoCanSeePublic")}
              />
              <AccessAxisControl
                label={tf("whoCanRegister")}
                value={buyAccess}
                onChange={setBuyAccess}
                tiers={membershipTiers}
                publicLabel={tf("whoCanRegisterPublic")}
                ceiling={buyCeiling}
              />
            </div>

            <p className="text-[11px] text-zinc-400 mt-3 px-1">
              {tf("availableBecause", { community: communityName || tf("thisCommunity") })}
            </p>
          </div>
      )}
      </div>
      )}

      {/* ─── Policies & access (settings step) ─── Require-Approval.
          NOT community-scoped (outside COMMUNITY_SCOPED_EVENT_FIELDS), so a
          member hosting their own event may set it. The refund policy joins this
          block later. On "all" it renders after Community access above. */}
      {(showSettings || page === "tickets" || page === "access") && (
      <div className={`${maxWidthClassName} mt-8`}>
        {showApproval && (<>
        <p className="text-[11px] font-medium text-zinc-400 uppercase tracking-wider mb-2">{tf("approval")}</p>
        <div className="rounded-2xl bg-zinc-50 ring-1 ring-zinc-100/0 divide-y divide-zinc-100">
          <div
            onClick={() => setRequiresApproval(!requiresApproval)}
            className="w-full flex items-center justify-between px-5 py-4 cursor-pointer hover:bg-zinc-50/50 transition-colors">
            <div className="flex items-center gap-3">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-zinc-400"><path d="M9 12l2 2 4-4"/><circle cx="12" cy="12" r="10"/></svg>
              <div>
                <span className="text-sm font-medium text-zinc-800">{tf("requireApproval")}</span>
                {/*
                  * What is true RIGHT NOW, not what the feature is.
                  *
                  * This read "Review attendees before confirming their
                  * registration" in both positions -- a description of the
                  * switch, which the switch's own label already gives. Reading
                  * it told you nothing about which way it was set; you had to
                  * look at the toggle and work the consequence out yourself.
                  * Now the line changes with the setting and states the
                  * outcome, so the row answers "what happens when someone
                  * registers" without being interpreted.
                  */}
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  {requiresApproval
                    ? tf("approvalOn")
                    : tf("approvalOff")}
                </p>
              </div>
            </div>
            <Switch checked={requiresApproval}
              onCheckedChange={setRequiresApproval}
              onClick={e => e.stopPropagation()} />
          </div>
        </div>
        </>)}

        {showDiscovery && (<>
        {/* ─── Discovery (T-288) ───────────────────────────────────────────
            A SEPARATE SECTION FROM COMMUNITY ACCESS ABOVE, on purpose. Access
            asks who may see and who may register; this asks whether the event
            can be FOUND. They are independent: an unlisted event can be open
            to anyone with the link (a client's birthday) or members-only (a
            rehearsal nobody advertises). Folding this into the access ladder
            would make the second combination impossible to express.

            Like requiresApproval, NOT community-scoped: a member hosting
            their own event owns the choice about whether their own party is
            advertised, and scoping it would take the setting away from
            exactly the hosts most likely to need it. */}
        <div className="mt-6">
          <p className="text-[11px] font-medium text-zinc-400 uppercase tracking-wider mb-2">{tf("discovery")}</p>
          <div className="rounded-2xl bg-zinc-50 ring-1 ring-zinc-100/0 divide-y divide-zinc-100">
            <div
              onClick={() => setListed(!listed)}
              className="w-full flex items-center justify-between px-5 py-4 cursor-pointer hover:bg-zinc-50/50 transition-colors">
              <div className="flex items-center gap-3">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-zinc-400"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>
                <div>
                  <span className="text-sm font-medium text-zinc-800">{tf("showOnCalendar")}</span>
                  {/*
                    * What is true RIGHT NOW, the same rule the approval row
                    * above follows.
                    *
                    * ⚠️ THE "off" LINE MUST KEEP SAYING THE SECOND SENTENCE.
                    * Unlisted is NOT access control, and it was deliberately
                    * left uncoupled from approval (28 October 2026) so a host
                    * who needs the guest list enforced says so separately.
                    * A host who reads "only people with the link" and stops
                    * there will believe this protects a private hire, and a
                    * forwarded link will quietly put a stranger on a client's
                    * guest list. The sentence is the only thing standing
                    * between that belief and that outcome.
                    */}
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    {listed
                      ? tf("listedOn")
                      : requiresApproval
                        ? tf("listedOffApproval")
                        : tf("listedOff")}
                  </p>
                </div>
              </div>
              <Switch checked={listed}
                onCheckedChange={setListed}
                onClick={e => e.stopPropagation()} />
            </div>
          </div>
          {/*
            * A hidden event must be IMPOSSIBLE to miss. This switch sits near the
            * bottom of a long form behind small grey help text, and the row
            * toggles on any tap, so a host can turn it off without noticing and
            * then wonder why the event is on no list (a real founder event
            * stayed off her own website for a week this way, 2 Nov 2026). The
            * outcome is stated in plain words, at reading size, with the one
            * action that undoes it right beside it.
            */}
          {/* The wizard's access step already says who can find the event (what
              this adds up to), so this warning is only for the single-page form. */}
          {!listed && !v2Slices && (
            <div role="alert"
              className="mt-3 rounded-2xl bg-amber-50 ring-1 ring-amber-200 px-5 py-4 flex items-start justify-between gap-4">
              <div>
                <p className="text-[15px] font-semibold text-amber-900">{tf("unlistedWarningTitle")}</p>
                <p className="text-[14px] text-amber-800 mt-1">{tf("unlistedWarningBody")}</p>
              </div>
              <button type="button" onClick={() => setListed(true)}
                className="shrink-0 rounded-xl bg-amber-900 text-white px-4 py-2 text-[14px] font-semibold hover:opacity-90">
                {tf("unlistedWarningAction")}
              </button>
            </div>
          )}
        </div>
        {/* Creation wizard v2: what the two access answers add up to, drawn
            as two paths (members, everyone else). The access step only; the
            manage drawer keeps its one-line consequence above. */}
        {page === "access" && (
          <AccessSummaryCard
            kind="event"
            see={!listed ? "link" : (!hideVisibility && viewAccess.mode !== "public" ? "members" : "everyone")}
            act={!hideVisibility && buyAccess.mode !== "public" ? "members" : "anyone"}
          />
        )}
        </>)}

        {/* Refunds.

            Two different questions, decided by whether the COMMUNITY publishes
            its own cancellation terms:

            - It does: the host does not choose. A venue owns its refund policy
              and every event booked there inherits it, so this states the terms
              (RefundScheduleStatement). Asking a host hiring a room to pick
              their own refund rules was the wrong question, and worse, the
              answer was silently dropped on create until T-296 fixed that.
            - It does not: the host sets their own, with the SAME control the
              manage page's refund modal uses (RefundPolicyField). Standard =
              platform default window; None = buyers contact the host. */}
        {/* Only when something can be paid: a free event has nothing to refund. */}
        {showRefunds && formTiersHavePaid(tiers) && (
        <div className="mt-6">
          <p className="text-[11px] font-medium text-zinc-400 uppercase tracking-wider mb-2">{tf("refunds")}</p>
          {houseRefundBands && houseRefundBands.length > 0 ? (
            <RefundScheduleStatement
              bands={houseRefundBands}
              anchor="EVENT_START"
              {...(houseRefundTitle ? { title: houseRefundTitle } : {})}
            />
          ) : (
            <RefundPolicyField value={refundPolicy} onChange={setRefundPolicy} anchor="EVENT_START" />
          )}
        </div>
        )}
      </div>
      )}


      {/* ─── Description Editor Dialog ─── */}
      {/* The shared dialog (events, products and courses use the same one).
          It edits a draft, so Cancel now really discards: the old dialog wrote
          every keystroke straight into the form, and Cancel did what Done did. */}
      <DescriptionDialog
        open={isDescriptionOpen}
        title={tf("descriptionDialogTitle")}
        subtitle={tf("descriptionDialogBody")}
        value={description}
        placeholder={tf("descriptionPlaceholder")}
        cancelLabel={tf("cancel")}
        doneLabel={tf("done")}
        onCancel={() => setIsDescriptionOpen(false)}
        onDone={(next) => { setDescription(next); setIsDescriptionOpen(false); }}
      />

      {/* ─── Tier Manager Modal ───
          Uses the shared PriceEditModal in draftMode so the create-event
          experience matches the post-creation edit-event experience
          (3-level takeover, drag-to-reorder, PWYW, capacity, donations).
          Parent owns the tier state — modal calls onDraftCommit with the
          validated payload on Save, which we round-trip back into the
          TierItem[] state.

          No inner provider here — the consuming app wraps <EventForm> in
          EventManagementConfigProvider, so the modal reads apiBaseUrl +
          authHeaders from the same context the rest of the form uses. */}
      {showTierModal && (
        // A host app's suggested prices (presetPrices, TEJÁ) reach the ticket
        // editor's pricing step through this context; null = none.
        <PresetPricesContext.Provider value={presetPrices ?? null}>
        <PriceEditModal
          communityTag={communityTag}
          onClose={closeTierModal}
          onSaved={closeTierModal}
          /*
           * Console-only on purpose: EventForm has no toast host of its own,
           * and inventing one would collide with whatever the consuming app
           * renders. Safe only because PriceEditModal surfaces its own
           * failures inline (see saveError there) — until 2026-08-08 it did
           * not, so this stub meant a rejected Save printed to a console the
           * member never opens and changed nothing on screen. If a consumer
           * wants toasts, thread its own through rather than filling this in.
           */
          showToast={(msg) => console.warn("[EventForm tier modal]", msg)}
          draftMode
          // Member (tier) pricing in the create wizard; the overrides ride the
          // create-event payload. Community-owned events as before, and since
          // 2026-11-09 a host's own submission (memberPricingScope "seller").
          showMemberPricing={showMemberPricing}
          memberPricingScope={memberPricingScope}
          // T-448: each ticket uses the event's member prices or its own.
          itemMemberPricing={showMemberPricing ? { rows: itemPrices, onOpen: openItemPrices } : null}
          initialDraftTiers={tiersToDrafts(pendingNewTier ? [...tiers, pendingNewTier] : tiers)}
          openTierLocalId={editTierLocalId}
          focusMemberPricing={focusMemberPricing}
          // v2's tickets step sets the event's places (T-440) and the event's
          // own sign-up form (T-421) while creating.
          {...(page === "tickets" || eventWide ? { initialDraftEventCapacity: eventCapacity, initialDraftSharedForm: sharedForm } : {})}
          openEventForm={eventFormOpen}
          onDraftCommit={handleTiersCommit}
        />
        </PresetPricesContext.Provider>
      )}

      {/* ─── Member prices for the whole event (T-448) ───
          After the ticket editor so it stacks above it when opened from a
          ticket's "Prices" line. Saving stages the rows here; the host writes
          them once the event exists (EventFormData.itemMemberPricing). */}
      {itemPricesOpen && (
        <ItemMemberPricesModal
          segments={pricingSegments}
          value={itemPrices}
          currency={itemPricesCurrency}
          scope={memberPricingScope}
          loading={segmentsStatus === "loading"}
          tiers={tiers.map((t) => ({ ...t, key: t.localId }))}
          onSave={(next) => { setItemPrices(next); setItemPricesOpen(false); }}
          onClose={() => setItemPricesOpen(false)}
          // From the tickets step: open that ticket at its member prices. From
          // inside a ticket's editor (stacked): close back to it.
          onEditTier={(localId) => { setItemPricesOpen(false); if (!showTierModal) openTierEditor(localId, true); }}
        />
      )}

      {/* ─── Location Modal ─── */}
      {/*
        DRAWER ON A PHONE, MODAL ON A DESKTOP. This one earns it: the address
        autocomplete opens a list under the field, and a centred box on a phone
        put that list against the bottom of the viewport with the keyboard over
        it. Docked to the bottom edge the panel has a fixed top to grow from.

        The top-right X is BACK here, by request, and the `hideClose` note that
        used to sit in this spot went with it. The house rule it cited (bottom
        actions, no top-right X) still holds for short confirm dialogs; this is
        a form you can open, change your mind about, and want out of without
        reading to the end of it.
      */}
      {!v2Slices && (
      <Dialog open={isLocationOpen} onOpenChange={setIsLocationOpen}>
        <DialogContent className="sm:max-w-xl" mobileDrawer scrollBody>
          {/*
            HEADER holds still: the title, and the two controls that ADD to the
            list below. They used to sit UNDER the list, which is fine at two
            rows and useless at eight — the control that adds row nine was the
            one thing you had to scroll past nine rows to reach.
          */}
          <DialogHeader>
            <DialogTitle>{tf("locationDialogTitle")}</DialogTitle>
            <DialogDescription>{tf("locationDialogBody")}</DialogDescription>
            <LocationAddButtons
              className="pt-2"
              onAdd={(kind) => setLocations((prev) => addLocation(prev, kind))}
            />
          </DialogHeader>
          {/* Phase 2: the repeatable field replaces the single physical+online
              selector. `locations` is the source of truth; the legacy flat
              fields mirror its primary via the effect above. */}
          <DialogBody>
            <EventLocationsField
              value={locations}
              onChange={setLocations}
              hideAddButtons
              errors={locationSubmitted ? locationRowErrors : undefined}
            />
          </DialogBody>
          <DialogFooter>
            {/* secondary, not outline: an outline button reads as equal weight
                to Done and competes with it. */}
            {/*
              "Close", not "Cancel". Both buttons here do the same thing -
              setIsLocationOpen(false) - because the field edits `locations`
              in place and there is nothing to roll back. "Cancel" promised a
              discard it never performed.
            */}
            <Button variant="secondary" onClick={() => { setLocationSubmitted(false); setIsLocationOpen(false); }}>{tf("close")}</Button>
            {/*
              Done REFUSES an empty or malformed row rather than dropping it.
              The save path filters contentless locations out of the payload,
              so "Add online link" + blank + Done used to close the modal and
              make the row vanish without a word. Close still leaves freely --
              it is the way out, and it discards nothing the field has not
              already written.
            */}
            <Button
              onClick={() => {
                setLocationSubmitted(true);
                if (Object.keys(locationErrors(locations)).length > 0) return;
                setLocationSubmitted(false);
                setIsLocationOpen(false);
              }}
            >
              {tf("done")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      )}
      {/* In the creation wizard the location is a window like capacity and the
          sign-up form (EventLocationWindow); everywhere else the dialog above
          is unchanged. */}
      {v2Slices && isLocationOpen && (
        <EventLocationWindow
          value={locations}
          onChange={setLocations}
          onSave={() => { setLocationSubmitted(false); setIsLocationOpen(false); }}
          onClose={() => { setLocationSubmitted(false); setIsLocationOpen(false); }}
        />
      )}

      {isValueLinesOpen && (
        <ValueLinesModal
          initial={valueLines}
          currency={tiers[0]?.currency || "EUR"}
          onSave={(lines) => { setValueLines(lines); setIsValueLinesOpen(false); }}
          onClose={() => setIsValueLinesOpen(false)}
        />
      )}

      {/* ─── Tags Modal ─── */}
      <Dialog open={isTagsOpen} onOpenChange={setIsTagsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{tf("tagsDialogTitle")}</DialogTitle>
            <DialogDescription>{tf("tagsDialogBody")}</DialogDescription>
          </DialogHeader>
          <EventTags selectedTags={tags} onTagsChange={setTags} placeholder={tf("tagsPlaceholder")} />
          <DialogFooter>
            <Button onClick={() => setIsTagsOpen(false)}>{tf("done")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
    </StripeOwnerProvider>
  );
}

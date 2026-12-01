/**
 * Shared types for the PriceEditModal redesign.
 *
 * Extracted from the monolithic PriceEditModal.tsx as part of Phase A1/PR2.
 * Behavior identical to the old inline definitions — keeping the shapes
 * stable so the in-flight refactor can swap consumers piecemeal.
 */

// Type-only import — the backend member-pricing payload shape lives with
// the member-pricing domain module. Type-only keeps this circular-free
// (member-pricing.ts → helpers.ts → types.ts) at runtime.
import type { MemberPricingUpsert } from "./member-pricing";

/** Backend tier shape returned by GET /tiers. Installment fields are
 *  three-or-none: all three null = no plan, all three set = plan
 *  active. accessDurationMonths is intentionally absent — events bound
 *  access by event date. */
export interface Tier {
  id: string;
  name: string;
  description: string | null;
  capacity: number | null;
  /** Non-refunded sales — backend adds this to GET /tiers responses. */
  salesCount?: number;
  priceMode?: "fixed" | "pwyw" | null;
  pwywMinAmount?: number | null;
  /** Publish + auto-schedule (feat/event-tier-publish-and-schedule).
   *  All four are nullable at the schema level; null publishedAt = draft. */
  publishedAt?: string | null;
  salesStartAt?: string | null;
  salesEndAt?: string | null;
  autoScheduleEnabled?: boolean;
  /** Waves: the tier this one opens after (null = no wave rule). GET /tiers
   *  also says whether it is still waiting for that tier to sell out. */
  opensAfterTierId?: string | null;
  waitingForWave?: boolean;
  waitingForTierName?: string | null;
  products: {
    id: string;
    price: number;
    currency: string;
    installmentTotalPrice?: number | null;
    installmentCount?: number | null;
    installmentIntervalMonths?: number | null;
  };
}

/**
 * Character limits for a tier's name + description. The backend columns
 * are unbounded `text` and the API does no length check today, so these
 * are the product-chosen ceilings the UI enforces (maxLength + counter)
 * and validateTier guards. Keep in sync if backend validation is added.
 */
export const TIER_NAME_MAX = 80;
export const TIER_DESCRIPTION_MAX = 200;

/** Local draft state for a single tier card. Fields are display-unit
 *  strings (e.g. "20" for €20) so the input rows can be authored as-is
 *  without conversion. Save flips them to smallest-unit ints. */
export interface DraftTier {
  /** Stable client-side key (drag id, react key). Survives reorders. */
  localId: string;
  /** Existing tier id; undefined for unsaved drafts. */
  id?: string;
  name: string;
  description: string;
  price: string;
  currency: string;
  capacity: string;
  /** Whether the saved tier already has a registration form attached. */
  hasForm: boolean;
  /** Number of fields in the linked form (0 when not linked). */
  formFieldCount: number;
  /**
   * Draft-mode registration form, held locally until the tier exists.
   *
   * A saved tier's form lives server-side keyed on tierId, which is why a
   * tier being CREATED could not have one — no id to key on, so the modal
   * disabled the row with "Save first". The backend now accepts a form
   * inline on the create payload, so during create the builder edits this
   * instead and it ships with the tier.
   *
   * Only meaningful in draftMode. For a saved tier, hasForm/formFieldCount
   * describe the server's copy and this stays undefined.
   */
  draftForm?: { fields: any[]; stepLabels?: string[] } | null;
  /**
   * What this ticket asks at sign-up (T-421): "event" = the event's form
   * (every ticket asks it, tickets added later too), "own" = a form of its
   * own that replaces the event's for this ticket only.
   *
   * Undefined on a ticket from before the event form existed: read it
   * through tierFormMode(), which calls a staged draftForm the ticket's own.
   */
  formMode?: "event" | "own";
  /**
   * A SAVED ticket's form as the server has it (manage only), so its row can
   * say what it asks ("Name, Email, Dietary needs"). draftForm stays the
   * create flow's staged copy.
   */
  savedForm?: { fields: any[]; stepLabels?: string[] } | null;
  /**
   * Draft-mode member (tier) pricing, held locally until the tier exists.
   *
   * Mirrors draftForm exactly. Community-owned per-segment price overrides
   * are keyed server-side by tierId, so a tier being CREATED had no id to
   * attach them to and the Members step showed "Save tier first". The backend
   * now accepts a `memberPricing[]` array inline on the create payload (each
   * override created atomically with the tier), so during create the modal's
   * member-pricing rows are folded into this and shipped with the tier.
   *
   * Only meaningful in draftMode. On a saved tier the overrides live
   * server-side (fetched per tier id) and this stays undefined. Each entry is
   * the exact backend payload object (money in smallest unit).
   */
  draftMemberPricing?: MemberPricingUpsert[] | null;
  /**
   * Where this ticket's member prices come from (T-448): "ITEM" = the event's
   * member prices (set once for the whole event), "OWN" = its own rows above /
   * on the server. Undefined on a ticket that predates the choice; read it
   * through tierMemberPricingSource(), which treats a ticket that already has
   * rows of its own as OWN so nothing it was sold at changes.
   */
  memberPricingSource?: MemberPricingSource;
  /** Non-refunded sales — drives sold display + lock UI. */
  salesCount: number;
  /** 'fixed' = listed price is the price. 'pwyw' = listed price is
   *  ignored at checkout; buyer chooses an amount above pwywMin. */
  priceMode: "fixed" | "pwyw";
  /** Display-unit minimum for pwyw mode. */
  pwywMin: string;
  /** Installment plan enabled iff the three numeric fields are
   *  non-empty valid numbers. Backend enforces three-or-none. */
  installmentEnabled: boolean;
  /** Display-unit total (e.g. "300" = €300 total). */
  installmentTotal: string;
  /** Integer string (e.g. "3" = 3 charges). */
  installmentCount: string;
  /** Integer string (e.g. "1" = monthly). */
  installmentInterval: string;
  expanded: boolean;
  deleted?: boolean;
  /** When this draft was created via "Duplicate", the source's tier
   *  id. The POST body sends it as copyFormFromTierId so the backend
   *  clones the source's registration form onto the new tier in the
   *  same transaction. */
  sourceTierId?: string;
  sourceTierName?: string;
  /** Publish + auto-schedule draft state. publishedAt is the single
   *  source of truth: ISO 8601 string when published, null when draft.
   *  The UI toggle reads `!!publishedAt`; flipping off clears it,
   *  flipping back on stamps `new Date().toISOString()`.
   *  `autoScheduleEnabled` gates the start/end date pickers — the gate
   *  is metadata, not a publish-state determinant.
   *  salesStartAt / salesEndAt: ISO strings or "" when unset. */
  publishedAt: string | null;
  autoScheduleEnabled: boolean;
  salesStartAt: string;
  salesEndAt: string;
  /**
   * Waves: the saved tier this one opens after. It goes on sale once that
   * tier sells out (or its sales window ends), e.g. Early bird -> Final wave.
   * null = no wave rule. Backend: product_tiers.opensAfterTierId.
   */
  opensAfterTierId?: string | null;
  /**
   * Seller VAT (backend docs/features/seller-vat.md). null = no VAT on this
   * ticket. When set, `price` above holds what the host TYPED: the buyer price
   * when vatPriceEntry is INCLUDED, the price before VAT when ADDED. The body
   * builder converts ADDED to the buyer price, which is what the server stores.
   */
  vatCategory?: VatCategory | null;
  vatPriceEntry?: VatPriceEntry;
}

export type VatCategory = "STANDARD" | "INTERMEDIATE" | "REDUCED" | "SUPER_REDUCED" | "EXEMPT";
export type VatPriceEntry = "INCLUDED" | "ADDED";

/** GET /api/communities/:tag/events/:eventId/vat-options */
export interface VatOptions {
  available: boolean;
  reason: string | null;
  reasonText: string | null;
  jurisdiction: { key: string; name: string; label: string } | null;
  options: Array<{ category: VatCategory; rate: number }>;
}

/** Sidecar donation config — saved separately from tiers via PUT
 *  /donations. Mirrors events.donationConfig + products.donationConfig. */
export interface DonationDraft {
  enabled: boolean;
  mode: "fixed" | "pwyw";
  /** Display-unit amounts (e.g. "5", "10", "25" for euros). */
  amounts: string[];
  /** Display-unit floor for pwyw mode. */
  minAmount: string;
  currency: string;
  label: string;
  /** When the event asks: at sign-up, after the event (review screen), or both.
   *  Absent = both (how an event's donations behaved before this choice). */
  moments?: { checkout: boolean; afterEvent: boolean };
}

/** Snapshot of an existing tier captured at load time. Used to decide
 *  whether the host changed something attendees should be notified
 *  about (name or price). New tiers and changes to non-material fields
 *  like description or capacity don't enter this map. */
/** ITEM: the event's member prices. OWN: the ticket's own (T-448). */
export type MemberPricingSource = "ITEM" | "OWN";

export interface OriginalTierSnapshot {
  name: string;
  price: string;
  currency: string;
  /** As loaded, so Save writes the source only when the host changed it. */
  memberPricingSource?: MemberPricingSource;
  vatCategory?: VatCategory | null;
  vatPriceEntry?: VatPriceEntry;
}

export interface SupportedCurrency {
  code: string;
  name: string;
  symbol: string;
  /** Country/region flag emoji shown in the currency dropdown. */
  flag: string;
}

export const SUPPORTED_CURRENCIES: ReadonlyArray<SupportedCurrency> = [
  { code: "EUR", name: "Euro", symbol: "€", flag: "🇪🇺" },
  { code: "USD", name: "US Dollar", symbol: "$", flag: "🇺🇸" },
  { code: "GBP", name: "British Pound", symbol: "£", flag: "🇬🇧" },
  { code: "BRL", name: "Brazilian Real", symbol: "R$", flag: "🇧🇷" },
  { code: "CHF", name: "Swiss Franc", symbol: "CHF", flag: "🇨🇭" },
  { code: "CAD", name: "Canadian Dollar", symbol: "$", flag: "🇨🇦" },
  { code: "AUD", name: "Australian Dollar", symbol: "$", flag: "🇦🇺" },
  { code: "JPY", name: "Japanese Yen", symbol: "¥", flag: "🇯🇵" },
];

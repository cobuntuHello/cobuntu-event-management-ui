/**
 * The event's member prices (T-448): set once "for the whole event" and
 * inherited by every paid ticket, including tickets added later. A ticket can
 * keep its own prices instead (memberPricingSource OWN).
 *
 * Backend contract (docs/features/item-member-pricing.md in the backend repo):
 *   GET/POST/PUT/DELETE /api/communities/:tag/events/:eventId/member-pricing[/:id]
 *     rows { id, segmentId, mode, value, recurringScope, priority }; POST upserts
 *     by segmentId; seller writes answer { sentForReview }.
 *   product_tiers.memberPricingSource: "ITEM" (default) | "OWN".
 *   PUT /api/communities/:tag/tiers/:tierId/member-pricing-source { source }.
 *
 * Pure helpers here (summaries, the window's validation, the write plan) so the
 * rules are testable without rendering anything; the network sits at the
 * bottom. Mirrors product-management-ui's itemMemberPricing.ts so an event and
 * a product say and check the same things.
 */
import type { DraftTier } from "./PriceEditModal/types";
import { applyMemberPrice, percentOffValue, rowIsDirty, type CommunitySegment, type MemberPricingMode, type MemberPricingRow, type MemberPricingUpsert } from "./PriceEditModal/member-pricing";
import { getSymbol, toDisplay, toSmallestUnit, tierMemberPricingSource } from "./PriceEditModal/helpers";
import { getEventT, type NamespacedT } from "../create-wizard/i18n";
import type { MemberPricingSource } from "./PriceEditModal/types";

export type { MemberPricingSource };
export { applyMemberPrice, percentOffValue };
export { tierMemberPricingSource };

export const ITEM_MEMBER_PRICES_NS = "eventsUi.manageUi.itemMemberPrices";
const defaultT = () => getEventT(ITEM_MEMBER_PRICES_NS);

/** One saved (or staged) whole-event row. Money values are in the smallest unit. */
export interface ItemMemberPrice extends MemberPricingUpsert {
  id?: string;
}

/** The fields of a ticket these helpers read. */
export interface PricedTicket {
  name: string;
  price: string;
  currency: string;
  priceMode?: "fixed" | "pwyw";
  memberPricingSource?: MemberPricingSource;
  draftMemberPricing?: MemberPricingUpsert[] | null;
  deleted?: boolean;
}

/**
 * The ticket's price in the smallest unit when it charges a known amount, else
 * null. Pay what you want counts at its suggested price when there is one. A
 * blank price is "still being set", not free, and has no amount yet.
 */
export function tierPriceMinor(t: Pick<DraftTier, "price" | "currency">): number | null {
  const raw = (t.price ?? "").trim();
  if (raw === "") return null;
  const p = parseFloat(raw.replace(",", "."));
  if (!Number.isFinite(p) || p <= 0) return null;
  return toSmallestUnit(p, t.currency || "EUR");
}

/**
 * Whether ANY ticket charges, or might (pay what you want, or a "Paid entry"
 * ticket whose price is still blank). While none does, the "Member prices" row
 * is greyed with "Add a paid ticket first": free tickets never get a member
 * price, so there is nothing for it to change.
 */
export function hasPaidTicket(tiers: PricedTicket[]): boolean {
  return tiers.some((t) => {
    if (t.deleted || !t.name?.trim()) return false;
    if (t.priceMode === "pwyw") return true;
    const raw = (t.price ?? "").trim();
    if (raw === "") return true;
    const p = parseFloat(raw.replace(",", "."));
    return Number.isFinite(p) && p > 0;
  });
}

/** "€40", "€12.50": the whole number when there are no cents, as the boards write prices. */
export function shortMoney(minor: number, currency: string): string {
  const major = toDisplay(minor, currency);
  const text = Number.isInteger(major) ? String(major) : major.toFixed(2);
  return `${getSymbol(currency)}${text}`;
}

function orderBySegments<T extends { segmentId: string }>(rows: T[], segments: Pick<CommunitySegment, "id">[]): T[] {
  const pos = new Map(segments.map((s, i) => [s.id, i]));
  return [...rows].sort((a, b) => (pos.get(a.segmentId) ?? 1e9) - (pos.get(b.segmentId) ?? 1e9));
}

function segmentName(segments: Pick<CommunitySegment, "id" | "name">[], id: string, tx: NamespacedT): string {
  return segments.find((s) => s.id === id)?.name || tx("aTier");
}

/**
 * The "Member prices" row's summary: "Creators membership 20% off · Pathseekers
 * Coach €5 off". Null when nothing is set (the row then says it is off).
 */
export function itemMemberPricingSummary(
  rows: ItemMemberPrice[],
  segments: Pick<CommunitySegment, "id" | "name">[],
  currency: string,
  tx: NamespacedT = defaultT(),
): string | null {
  const live = rows.filter((r) => !!r?.segmentId);
  if (live.length === 0) return null;
  return orderBySegments(live, segments)
    .map((r) => {
      const name = segmentName(segments, r.segmentId, tx);
      const v = Number(r.value ?? 0);
      const what = r.mode === "FREE" || (r.mode === "PERCENT_OFF" && v >= 100)
        ? tx("free")
        : r.mode === "PERCENT_OFF"
          ? tx("summaryPercentOff", { value: v })
          : r.mode === "FLAT_OFF"
            ? tx("summaryAmountOff", { amount: shortMoney(v, currency) })
            : shortMoney(v, currency);
      return `${name} ${what}`;
    })
    .join(" · ");
}

/**
 * What members pay for ONE ticket under the event's prices, for the ticket
 * editor's read-only "Prices" line: "Creators membership €32 · Pathseekers
 * Coach €28". Null when nothing is set or the ticket has no price yet.
 */
export function inheritedPricesLine(
  rows: ItemMemberPrice[],
  segments: Pick<CommunitySegment, "id" | "name">[],
  t: Pick<DraftTier, "price" | "currency">,
  tx: NamespacedT = defaultT(),
): string | null {
  const price = tierPriceMinor(t);
  const live = rows.filter((r) => !!r?.segmentId);
  if (price == null || live.length === 0) return null;
  const currency = t.currency || "EUR";
  return orderBySegments(live, segments)
    .map((r) => {
      const after = applyMemberPrice(price, r);
      return `${segmentName(segments, r.segmentId, tx)} ${after === 0 ? tx("free") : shortMoney(after, currency)}`;
    })
    .join(" · ");
}

/** The event's FLAT_OFF rows this ticket inherits, in the community's order, with its price. */
function inheritedFlatOffs(
  rows: ItemMemberPrice[],
  segments: Pick<CommunitySegment, "id" | "name">[],
  t: Pick<PricedTicket, "price" | "currency" | "memberPricingSource" | "draftMemberPricing">,
): { price: number; rows: ItemMemberPrice[] } | null {
  if (tierMemberPricingSource(t) !== "ITEM") return null;
  const price = tierPriceMinor(t);
  if (price == null) return null;
  return { price, rows: orderBySegments(rows.filter((r) => !!r?.segmentId && r.mode === "FLAT_OFF"), segments) };
}

/**
 * The memberships an inherited amount off makes free on this ticket, in the
 * community's order: a FLAT_OFF row whose amount is EXACTLY the ticket's price.
 * That is allowed (the backend takes it too) but worth a word, since those
 * members then pay nothing. An amount off LARGER than the price is an error
 * instead (flatOffOverPriceError). Empty when the ticket keeps its own prices
 * or has no price yet.
 */
export function flatOffFreeSegmentNames(
  rows: ItemMemberPrice[],
  segments: Pick<CommunitySegment, "id" | "name">[],
  t: Pick<PricedTicket, "price" | "currency" | "memberPricingSource" | "draftMemberPricing">,
  tx: NamespacedT = defaultT(),
): string[] {
  const inh = inheritedFlatOffs(rows, segments, t);
  if (!inh) return [];
  return inh.rows
    .filter((r) => Number(r.value ?? 0) === inh.price)
    .map((r) => segmentName(segments, r.segmentId, tx));
}

/**
 * "Creators membership would get this ticket free. Lower the amount off or give
 * this ticket its own member prices." for the ticket's member section, or null.
 * `short` is the first sentence alone, for the ticket's row. A warning only:
 * nothing is blocked by it.
 */
export function flatOffFreeWarning(
  rows: ItemMemberPrice[],
  segments: Pick<CommunitySegment, "id" | "name">[],
  t: Pick<PricedTicket, "price" | "currency" | "memberPricingSource" | "draftMemberPricing">,
  tx: NamespacedT = defaultT(),
): { full: string; short: string } | null {
  const names = flatOffFreeSegmentNames(rows, segments, t, tx);
  if (names.length === 0) return null;
  const name = names.join(", ");
  return { full: tx("flatOffFree", { name }), short: tx("flatOffFreeShort", { name }) };
}

/**
 * An inherited amount off LARGER than this ticket's price: the backend refuses
 * the event's FLAT_OFF row when it is greater than the cheapest inheriting paid
 * ticket, so the wizard, the ticket editor and the whole-event window refuse it
 * first, in the error colour, naming the ticket: "Creators membership gets €45
 * off, more than Standard costs (€40). Lower the amount off or give this ticket
 * its own member prices." The first such membership in the community's order;
 * null when there is none, when the ticket keeps its own prices or has no price.
 * `short` is the first sentence alone, for the ticket's row.
 */
export function flatOffOverPriceError(
  rows: ItemMemberPrice[],
  segments: Pick<CommunitySegment, "id" | "name">[],
  t: Pick<PricedTicket, "name" | "price" | "currency" | "memberPricingSource" | "draftMemberPricing">,
  tx: NamespacedT = defaultT(),
): { full: string; short: string } | null {
  const inh = inheritedFlatOffs(rows, segments, t);
  if (!inh) return null;
  const over = inh.rows.find((r) => Number(r.value ?? 0) > inh.price);
  if (!over) return null;
  return flatOffOverCopy(segmentName(segments, over.segmentId, tx), Number(over.value ?? 0), t.name?.trim() || tx("aTicket"), inh.price, t.currency || "EUR", tx);
}

function flatOffOverCopy(
  name: string,
  offMinor: number,
  ticket: string,
  priceMinor: number,
  currency: string,
  tx: NamespacedT,
): { full: string; short: string } {
  const values = { name, amount: shortMoney(offMinor, currency), ticket, price: shortMoney(priceMinor, currency) };
  return { full: tx("flatOffOver", values), short: tx("flatOffOverShort", values) };
}

/**
 * The first inherited amount off larger than a live ticket's price, across the
 * tickets in list order (see flatOffOverPriceError), as the full message, or
 * null. What the create wizard's Next / create and the ticket editor's Save
 * refuse on.
 */
export function firstFlatOffOverPriceError(
  rows: ItemMemberPrice[],
  segments: Pick<CommunitySegment, "id" | "name">[],
  tiers: PricedTicket[],
  tx: NamespacedT = defaultT(),
): string | null {
  if (rows.length === 0) return null;
  for (const t of tiers) {
    if (t.deleted || !t.name?.trim()) continue;
    const err = flatOffOverPriceError(rows, segments, t, tx);
    if (err) return err.full;
  }
  return null;
}

// ─── The whole-event window's own state ────────────────────────────────────

/** "% off" or "€ off": the only two kinds the window offers. */
export type ItemDiscountKind = "percent" | "amount";

export interface ItemPriceDraftRow {
  segmentId: string;
  on: boolean;
  kind: ItemDiscountKind;
  /** As typed: a percent, or an amount in display units ("5", "2.50"). */
  value: string;
  /** The saved row's id, when there is one. */
  id?: string;
}

/**
 * One draft row per membership, in the community's order. A saved FREE row
 * reads as 100% off ("Free for members"), the same thing said the window's way.
 * A FIXED_PRICE row (only ever written through the API) shows as the amount off
 * it is on the first inheriting ticket's price, so nothing silently changes
 * until the person edits it; an untouched row is never re-written.
 */
export function draftRowsFromItemPrices(
  segments: Pick<CommunitySegment, "id">[],
  rows: ItemMemberPrice[],
  currency: string,
  refPriceMinor: number | null = null,
): ItemPriceDraftRow[] {
  const bySeg = new Map(rows.map((r) => [r.segmentId, r]));
  return segments.map((s) => {
    const r = bySeg.get(s.id);
    if (!r) return { segmentId: s.id, on: false, kind: "percent", value: "" };
    const v = Number(r.value ?? 0);
    if (r.mode === "FREE") return { segmentId: s.id, on: true, kind: "percent", value: "100", id: r.id };
    if (r.mode === "PERCENT_OFF") return { segmentId: s.id, on: true, kind: "percent", value: String(v), id: r.id };
    const off = r.mode === "FLAT_OFF" ? v : Math.max(0, (refPriceMinor ?? v) - v);
    return { segmentId: s.id, on: true, kind: "amount", value: String(toDisplay(off, currency)), id: r.id };
  });
}

/** The row as the API takes it, or null while it is off or not a number yet. */
export function draftRowToItemPrice(row: ItemPriceDraftRow, currency: string): ItemMemberPrice | null {
  if (!row.on) return null;
  const n = parseFloat(row.value);
  if (!Number.isFinite(n)) return null;
  const mode: MemberPricingMode = row.kind === "percent" ? "PERCENT_OFF" : "FLAT_OFF";
  // A percent is saved as the whole percent the screen shows (percentOffValue).
  const value = row.kind === "percent" ? percentOffValue(n)! : toSmallestUnit(n, currency);
  return { segmentId: row.segmentId, mode, value, ...(row.id ? { id: row.id } : {}) };
}

export function draftRowsToItemPrices(rows: ItemPriceDraftRow[], currency: string): ItemMemberPrice[] {
  return rows.map((r) => draftRowToItemPrice(r, currency)).filter((r): r is ItemMemberPrice => r !== null);
}

/** A paid ticket that takes the event's prices, with its amount. */
export interface InheritingTier {
  name: string;
  priceMinor: number;
}

/**
 * The paid tickets that inherit (source ITEM with a price), in list order.
 * The window shows its result line for the first and caps an amount off at the
 * lowest, so no inheriting ticket can go below zero.
 */
export function inheritingTiers(tiers: PricedTicket[]): InheritingTier[] {
  const out: InheritingTier[] = [];
  for (const t of tiers) {
    if (t.deleted || !t.name?.trim()) continue;
    if (tierMemberPricingSource(t) !== "ITEM") continue;
    const p = tierPriceMinor(t);
    if (p == null) continue;
    out.push({ name: t.name.trim(), priceMinor: p });
  }
  return out;
}

export function lowestInheriting(tiers: InheritingTier[]): InheritingTier | null {
  return tiers.reduce<InheritingTier | null>((lo, t) => (lo == null || t.priceMinor < lo.priceMinor ? t : lo), null);
}

/**
 * The row's error, or null. Over 100% is never a price, and a percent is judged
 * as the whole percent it saves as (0.4 is 0%, so not a discount). An amount
 * off larger than the price it comes off is refused, equal is allowed (members
 * then pay nothing):
 *   - a ticket's own rows (no `membership`): "VIP is €30, so the discount can
 *     go up to €30." about the ticket itself;
 *   - the whole-event window (`membership` = the row's membership name), with
 *     `lowest` the cheapest inheriting ticket: the backend refuses exactly this,
 *     and the message names the ticket and the way out: "Creators membership
 *     gets €45 off, more than Standard costs (€40). Lower the amount off or give
 *     this ticket its own member prices."
 * An empty value is not an error yet (the person has just switched the row on);
 * it only keeps Save off.
 */
export function draftRowError(
  row: ItemPriceDraftRow,
  lowest: InheritingTier | null,
  currency: string,
  tx: NamespacedT = defaultT(),
  membership?: string,
): string | null {
  if (!row.on || row.value.trim() === "") return null;
  const n = parseFloat(row.value);
  if (!Number.isFinite(n) || n <= 0) return tx("errPositive");
  if (row.kind === "percent") {
    const pct = percentOffValue(n)!;
    if (pct <= 0) return tx("errPositive");
    if (pct > 100) return tx("errPercent");
    return null;
  }
  const off = toSmallestUnit(n, currency);
  if (lowest && off > lowest.priceMinor) {
    if (membership !== undefined) {
      return flatOffOverCopy(membership || tx("aTier"), off, lowest.name, lowest.priceMinor, currency, tx).full;
    }
    const price = shortMoney(lowest.priceMinor, currency);
    return tx("errAmount", { name: lowest.name, price });
  }
  return null;
}

/** "Standard €40 → €32", or "Standard €40 → Free for members" at 100% off. */
export function resultLine(
  row: ItemPriceDraftRow,
  first: InheritingTier | null,
  currency: string,
): { before: string; after: number } | null {
  if (!first || !row.on) return null;
  const p = draftRowToItemPrice(row, currency);
  if (!p) return null;
  return { before: `${first.name} ${shortMoney(first.priceMinor, currency)}`, after: applyMemberPrice(first.priceMinor, p) };
}

// ─── A ticket's own prices, in the same flat list ──────────────────────────

/**
 * A ticket's own row (the modal-level MemberPricingRow state) as the flat list
 * shows it: "% off" or "€ off" and one value. A FREE row reads as 100% off. A
 * FIXED_PRICE row (written by the old per-ticket editor or the API) reads as
 * the amount off it is on this ticket's price, so the member pays the same; it
 * is only re-written once the host edits that row.
 */
export function ownRowToDraftRow(
  r: Pick<MemberPricingRow, "segmentId" | "enabled" | "mode" | "value" | "id">,
  priceMinor: number | null,
  currency: string,
): ItemPriceDraftRow {
  const base = { segmentId: r.segmentId, on: r.enabled, ...(r.id ? { id: r.id } : {}) };
  switch (r.mode) {
    case "FREE":
      return { ...base, kind: "percent", value: "100" };
    case "PERCENT_OFF":
      return { ...base, kind: "percent", value: r.value };
    case "FLAT_OFF":
      return { ...base, kind: "amount", value: r.value };
    case "FIXED_PRICE":
    default: {
      const typed = parseFloat(r.value);
      if (priceMinor == null || !Number.isFinite(typed)) return { ...base, kind: "amount", value: r.value };
      const off = Math.max(0, priceMinor - toSmallestUnit(typed, currency));
      return { ...base, kind: "amount", value: String(toDisplay(off, currency)) };
    }
  }
}

/** The flat list's row written back as the ticket's own row: PERCENT_OFF or FLAT_OFF, as typed. */
export function draftRowToOwnRowPatch(row: ItemPriceDraftRow): Pick<MemberPricingRow, "enabled" | "mode" | "value"> {
  return { enabled: row.on, mode: row.kind === "percent" ? "PERCENT_OFF" : "FLAT_OFF", value: row.value };
}

/**
 * The first error on the ticket's own rows the host changed, or null: the same
 * rules as the whole-event window, with the ticket itself as the price an
 * amount off may not pass. Rows left as they were are not judged, so an old
 * row never blocks saving something else.
 */
export function ownRowsFirstError(
  rows: MemberPricingRow[],
  t: { name: string; price: string; currency: string },
  tx: NamespacedT = defaultT(),
): string | null {
  const currency = t.currency || "EUR";
  const priceMinor = tierPriceMinor(t);
  const self = priceMinor == null ? null : { name: t.name.trim(), priceMinor };
  for (const r of rows) {
    if (!r.enabled || !rowIsDirty(r)) continue;
    const draft = ownRowToDraftRow(r, priceMinor, currency);
    const err = draft.value.trim() === "" ? tx("errPositive") : draftRowError(draft, self, currency, tx);
    if (err) return `${r.segmentName}: ${err}`;
  }
  return null;
}

function sameTerms(a: ItemMemberPrice, b: ItemMemberPrice): boolean {
  return a.mode === b.mode && Number(a.value ?? 0) === Number(b.value ?? 0);
}

/**
 * The writes that take `before` to `after`: an upsert (POST, keyed by
 * segmentId) for every new or changed membership and a DELETE for every one
 * switched off. Unchanged rows are not written, so opening the window and
 * pressing Save on a seller's live listing never sends it back for review.
 */
export function planItemPriceWrites(
  before: ItemMemberPrice[],
  after: ItemMemberPrice[],
): { upserts: ItemMemberPrice[]; deletes: string[] } {
  const was = new Map(before.map((r) => [r.segmentId, r]));
  const now = new Map(after.map((r) => [r.segmentId, r]));
  const upserts: ItemMemberPrice[] = [];
  const deletes: string[] = [];
  for (const r of after) {
    const prev = was.get(r.segmentId);
    if (!prev || !sameTerms(prev, r)) upserts.push(r);
  }
  for (const r of before) {
    if (!now.has(r.segmentId) && r.id) deletes.push(r.id);
  }
  return { upserts, deletes };
}

export function itemPricesEqual(a: ItemMemberPrice[], b: ItemMemberPrice[]): boolean {
  const { upserts, deletes } = planItemPriceWrites(a, b);
  return upserts.length === 0 && deletes.length === 0 && a.length === b.length;
}

// ─── Network ──────────────────────────────────────────────────────────────

export interface ItemPricingEndpoint {
  apiBaseUrl: string;
  communityTag: string;
  /** The event's id (not its slug: the item routes resolve ids). */
  eventId: string;
  /** JSON headers (Content-Type + auth). */
  headers: () => Record<string, string>;
  /** Defaults to the global fetch; tests pass their own. */
  fetchImpl?: typeof fetch;
}

function itemBase(e: ItemPricingEndpoint): string {
  return `${e.apiBaseUrl}/api/communities/${encodeURIComponent(e.communityTag)}/events/${encodeURIComponent(e.eventId)}/member-pricing`;
}

/** The event's saved rows, as { id, segmentId, mode, value }. */
export async function loadItemMemberPricing(e: ItemPricingEndpoint): Promise<ItemMemberPrice[]> {
  const f = e.fetchImpl ?? fetch;
  const res = await f(itemBase(e), { headers: e.headers() });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error || `Failed to load member prices (${res.status})`);
  }
  const rows: any[] = await res.json();
  return (Array.isArray(rows) ? rows : []).map((r) => ({
    id: r.id,
    segmentId: r.segmentId,
    mode: r.mode,
    value: r.value ?? 0,
  }));
}

/**
 * Write the difference between `before` and `after` (see planItemPriceWrites).
 *
 * Also what the create wizard calls right after the event exists, with the
 * prices staged on the tickets step (EventFormData.itemMemberPricing, before =
 * []): the create endpoint carries per-ticket prices inline but has no field
 * for the event's own, so they go through the item route once the id exists.
 * For a host's own event that is after its listing request, because the route
 * only lets a seller price an event listed in that community.
 */
export async function saveItemMemberPricing(
  e: ItemPricingEndpoint,
  before: ItemMemberPrice[],
  after: ItemMemberPrice[],
): Promise<{ sentForReview: boolean }> {
  const f = e.fetchImpl ?? fetch;
  const { upserts, deletes } = planItemPriceWrites(before, after);
  let sentForReview = false;
  for (const r of upserts) {
    const res = await f(itemBase(e), {
      method: "POST",
      headers: e.headers(),
      body: JSON.stringify({ segmentId: r.segmentId, mode: r.mode, value: r.value ?? 0 }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error || `Failed to save member prices (${res.status})`);
    if (body?.sentForReview) sentForReview = true;
  }
  for (const id of deletes) {
    const res = await f(`${itemBase(e)}/${encodeURIComponent(id)}`, { method: "DELETE", headers: e.headers() });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error || `Failed to remove a member price (${res.status})`);
    if (body?.sentForReview) sentForReview = true;
  }
  return { sentForReview };
}

/** PUT /tiers/:tierId/member-pricing-source. */
export async function saveTierMemberPricingSource(
  e: Omit<ItemPricingEndpoint, "eventId">,
  tierId: string,
  source: MemberPricingSource,
): Promise<{ sentForReview: boolean }> {
  const f = e.fetchImpl ?? fetch;
  const res = await f(
    `${e.apiBaseUrl}/api/communities/${encodeURIComponent(e.communityTag)}/tiers/${encodeURIComponent(tierId)}/member-pricing-source`,
    { method: "PUT", headers: e.headers(), body: JSON.stringify({ source }) },
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error || `Failed to save where member prices come from (${res.status})`);
  return { sentForReview: !!body?.sentForReview };
}

/**
 * Member-pricing data layer for the PriceEditModal redesign.
 *
 * Lifts the row state + API integration out of MemberPricingSection
 * (which used to own them via useState + useImperativeHandle) up to
 * PriceEditModal. The section becomes presentational; this module is
 * the controller.
 *
 * Why: the section's lifetime tracked the tier card's expand/collapse
 * state (it was rendered inside <Collapse>), so collapsing a tier
 * unmounted the section and dropped any dirty rows. The user thought
 * they had saved; nothing did. Lifting the state up means the rows
 * survive collapse/expand cycles and across hub↔step transitions —
 * tied to the modal's lifetime instead.
 */

import { fromSmallestUnit, toSmallestUnit } from "./helpers";
import type { DraftTier } from "./types";
import { vatOnNetMinor } from "./vat";

export type MemberPricingMode = "FREE" | "PERCENT_OFF" | "FLAT_OFF" | "FIXED_PRICE";

/**
 * The backend member-pricing payload object — one per (tier, segment)
 * override. This is exactly what buildUpsertBody emits and what the
 * create-event endpoint now accepts inline on a tier's `memberPricing[]`
 * array (created atomically with the tier). Money (FLAT_OFF / FIXED_PRICE
 * `value`) is in the currency's smallest unit; PERCENT_OFF `value` is
 * 1-100; FREE ignores `value`. Events are not recurring, so there is no
 * recurringScope here (mirrors buildUpsertBody / the manage path).
 */
export interface MemberPricingUpsert {
  segmentId: string;
  mode: MemberPricingMode;
  value?: number;
  priority?: number;
}

export interface CommunitySegment {
  id: string;
  name: string;
  color?: string | null;
  /**
   * GET /member-pricing/segments answers whether the membership is free (no
   * paid plan) beside its name; the member-price lists show it as the muted
   * "Free membership" / "Paid membership" line. Absent from an older core, and
   * the line is then left out rather than guessed.
   */
  isFree?: boolean | null;
}

export interface MemberPricingRow {
  /** Override row id, present only once the buyer has saved at least
   *  one override for this (tier, segment). */
  id?: string;
  segmentId: string;
  segmentName: string;
  enabled: boolean;
  mode: MemberPricingMode;
  /** Display string. Mode-dependent: FREE ignores it, PERCENT_OFF is
   *  1–100, FLAT_OFF / FIXED_PRICE are display-unit (e.g. "10" = €10). */
  value: string;
  priority: string;
  /** Snapshot of the row's persisted shape so isDirty can tell whether
   *  the user changed something since the last successful commit. */
  initial?: {
    enabled: boolean;
    mode: MemberPricingMode;
    value: string;
    priority: string;
    id?: string;
  };
}

/** Per-tier slot in the modal-level state map. */
export type MemberPricingTierState =
  | { loading: true; error: null; rows: never[] }
  | { loading: false; error: string; rows: never[] }
  | { loading: false; error: null; rows: MemberPricingRow[] };

/**
 * What a member pays on `priceMinor` under one row: exactly what checkout
 * charges. Mirrors the backend's applyOverrideToPrice (finances
 * MemberPricingResolver.ts, core memberPriceForPublicApi.ts and the
 * member-pricing routes' applyOverride), rounding included: a percent off is
 * FLOORED to the smallest unit (the seller eats the sub-cent, never the buyer),
 * so 1255 cents at 30% off is 878, not the 879 Math.round would show. Keep
 * the four cases in step with the backend; every member price this package
 * shows goes through here.
 */
export function applyMemberPrice(priceMinor: number, row: Pick<MemberPricingUpsert, "mode" | "value">): number {
  const v = Number(row.value ?? 0);
  switch (row.mode) {
    case "FREE":
      return 0;
    case "PERCENT_OFF":
      // Never below 0: a value over 100 is refused before it gets here.
      return Math.max(0, Math.floor((priceMinor * (100 - v)) / 100));
    case "FLAT_OFF":
      return Math.max(0, priceMinor - v);
    case "FIXED_PRICE":
    default:
      return v;
  }
}

/**
 * The whole percent a typed "% off" stands for, or null while it is not a
 * number. The backend stores a whole percent, so 12.5 is 13% off and 99.6 is
 * 100% (Free). Every place that shows a percent off (the result line, the
 * preview, the summaries) and every place that saves one goes through here, so
 * the screen and the saved row never disagree: parseInt used to save 12.5 as
 * 12 while the result line showed 13.
 */
export function percentOffValue(typed: string | number | null | undefined): number | null {
  const n = typeof typed === "number" ? typed : parseFloat(String(typed ?? "").trim().replace(",", "."));
  return Number.isFinite(n) ? Math.round(n) : null;
}

/** Builds the initial row set from the segments list + any existing
 *  overrides fetched from the backend. Mirrors what MemberPricingSection
 *  used to do on its own useEffect. Amounts are before VAT, like every price,
 *  so they are shown back exactly as stored. */
export function buildRowsFromOverrides(
  segments: CommunitySegment[],
  overrides: Array<Record<string, any>>,
  currencyCode: string,
): MemberPricingRow[] {
  const byId = new Map<string, any>(overrides.map((o) => [o.segmentId, o]));
  return segments.map((s) => {
    const o = byId.get(s.id);
    const valueRaw: string = o
      ? o.mode === "FLAT_OFF" || o.mode === "FIXED_PRICE"
        ? fromSmallestUnit(o.value, currencyCode)
        : String(o.value ?? "")
      : "";
    const initial = {
      enabled: !!o,
      mode: (o?.mode as MemberPricingMode) ?? "PERCENT_OFF",
      value: valueRaw,
      priority: String(o?.priority ?? "0"),
      id: o?.id,
    };
    return {
      id: o?.id,
      segmentId: s.id,
      segmentName: s.name,
      enabled: initial.enabled,
      mode: initial.mode,
      value: initial.value,
      priority: initial.priority,
      initial,
    };
  });
}

export function rowIsDirty(r: MemberPricingRow): boolean {
  if (!r.initial) return r.enabled;
  return (
    r.enabled !== r.initial.enabled ||
    r.mode !== r.initial.mode ||
    r.value.trim() !== r.initial.value.trim() ||
    r.priority.trim() !== r.initial.priority.trim()
  );
}

/** Returns the first validation error encountered across the rows, or
 *  null when everything is valid. Stops the save loop early on failure. */
export function findFirstValidationError(rows: MemberPricingRow[]): string | null {
  for (const r of rows) {
    if (!r.enabled) continue;
    if (r.mode === "FREE") continue;
    const v = parseFloat(r.value);
    if (isNaN(v) || v < 0) {
      return `${r.segmentName}: value must be a non-negative number.`;
    }
    // Judged as saved: the whole percent percentOffValue keeps.
    const pct = r.mode === "PERCENT_OFF" ? percentOffValue(r.value) : null;
    if (r.mode === "PERCENT_OFF" && (pct == null || pct < 1 || pct > 100)) {
      return `${r.segmentName}: percent off must be between 1 and 100.`;
    }
  }
  return null;
}

/** Resets the local `initial` baseline after a successful commit so
 *  isDirty starts returning false again. Called by the modal's save
 *  loop once the network round-trips succeed. */
export function resetRowsBaseline(rows: MemberPricingRow[]): MemberPricingRow[] {
  return rows.map((r) => ({
    ...r,
    initial: {
      enabled: r.enabled,
      mode: r.mode,
      value: r.value,
      priority: r.priority,
      id: r.id ?? r.initial?.id,
    },
  }));
}

/**
 * What a member pays at checkout for this row, or null when there is nothing
 * certain to show: no VAT on the ticket, a buyer-chosen price, or an amount not
 * typed yet. The discount is taken off the price before VAT, as the backend's
 * applyOverrideToPrice does, and checkout then adds the VAT.
 */
export function memberPricePreview(
  r: MemberPricingRow,
  t: DraftTier,
  rate: number | null,
): { gross: number; net: number; vat: number } | null {
  if (!r.enabled || rate == null || !(rate > 0) || t.priceMode === "pwyw") return null;
  const typedList = parseFloat(t.price);
  if (!Number.isFinite(typedList)) return null;
  const list = toSmallestUnit(typedList, t.currency);

  let value = 0;
  if (r.mode === "PERCENT_OFF") {
    const pct = percentOffValue(r.value);
    if (pct == null) return null;
    value = pct;
  } else if (r.mode !== "FREE") {
    const typed = parseFloat(r.value);
    if (!Number.isFinite(typed)) return null;
    value = toSmallestUnit(typed, t.currency);
  }
  const net = applyMemberPrice(list, { mode: r.mode, value });
  const vat = vatOnNetMinor(net, rate);
  return { gross: net + vat, net, vat };
}

/** Builds the upsert body the backend expects. Per-mode value
 *  conversion: FLAT_OFF / FIXED_PRICE expect smallest unit,
 *  PERCENT_OFF expects 1-100 (no conversion). Amounts are before VAT. */
export function buildUpsertBody(
  r: MemberPricingRow,
  currencyCode: string,
): MemberPricingUpsert {
  let backendValue = 0;
  if (r.mode === "PERCENT_OFF") {
    // The whole percent the screen shows (see percentOffValue).
    backendValue = percentOffValue(r.value) ?? 0;
  } else if (r.mode === "FLAT_OFF" || r.mode === "FIXED_PRICE") {
    backendValue = toSmallestUnit(parseFloat(r.value), currencyCode);
  }
  return {
    segmentId: r.segmentId,
    mode: r.mode,
    value: backendValue,
    priority: parseInt(r.priority || "0", 10) || 0,
  };
}

"use client";

import * as React from "react";
import { CircleAlert } from "lucide-react";
import { useEventT } from "../create-wizard/i18n";
import { getSymbol } from "./PriceEditModal/helpers";
import { shortMoney, ITEM_MEMBER_PRICES_NS, type ItemPriceDraftRow } from "./itemMemberPricing";

const BORDER = "color-mix(in srgb,var(--mg-ink,#151515) 12%,transparent)";
const ACCENT = "#cc8450";
const ERROR = "#b42318";
/** The boards' amber (their "keeps its own member prices" icon). */
export const WARNING = "#b45309";

/** One membership in the list, with what the host typed and what it comes to. */
export interface MemberPriceFlatListItem {
  row: ItemPriceDraftRow;
  name: string;
  /** Adds the muted "Free membership" / "Paid membership" line when known. */
  isFree?: boolean | null;
  /** Shown in place of the result line, in the error colour. */
  error: string | null;
  /** "Standard €40" and what a member pays on it, or null when there is nothing to show yet. */
  result: { before: string; after: number } | null;
}

export interface MemberPriceFlatListProps {
  items: MemberPriceFlatListItem[];
  currency: string;
  onPatch: (segmentId: string, patch: Partial<ItemPriceDraftRow>) => void;
  /**
   * "for": the ticket's own prices (board T448-EditTicketOwn) end the result
   * line with the membership, "VIP €80 → €60 for Creators membership". The
   * whole-event window (T448-WholeModal) leaves it off: "Standard €40 → €32".
   */
  resultSuffix?: "for";
  testId?: string;
}

/**
 * The flat list of the community's memberships both member-price editors use
 * (T-448): the whole-event window and a ticket's own prices. A membership that
 * is off is one line with its switch; one that is on shows "% off | € off",
 * one value with its unit, and what a member then pays, or the row's error.
 * One component so the two places cannot drift apart.
 */
export function MemberPriceFlatList({ items, currency, onPatch, resultSuffix, testId }: MemberPriceFlatListProps) {
  const tx = useEventT(ITEM_MEMBER_PRICES_NS);
  const sym = getSymbol(currency);
  return (
    <div data-testid={testId} style={{ background: "var(--mg-paper,#fff)", border: "1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent)", borderRadius: 14 }}>
      {items.map(({ row: r, name, isFree, error: err, result: res }, i) => (
        <div
          key={r.segmentId}
          data-testid={`item-price-row-${r.segmentId}`}
          style={{ padding: "8px 12px 8px 16px", borderTop: i > 0 ? "1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent)" : undefined }}
        >
          <div className="flex items-center gap-3.5" style={{ minHeight: 44 }}>
            <span className="flex-1 min-w-0 flex flex-col gap-px">
              <b className="text-[15px] font-semibold text-zinc-900">{name}</b>
              {isFree != null && (
                <span className="text-[12.5px] text-zinc-500" data-testid="item-price-membership-kind">
                  {isFree ? tx("freeMembership") : tx("paidMembership")}
                </span>
              )}
            </span>
            <Toggle on={r.on} label={tx("toggleLabel", { name })} onChange={(on) => onPatch(r.segmentId, { on })} />
          </div>
          {r.on && (
            <>
              <div className="flex items-center gap-2.5 flex-wrap" style={{ margin: "4px 0 6px" }}>
                <span role="group" aria-label={tx("kindLabel")} className="inline-flex gap-0.5 p-[3px] rounded-xl bg-[color:var(--mg-well-flat,#f4f4f5)]">
                  {(["percent", "amount"] as const).map((k) => {
                    const pressed = r.kind === k;
                    return (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={pressed}
                        // Switching kind clears the value: 20 means something else as € than as %.
                        onClick={() => pressed || onPatch(r.segmentId, { kind: k, value: "" })}
                        className="flex items-center h-11 px-3.5 rounded-[9px] text-[14px] cursor-pointer"
                        style={pressed
                          ? { background: "var(--mg-paper,#fff)", color: "var(--mg-ink,#18181b)", fontWeight: 600, boxShadow: "0 1px 2px rgba(0,0,0,.08)" }
                          : { color: "var(--mg-ink2,#52525b)", fontWeight: 500 }}
                      >
                        {k === "percent" ? tx("percentOff") : tx("amountOff", { symbol: sym })}
                      </button>
                    );
                  })}
                </span>
                <label
                  className="inline-flex items-center gap-1.5 h-11 w-[112px] rounded-xl bg-white px-3 text-[15px] font-semibold focus-within:border-[#cc8450]"
                  style={{ border: `1px solid ${err ? "#e5a3a3" : BORDER}` }}
                >
                  {r.kind === "amount" && <span className="text-zinc-400 font-medium">{sym}</span>}
                  <input
                    type="text"
                    inputMode="decimal"
                    value={r.value}
                    aria-label={tx("valueLabel", { name })}
                    aria-invalid={err ? true : undefined}
                    onChange={(e) => onPatch(r.segmentId, { value: e.target.value.replace(",", ".").replace(/[^0-9.]/g, "") })}
                    className="w-full min-w-0 bg-transparent outline-none border-0 p-0 text-[15px] font-semibold text-zinc-900"
                  />
                  {r.kind === "percent" && <span className="ml-auto text-zinc-400 font-medium">%</span>}
                </label>
              </div>
              {err ? (
                <MemberPriceError>{err}</MemberPriceError>
              ) : res ? (
                <p className="text-[13.5px] text-zinc-600 m-0 mb-1.5" data-testid="item-price-result">
                  {res.before} {"→"}{" "}
                  <b className="text-zinc-900 font-semibold">
                    {shortMoney(res.after, currency)}
                  </b>
                  {resultSuffix === "for" && <> {tx("forMembership", { name })}</>}
                </p>
              ) : null}
            </>
          )}
        </div>
      ))}
    </div>
  );
}

/** The boards' inline error: red text with the alert icon. */
export function MemberPriceError({ children, testId }: { children: React.ReactNode; testId?: string }) {
  return (
    <p role="alert" data-testid={testId} className="flex items-start gap-1.5 text-[13px] m-0 mb-1.5" style={{ color: ERROR }}>
      <CircleAlert size={15} aria-hidden className="shrink-0 mt-[2px]" />
      <span>{children}</span>
    </p>
  );
}

/**
 * A note that blocks nothing (an amount off that makes a ticket exactly free):
 * the boards' amber, the colour of their "keeps its own member prices" line, so
 * it never reads as the red error that does block.
 */
export function MemberPriceWarning({ children, testId }: { children: React.ReactNode; testId?: string }) {
  return (
    <p data-testid={testId} className="flex items-start gap-1.5 text-[13px] m-0 mb-1.5" style={{ color: WARNING }}>
      <CircleAlert size={15} aria-hidden className="shrink-0 mt-[2px]" />
      <span>{children}</span>
    </p>
  );
}

/** The board's 40x24 switch, inside a 44px tap target. */
function Toggle({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className="shrink-0 flex items-center justify-center w-11 h-11 -mr-1 cursor-pointer"
    >
      <span
        aria-hidden
        className="relative block w-10 h-6 rounded-full transition-colors"
        style={{ background: on ? ACCENT : "var(--mg-track,#d4d4d8)" }}
      >
        <span
          className="absolute top-[3px] w-[18px] h-[18px] rounded-full bg-white transition-[left]"
          style={{ left: on ? 19 : 3 }}
        />
      </span>
    </button>
  );
}

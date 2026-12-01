"use client";

import * as React from "react";
import { BadgePercent, ChevronRight, CircleAlert, Ticket } from "lucide-react";
import { ModalShell as SharedModalShell } from "@cobuntu/management-ui-shared";
import { useEventT } from "../create-wizard/i18n";
import { getSymbol } from "./PriceEditModal/helpers";
import type { CommunitySegment } from "./PriceEditModal/member-pricing";
import type { MemberPricingScope } from "./MemberPricingSection";
import {
  draftRowError,
  draftRowsFromItemPrices,
  draftRowsToItemPrices,
  inheritingTiers,
  itemPricesEqual,
  lowestInheriting,
  resultLine,
  shortMoney,
  tierMemberPricingSource,
  tierPriceMinor,
  ITEM_MEMBER_PRICES_NS,
  type ItemMemberPrice,
  type ItemPriceDraftRow,
  type PricedTicket,
} from "./itemMemberPricing";

/** A ticket as the window needs it: enough to tell inheriting from own. */
export type ItemPricesTier = PricedTicket & {
  /** What onEditTier hands back (a localId in the wizard, a tier id on manage). */
  key: string;
};

/**
 * A membership as the window lists it. `isFree` (when the host knows it) adds
 * the muted "Free membership" / "Paid membership" line under the name; the
 * segments routes answer only id, name and colour today, so without it the
 * line is left out rather than guessed.
 */
export type ItemPricesSegment = CommunitySegment & { isFree?: boolean | null };

export interface ItemMemberPricesModalProps {
  /** The community's memberships, free and paid alike (a free one can get a member price too). */
  segments: ItemPricesSegment[];
  /** The saved (or staged) whole-event rows. */
  value: ItemMemberPrice[];
  currency: string;
  tiers: ItemPricesTier[];
  scope: MemberPricingScope;
  /** Rows still loading (manage page). */
  loading?: boolean;
  loadError?: string | null;
  /**
   * Persist `next`. Resolve to close; throw to keep the window open with the
   * message. "Turn off" calls this with [].
   */
  onSave: (next: ItemMemberPrice[]) => Promise<void> | void;
  onClose: () => void;
  /** "Edit" on a ticket that keeps its own member prices. */
  onEditTier?: (key: string) => void;
}

const BORDER = "#efe6dd";
const ACCENT = "#cc8450";

/**
 * "Member prices" for the whole event (T-448, boards T448-WholeModal /
 * T448-WholeModalPersonal): one flat list of the community's memberships; a
 * membership that is off is one line, one that is on shows "% off | € off",
 * one value with its unit, and what the first inheriting paid ticket then
 * costs. Save stays off until something changed and while any row shows an
 * error; "Turn off" clears every membership.
 */
export function ItemMemberPricesModal({
  segments, value, currency, tiers, scope, loading, loadError, onSave, onClose, onEditTier,
}: ItemMemberPricesModalProps) {
  const tx = useEventT(ITEM_MEMBER_PRICES_NS);
  const inheriting = React.useMemo(() => inheritingTiers(tiers), [tiers]);
  const first = inheriting[0] ?? null;
  const lowest = lowestInheriting(inheriting);
  // A saved FIXED_PRICE row reads as the amount off on the first inheriting price.
  const seed = React.useCallback(
    () => draftRowsFromItemPrices(segments, value, currency, first?.priceMinor ?? null),
    [segments, value, currency, first?.priceMinor],
  );
  const [rows, setRows] = React.useState<ItemPriceDraftRow[]>(seed);
  // Segments or saved rows arriving after open (manage page) re-seed an untouched window.
  const touched = React.useRef(false);
  React.useEffect(() => {
    if (!touched.current) setRows(seed());
  }, [seed]);
  const [saving, setSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);

  const patch = (segmentId: string, p: Partial<ItemPriceDraftRow>) => {
    touched.current = true;
    setSaveError(null);
    setRows((rs) => rs.map((r) => (r.segmentId === segmentId ? { ...r, ...p } : r)));
  };

  const errors = rows.map((r) => draftRowError(r, lowest, currency, tx));
  const hasError = errors.some(Boolean);
  // A row switched on with nothing typed is not an error, but it is not a price either.
  const incomplete = rows.some((r) => r.on && r.value.trim() === "");
  const next = draftRowsToItemPrices(rows, currency);
  const changed = !itemPricesEqual(value, next);
  const canSave = changed && !hasError && !incomplete && !saving && !loading;

  const run = async (out: ItemMemberPrice[]) => {
    setSaving(true);
    setSaveError(null);
    try {
      await onSave(out);
    } catch (e: any) {
      setSaveError(e?.message || tx("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const own = tiers.filter((t) => !t.deleted && t.name?.trim() && tierPriceMinor(t) != null && tierMemberPricingSource(t) === "OWN");
  const sym = getSymbol(currency);

  return (
    <SharedModalShell
      onClose={onClose}
      width="w-full sm:w-[600px]"
      maxHeight="90vh"
      icon={<BadgePercent />}
      title={tx("title")}
      subtitle={tx("subtitle")}
      footer={
        <div className="flex items-center gap-2" data-testid="item-member-prices-footer">
          {value.length > 0 && (
            <button
              type="button"
              onClick={() => void run([])}
              disabled={saving}
              data-testid="item-member-prices-turn-off"
              className="h-11 px-3.5 -ml-3.5 rounded-[10px] text-[14px] font-medium text-zinc-700 cursor-pointer disabled:opacity-50"
            >
              {tx("turnOff")}
            </button>
          )}
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => void run(next)}
            disabled={!canSave}
            data-testid="item-member-prices-save"
            className="h-11 px-7 rounded-[10px] text-[15px] font-semibold cursor-pointer disabled:cursor-default"
            style={canSave ? { background: ACCENT, color: "#fff" } : { background: "#e4e4e7", color: "#a1a1aa" }}
          >
            {saving ? tx("saving") : tx("save")}
          </button>
        </div>
      }
    >
      <div data-testid="item-member-prices">
        {scope === "seller" && (
          <p className="m-0 mb-3.5 text-[14px] leading-normal text-zinc-600">{tx("sellerNote")}</p>
        )}
        {loading ? (
          <p className="text-[14px] text-zinc-500">{tx("loading")}</p>
        ) : loadError ? (
          <p className="text-[14px] text-[#b42318]">{loadError}</p>
        ) : segments.length === 0 ? (
          <p className="text-[14px] text-zinc-500">
            {scope === "seller" ? tx("noPublicMemberships") : tx("noMemberships")}
          </p>
        ) : (
          <div style={{ background: "#fff", border: `2px solid ${BORDER}`, borderBottomWidth: 4, borderRadius: 16 }}>
            {rows.map((r, i) => {
              const seg = segments.find((s) => s.id === r.segmentId);
              const name = seg?.name ?? "";
              const err = errors[i];
              const res = err ? null : resultLine(r, first, currency);
              return (
                <div
                  key={r.segmentId}
                  data-testid={`item-price-row-${r.segmentId}`}
                  style={{ padding: "8px 12px 8px 16px", borderTop: i > 0 ? "1px solid #f1ebe5" : undefined }}
                >
                  <div className="flex items-center gap-3.5" style={{ minHeight: 44 }}>
                    <span className="flex-1 min-w-0 flex flex-col gap-px">
                      <b className="text-[15px] font-semibold text-zinc-900">{name}</b>
                      {seg?.isFree != null && (
                        <span className="text-[12.5px] text-zinc-500">
                          {seg.isFree ? tx("freeMembership") : tx("paidMembership")}
                        </span>
                      )}
                    </span>
                    <Toggle
                      on={r.on}
                      label={tx("toggleLabel", { name })}
                      onChange={(on) => patch(r.segmentId, { on })}
                    />
                  </div>
                  {r.on && (
                    <>
                      <div className="flex items-center gap-2.5 flex-wrap" style={{ margin: "4px 0 6px" }}>
                        <span role="group" aria-label={tx("kindLabel")} className="inline-flex gap-0.5 p-[3px] rounded-xl bg-[#f4f4f5]">
                          {(["percent", "amount"] as const).map((k) => {
                            const pressed = r.kind === k;
                            return (
                              <button
                                key={k}
                                type="button"
                                aria-pressed={pressed}
                                // Switching kind clears the value: 20 means something else as € than as %.
                                onClick={() => pressed || patch(r.segmentId, { kind: k, value: "" })}
                                className="flex items-center h-[38px] px-3.5 rounded-[9px] text-[14px] cursor-pointer"
                                style={pressed
                                  ? { background: "#fff", color: "#18181b", fontWeight: 600, boxShadow: `0 1px 2px rgba(0,0,0,.08),0 0 0 2px ${BORDER}` }
                                  : { color: "#52525b", fontWeight: 500 }}
                              >
                                {k === "percent" ? tx("percentOff") : tx("amountOff", { symbol: sym })}
                              </button>
                            );
                          })}
                        </span>
                        <label
                          className="inline-flex items-center gap-1.5 h-11 w-[112px] rounded-xl bg-white px-3 text-[15px] font-semibold focus-within:border-[#cc8450]"
                          style={{ border: `2px solid ${err ? "#e5a3a3" : BORDER}` }}
                        >
                          {r.kind === "amount" && <span className="text-zinc-400 font-medium">{sym}</span>}
                          <input
                            type="text"
                            inputMode="decimal"
                            value={r.value}
                            aria-label={tx("valueLabel", { name })}
                            aria-invalid={err ? true : undefined}
                            onChange={(e) => patch(r.segmentId, { value: e.target.value.replace(",", ".").replace(/[^0-9.]/g, "") })}
                            className="w-full min-w-0 bg-transparent outline-none border-0 p-0 text-[15px] font-semibold text-zinc-900"
                          />
                          {r.kind === "percent" && <span className="ml-auto text-zinc-400 font-medium">%</span>}
                        </label>
                      </div>
                      {err ? (
                        <p role="alert" className="flex items-center gap-1.5 text-[13px] m-0 mb-1.5" style={{ color: "#b42318" }}>
                          <CircleAlert size={15} aria-hidden />
                          {err}
                        </p>
                      ) : res ? (
                        <p className="text-[13.5px] text-zinc-600 m-0 mb-1.5" data-testid="item-price-result">
                          {res.before} {"→"}{" "}
                          <b className="text-zinc-900 font-semibold">
                            {res.after === 0 ? tx("freeForMembers") : shortMoney(res.after, currency)}
                          </b>
                        </p>
                      ) : null}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Tickets that keep their own member prices are not touched by this window; say so, with a way there. */}
        {own.map((t) => (
          <div key={t.key} className="flex items-center gap-2.5 mt-3 px-1 text-[13.5px] text-zinc-600" data-testid="item-prices-own-line">
            <Ticket size={16} color="#b45309" aria-hidden className="shrink-0" />
            <span className="flex-1 min-w-0">{tx("keepsOwn", { name: t.name.trim() })}</span>
            {onEditTier && (
              <button
                type="button"
                onClick={() => onEditTier(t.key)}
                className="inline-flex items-center h-11 font-semibold cursor-pointer"
                style={{ color: "#8f5c38" }}
              >
                {tx("edit")}
                <ChevronRight size={15} aria-hidden />
              </button>
            )}
          </div>
        ))}

        {saveError && (
          <p role="alert" className="mt-3 text-[13px]" style={{ color: "#b42318" }}>{saveError}</p>
        )}
      </div>
    </SharedModalShell>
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
        style={{ background: on ? ACCENT : "#d4d4d8" }}
      >
        <span
          className="absolute top-[3px] w-[18px] h-[18px] rounded-full bg-white transition-[left]"
          style={{ left: on ? 19 : 3 }}
        />
      </span>
    </button>
  );
}

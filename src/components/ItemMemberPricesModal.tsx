"use client";

import * as React from "react";
import { BadgePercent, ChevronRight, Ticket } from "lucide-react";
import { ModalShell as SharedModalShell } from "@cobuntu/management-ui-shared";
import { useEventT } from "../create-wizard/i18n";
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
  tierMemberPricingSource,
  tierPriceMinor,
  ITEM_MEMBER_PRICES_NS,
  type ItemMemberPrice,
  type ItemPriceDraftRow,
  type PricedTicket,
} from "./itemMemberPricing";
import { MemberPriceFlatList } from "./MemberPriceFlatList";
import { MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";

/** A ticket as the window needs it: enough to tell inheriting from own. */
export type ItemPricesTier = PricedTicket & {
  /** What onEditTier hands back (a localId in the wizard, a tier id on manage). */
  key: string;
};

/**
 * A membership as the window lists it: GET .../member-pricing/segments answers
 * `isFree` beside the name, which adds the muted "Free membership" / "Paid
 * membership" line (see CommunitySegment.isFree).
 */
export type ItemPricesSegment = CommunitySegment;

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

  // An amount off larger than the cheapest inheriting ticket is refused by the
  // backend; the row says so naming its membership and that ticket.
  const errors = rows.map((r) => draftRowError(r, lowest, currency, tx, segments.find((s) => s.id === r.segmentId)?.name ?? ""));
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

  return (
    <SharedModalShell
      onClose={onClose}
      width="w-full sm:w-[600px]"
      maxHeight="90vh"
      icon={<BadgePercent />}
      title={tx("title")}
      subtitle={tx("subtitle")}
      footer={
        <div className="flex items-center justify-end gap-2" data-testid="item-member-prices-footer">
          {/* Both buttons on the right: Turn off is a muted secondary, Save
              the brand primary, like every other window's footer. */}
          {value.length > 0 && (
            <button
              type="button"
              onClick={() => void run([])}
              disabled={saving}
              data-testid="item-member-prices-turn-off"
              className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}
            >
              {tx("turnOff")}
            </button>
          )}
          <button
            type="button"
            onClick={() => void run(next)}
            disabled={!canSave}
            data-testid="item-member-prices-save"
            className={MODAL_BUTTON_PRIMARY} style={MODAL_BUTTON_PRIMARY_STYLE}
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
          <p className="text-[14px] text-[color:var(--mg-danger,#b42318)]">{loadError}</p>
        ) : segments.length === 0 ? (
          <p className="text-[14px] text-zinc-500">
            {scope === "seller" ? tx("noPublicMemberships") : tx("noMemberships")}
          </p>
        ) : (
          <MemberPriceFlatList
            currency={currency}
            onPatch={patch}
            items={rows.map((r, i) => {
              const seg = segments.find((s) => s.id === r.segmentId);
              const err = errors[i];
              return {
                row: r,
                name: seg?.name ?? "",
                isFree: seg?.isFree,
                error: err,
                result: err ? null : resultLine(r, first, currency),
              };
            })}
          />
        )}

        {/* Tickets that keep their own member prices are not touched by this window; say so, with a way there. */}
        {own.map((t) => (
          <div key={t.key} className="flex items-center gap-2.5 mt-3 px-1 text-[13.5px] text-zinc-600" data-testid="item-prices-own-line">
            <Ticket size={16} aria-hidden className="shrink-0" style={{ color: "var(--mg-tile-ink,#b45309)" }} />
            <span className="flex-1 min-w-0">{tx("keepsOwn", { name: t.name.trim() })}</span>
            {onEditTier && (
              <button
                type="button"
                onClick={() => onEditTier(t.key)}
                className="inline-flex items-center h-11 font-semibold cursor-pointer"
                style={{ color: "var(--mg-tile-ink,#8f5c38)" }}
              >
                {tx("edit")}
                <ChevronRight size={15} aria-hidden />
              </button>
            )}
          </div>
        ))}

        {saveError && (
          <p role="alert" className="mt-3 text-[13px]" style={{ color: "var(--mg-danger,#b42318)" }}>{saveError}</p>
        )}
      </div>
    </SharedModalShell>
  );
}

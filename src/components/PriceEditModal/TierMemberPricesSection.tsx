"use client";

import * as React from "react";
import { BadgePercent, ChevronRight, Ticket } from "lucide-react";
import { Select } from "@cobuntu/management-ui-shared";
import { useEventT } from "../../create-wizard/i18n";
import { MembersStep } from "./steps/MembersStep";
import { tierMemberPricingSource } from "./helpers";
import { ticketTakesMemberPricing } from "../memberPricesRow";
import {
  draftRowError,
  draftRowToOwnRowPatch,
  flatOffFreeWarning,
  flatOffOverPriceError,
  inheritedPricesLine,
  ownRowToDraftRow,
  resultLine,
  tierPriceMinor,
  ITEM_MEMBER_PRICES_NS,
  type ItemMemberPrice,
  type ItemPriceDraftRow,
} from "../itemMemberPricing";
import { MemberPriceError, MemberPriceFlatList, MemberPriceWarning } from "../MemberPriceFlatList";
import { MemberPricingScopeContext } from "../MemberPricingSection";
import type { CommunitySegment, MemberPricingRow, MemberPricingTierState } from "./member-pricing";
import type { DraftTier, MemberPricingSource, VatOptions } from "./types";

/**
 * The event's member prices, as the ticket editor needs them (T-448): the
 * saved or staged rows, the community's memberships to name them, and a way to
 * open the whole-event window. Provided by PriceEditModal from its host (the
 * create wizard's form, or the manage page); null where the host has none, and
 * the editor then offers only the ticket's own prices, as before.
 */
export interface ItemMemberPricingForTiers {
  rows: ItemMemberPrice[];
  segments: CommunitySegment[];
  /** Opens the "Member prices" window for the whole event. */
  onOpen?: () => void;
}

export const ItemMemberPricingContext = React.createContext<ItemMemberPricingForTiers | null>(null);

export interface TierMemberPricesSectionProps {
  t: DraftTier;
  onUpdate: (patch: Partial<DraftTier>) => void;
  /** "v2": the wizard's Edit ticket window (boards T448-EditTicketEvent / -Own). "classic": the manage editor. */
  variant: "v2" | "classic";
  memberPricingState?: MemberPricingTierState;
  onMemberPricingRowChange?: (idx: number, patch: Partial<MemberPricingRow>) => void;
  showToast?: (msg: string) => void;
  draftMode?: boolean;
  vatOptions?: VatOptions | null;
}

/**
 * "Member prices" on one ticket: "This ticket uses" the event's member prices
 * (the default, a read-only line of what members pay) or its own (board
 * T448-EditTicketOwn: the same flat list as the whole-event window, with this
 * ticket's price in the result line). A free ticket never gets a member price
 * from either, so the section is not shown on one.
 *
 * Without the event's prices from the host (no ItemMemberPricingContext) the
 * choice is not offered and the ticket's own editor shows as it always did.
 */
export function TierMemberPricesSection({
  t, onUpdate, variant, memberPricingState, onMemberPricingRowChange, showToast, draftMode, vatOptions,
}: TierMemberPricesSectionProps) {
  const tx = useEventT("eventsUi.manageUi.tierEditView");
  const ti = useEventT(ITEM_MEMBER_PRICES_NS);
  const item = React.useContext(ItemMemberPricingContext);
  if (!ticketTakesMemberPricing(t)) return null;

  const ownEditor = (
    <MembersStep
      t={t}
      memberPricingState={memberPricingState}
      onMemberPricingRowChange={onMemberPricingRowChange}
      showToast={showToast ?? (() => {})}
      draftMode={draftMode}
      vatOptions={vatOptions}
    />
  );
  if (!item) {
    return variant === "v2" ? (
      <div data-member-pricing-anchor="" className="scroll-mt-4">
        <V2SectionHead>{tx("memberPrices")}</V2SectionHead>
        {ownEditor}
      </div>
    ) : ownEditor;
  }

  const source = tierMemberPricingSource(t);
  const choose = (v: string) => onUpdate({ memberPricingSource: (v === "OWN" ? "OWN" : "ITEM") as MemberPricingSource });
  const options = [
    { value: "ITEM", label: tx("sourceItem") },
    { value: "OWN", label: tx("sourceOwn") },
  ];
  const inherited = inheritedPricesLine(item.rows, item.segments, t, ti) ?? tx("inheritedOff");
  // An inherited amount off LARGER than this ticket's price is refused by the
  // backend: an error, and PriceEditModal's Save refuses it too. EQUAL makes
  // the ticket free for those members: allowed, so only a warning.
  const overError = source === "ITEM" ? flatOffOverPriceError(item.rows, item.segments, t, ti) : null;
  const freeWarning = source === "ITEM" && !overError ? flatOffFreeWarning(item.rows, item.segments, t, ti) : null;
  const flatOffNote = overError
    ? <MemberPriceError testId="tier-flat-off-over">{overError.full}</MemberPriceError>
    : freeWarning
      ? <MemberPriceWarning testId="tier-flat-off-free">{freeWarning.full}</MemberPriceWarning>
      : null;
  const ownList = (
    <OwnMemberPrices
      t={t}
      state={memberPricingState}
      onRowChange={onMemberPricingRowChange}
      segments={item.segments}
      draftMode={draftMode}
    />
  );

  if (variant === "v2") {
    return (
      <div data-member-pricing-anchor="" className="scroll-mt-4" data-testid="tier-member-prices">
        <V2SectionHead>{tx("memberPrices")}</V2SectionHead>
        <div className="flex flex-col gap-2.5">
          <div className="cw2-tile" style={{ cursor: "default" }}>
            <span className="cw2-ico"><Ticket size={18} /></span>
            <span className="cw2-tt"><b>{tx("ticketUses")}</b></span>
            <Select
              variant="wizard"
              value={source}
              onChange={choose}
              ariaLabel={tx("ticketUses")}
              className="shrink-0"
              options={options}
              testId="tier-member-source"
            />
          </div>
          {source === "ITEM" ? (
            <button
              type="button"
              className="cw2-tile"
              onClick={item.onOpen}
              disabled={!item.onOpen}
              data-testid="tier-inherited-prices"
            >
              <span className="cw2-ico"><BadgePercent size={18} /></span>
              <span className="cw2-tt"><b>{tx("inheritedPrices")}</b><span>{inherited}</span></span>
              {item.onOpen && <ChevronRight className="h-4 w-4 text-zinc-400" />}
            </button>
          ) : (
            ownList
          )}
          {flatOffNote}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="tier-member-prices">
      <div className="flex items-center gap-3">
        <span className="text-sm flex-1 text-zinc-700">{tx("ticketUses")}</span>
        <Select
          value={source}
          onChange={choose}
          ariaLabel={tx("ticketUses")}
          className="shrink-0"
          options={options}
          testId="tier-member-source"
        />
      </div>
      {source === "ITEM" ? (
        <button
          type="button"
          onClick={item.onOpen}
          disabled={!item.onOpen}
          className="w-full min-h-[44px] flex items-center gap-3 rounded-xl bg-zinc-50 px-4 py-2.5 text-left cursor-pointer disabled:cursor-default"
          data-testid="tier-inherited-prices"
        >
          <span className="flex-1 min-w-0">
            <span className="block text-sm text-zinc-700">{tx("inheritedPrices")}</span>
            <span className="block text-[12px] text-zinc-500 truncate">{inherited}</span>
          </span>
          {item.onOpen && <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300" />}
        </button>
      ) : (
        ownList
      )}
      {flatOffNote}
    </div>
  );
}

function V2SectionHead({ children }: { children: React.ReactNode }) {
  return <div className="cw2-wsec"><span className="cw2-sq"><BadgePercent /></span>{children}</div>;
}

/**
 * The ticket's own member prices (source OWN), board T448-EditTicketOwn: the
 * whole-event window's flat list, driven by the modal-level row state (the
 * rows survive leaving the ticket and coming back), so Save still writes the
 * ticket's own rows and memberPricingSource OWN as before. Each edit writes the
 * row back as PERCENT_OFF or FLAT_OFF; a row the host leaves alone is not
 * re-written (see ownRowToDraftRow for how an older FREE / FIXED_PRICE row reads).
 */
function OwnMemberPrices({
  t, state, onRowChange, segments, draftMode,
}: {
  t: DraftTier;
  state?: MemberPricingTierState;
  onRowChange?: (idx: number, patch: Partial<MemberPricingRow>) => void;
  segments: CommunitySegment[];
  draftMode?: boolean;
}) {
  const tm = useEventT("eventsUi.manageUi.membersStep");
  const ti = useEventT(ITEM_MEMBER_PRICES_NS);
  const scope = React.useContext(MemberPricingScopeContext);
  // On the manage page an unsaved ticket has no id to hang rows on yet.
  if (!t.id && !draftMode) {
    return (
      <div className="px-4 py-6 rounded-xl border border-dashed border-zinc-300 text-center">
        <p className="text-[13px] font-medium text-zinc-700">{tm("saveTierFirst")}</p>
        <p className="text-[12px] text-zinc-500 mt-1">{tm("saveTierFirstBody")}</p>
      </div>
    );
  }
  if (!state) return null;
  if (state.loading) return <p className="text-[14px] text-zinc-500">{ti("loading")}</p>;
  if (state.error) return <p className="text-[14px]" style={{ color: "var(--mg-danger,#b42318)" }}>{state.error}</p>;
  const rows = state.rows;
  if (rows.length === 0) {
    return (
      <p className="text-[14px] text-zinc-500">
        {scope === "seller" ? ti("noPublicMemberships") : ti("noMemberships")}
      </p>
    );
  }
  const currency = t.currency || "EUR";
  const priceMinor = tierPriceMinor(t);
  const self = priceMinor == null ? null : { name: t.name.trim(), priceMinor };
  const drafts: ItemPriceDraftRow[] = rows.map((r) => ownRowToDraftRow(r, priceMinor, currency));
  const onPatch = (segmentId: string, patch: Partial<ItemPriceDraftRow>) => {
    const idx = drafts.findIndex((d) => d.segmentId === segmentId);
    if (idx < 0) return;
    onRowChange?.(idx, draftRowToOwnRowPatch({ ...drafts[idx]!, ...patch }));
  };
  return (
    <MemberPriceFlatList
      testId="tier-own-member-prices"
      currency={currency}
      resultSuffix="for"
      onPatch={onPatch}
      items={rows.map((r, i) => {
        const row = drafts[i]!;
        const seg = segments.find((s) => s.id === r.segmentId);
        const error = draftRowError(row, self, currency, ti);
        return {
          row,
          name: seg?.name || r.segmentName,
          isFree: seg?.isFree,
          error,
          result: error ? null : resultLine(row, self, currency),
        };
      })}
    />
  );
}

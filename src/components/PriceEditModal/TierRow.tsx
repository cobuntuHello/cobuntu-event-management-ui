"use client";

import * as React from "react";
import { GripVertical, ChevronRight } from "lucide-react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { DraftTier } from "./types";
import { getSymbol, isTierLocked } from "./helpers";
import { isSoldOutByLimit, parseCapacity } from "./capacity";
import { useEventT } from "../../create-wizard/i18n";

export interface TierRowProps {
  t: DraftTier & { _idx: number };
  /** Click anywhere on the row → modal enters Level 2 (per-tier hub).
   *  Delete + Duplicate are detail-view actions now (L2 footer), not
   *  inline on the row — keeps the list a clean set of tap targets. */
  onSelect: () => void;
  dragAttributes?: any;
  dragListeners?: any;
}

/**
 * Compact tier row for the Level 1 (tier list) view of the redesigned
 * PriceEditModal. Each row is a clickable summary that takes the user
 * to Level 2 (per-tier hub takeover) where they can edit any section.
 *
 * Editing the tier name happens at Level 2 (TierHubView), not inline
 * here — keeps the list view clean and forces a "select tier first"
 * navigation that matches the user's mental model of "click the tier
 * to enter its details".
 */
export function TierRow({
  t,
  onSelect,
  dragAttributes,
  dragListeners,
}: TierRowProps) {
  // `t` is the tier draft here, so the translator is `tx`.
  const tx = useEventT("eventsUi.manageUi.tierRow");
  const sym = getSymbol(t.currency);
  const locked = isTierLocked(t);
  // "0" is a limit of 0 (sold out), not "no limit" (T-449).
  const capCap = parseCapacity(t.capacity);
  const soldOut = isSoldOutByLimit(t.capacity, t.salesCount);
  const soldLabel = locked
    ? capCap != null
      ? `${t.salesCount}/${capCap}`
      : tx("soldCount", { count: t.salesCount })
    : null;

  return (
    <div className="group rounded-xl border border-zinc-200 bg-white">
      <div
        className="flex items-center gap-2 px-4 py-3 cursor-pointer hover:bg-zinc-50/60 transition-colors rounded-xl"
        onClick={onSelect}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect();
          }
        }}
      >
        {dragListeners && (
          <button
            type="button"
            aria-label={tx("dragToReorder")}
            className="p-1 -ml-2 -my-1 text-zinc-300 hover:text-zinc-600 cursor-grab active:cursor-grabbing shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
            {...dragAttributes}
            {...dragListeners}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <GripVertical className="w-4 h-4" />
          </button>
        )}
        <div className="flex-1 min-w-0">
          <p className="text-[14px] font-semibold text-zinc-900 truncate">
            {t.name || <span className="text-zinc-400 font-normal">{tx("unnamedTier")}</span>}
          </p>
        </div>
        {/* 2026-06-15 (feat/publish-validation-errors-and-refund-ux):
            Draft badge for tiers with publishedAt=null. Pre-fix the
            tier list gave no signal that a tier was unpublished — the
            host had to drill 3 clicks deep into Config to see.
            Surfacing the Draft state on the L1 list makes it
            discoverable at a glance, so hosts publish tiers BEFORE
            publishing the event. */}
        {!t.publishedAt && (
          <span
            className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full shrink-0"
            title={tx("draftTitle")}
          >
            {tx("draft")}
          </span>
        )}
        {t.hasForm && (
          <span className="text-[10px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full shrink-0">
            {tx("formEnabled")}
          </span>
        )}
        {t.priceMode === "pwyw" && (
          <span className="text-[10px] font-semibold text-violet-600 bg-violet-50 px-2 py-0.5 rounded-full shrink-0">
            {tx("pwyw")}
          </span>
        )}
        {t.installmentEnabled && (
          <span className="text-[10px] font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full shrink-0">
            {tx("installments")}
          </span>
        )}
        {soldOut && (
          <span
            className="text-[11px] font-medium text-amber-700 shrink-0"
            data-testid="tier-sold-out"
          >
            {tx("soldOut")}
          </span>
        )}
        {soldLabel && (
          <span className="text-[11px] font-medium text-zinc-500 tabular-nums shrink-0">
            {soldLabel}
          </span>
        )}
        <span className="text-[13px] font-semibold text-zinc-700 tabular-nums shrink-0">
          {t.price && parseFloat(t.price) > 0 ? `${sym}${t.price}` : tx("free")}
        </span>
        {/* Chevron is a decorative affordance only — the whole row is the
            click target (onSelect). Delete + Duplicate moved to the L2
            detail footer; the row stays a clean "open this tier" tap. */}
        <ChevronRight className="w-4 h-4 text-zinc-300 shrink-0" aria-hidden />
      </div>
    </div>
  );
}

/**
 * Adapter that gives TierRow the dnd-kit hooks. Keeps TierRow itself
 * presentation-only.
 */
export function SortableTierRow(props: TierRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: props.t.localId,
  });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
    zIndex: isDragging ? 10 : undefined,
    position: "relative",
  };
  return (
    <div ref={setNodeRef} style={style}>
      <TierRow {...props} dragAttributes={attributes} dragListeners={listeners} />
    </div>
  );
}

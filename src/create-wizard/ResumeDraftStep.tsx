"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { stepLabel, ListingCover, usePortalTarget, type CreateStepId, useScrollLock } from "@cobuntu/management-ui-shared";
import { useWizardT, type NamespacedT } from "./i18n";
import type { EventDraftSummary } from "./types";
import { Trash2 } from "lucide-react";
import { ModalIconWell } from "../ui/modal-heading";

/**
 * "Continue where you left off": the first step when unfinished drafts exist.
 * Lifted from the community app (components/shared/ResumeDraftStep.tsx), the
 * event flavour, unchanged in markup.
 *
 * A step and not a banner, because a notice above a form is exactly what
 * people scroll past, and autosave means drafts now exist without anyone
 * having decided to make one. Each row says how far it got ("Left on Pricing",
 * the rail's own words) so two half-written events can be told apart.
 *
 * Discard asks first, in a modal that names the draft: nothing can bring a
 * discarded draft back. The modal portals out of StepPane's transformed slide
 * wrapper (a fixed overlay resolves against a transformed ancestor otherwise),
 * into the host's container when one is provided.
 */
export interface ResumeDraftStepProps {
  drafts: EventDraftSummary[];
  onResume: (draft: EventDraftSummary) => void;
  communityName: string;
  /** The row being opened, while that is in flight. */
  resumingId?: string | null;
  onDiscard?: (draft: EventDraftSummary) => Promise<void> | void;
  disabled?: boolean;
  translationNamespace?: string;
}

function relativeTime(iso: string, t: NamespacedT): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const mins = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (mins < 1) return t("draftJustNow");
  if (mins < 60) return t("draftMinutesAgo", { count: mins });
  const hours = Math.round(mins / 60);
  if (hours < 24) return t("draftHoursAgo", { count: hours });
  return t("draftDaysAgo", { count: Math.round(hours / 24) });
}

/**
 * How far a draft got, as filled segments of the event form's own stages
 * (basics, tickets, then Create). A pointer from before the access step went
 * away ("settings", "access", "listing") counts as tickets, the same remap the
 * wizard applies when it reopens the draft. No pointer at all still means the
 * first stage was started, since a draft only exists once it has a name.
 */
const DRAFT_STAGES = 3;
function draftProgress(step: string | null): number {
  switch (step) {
    case "ownership": return 0;
    case "commerce": case "members": case "tickets": case "settings": case "access": case "listing": return 2;
    default: return 1;
  }
}

/* Neutral depth only: the wizard is white label, so nothing here may take the
   community's brand colour. Inline, so it holds even where a host's stylesheet
   would not reach it. */
const ROW_RAISED = {
  background: "var(--mg-paper,linear-gradient(180deg,#fff 0%,#fafafa 100%))",
  boxShadow: "0 1px 0 var(--mg-shine,rgba(255,255,255,.9)) inset,0 1px 2px rgba(24,24,27,.07),0 6px 14px -6px rgba(24,24,27,.14)",
} as const;

export function ResumeDraftStep({
  drafts, onResume, communityName,
  resumingId = null, onDiscard, disabled = false,
  translationNamespace = "eventsUi.createEventClient",
}: ResumeDraftStepProps) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState<string | null>(null);
  // T-450: the page behind does not scroll while this is open (iOS included).
  useScrollLock(!!onDiscard && !!confirming);
  const t = useWizardT(translationNamespace);
  const portalTarget = usePortalTarget();

  // Esc closes, but never while the delete itself is running.
  useEffect(() => {
    if (!confirming || discarding) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setConfirming(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirming, discarding]);

  return (
    // No width cap of its own: the column owns the measure.
    <div>
      <div className="flex flex-col gap-3">
        {drafts.map((draft, index) => {
          const where = draft.draftStep ? stepLabel("event", draft.draftStep as CreateStepId) : null;
          const meta = [
            where ? t("draftLeftOn", { step: where }) : null,
            relativeTime(draft.updatedAt, t),
          ].filter(Boolean).join(" · ");
          const opening = resumingId === draft.id;
          // The newest draft is the one people came back for: it leads, taller,
          // with the action spelled out. Older ones are plain rows.
          const lead = index === 0;
          const filled = draftProgress(draft.draftStep);

          return (
            <div key={draft.id} className="group/row relative">
            {/*
              * The row paints its own ink (text-zinc-900, which the theme
              * adapter maps to the host's --text-color). It used to inherit,
              * and the admin's white panel sits inside a dark shell whose
              * body text is near-white, so every row read as faded out
              * (TJ-089, 2 Dec 2026), though it was never disabled.
              */}
            <button
              type="button"
              onClick={() => onResume(draft)}
              disabled={disabled || !!resumingId}
              aria-busy={opening}
              style={ROW_RAISED}
              className={`group flex w-full items-center gap-4 rounded-[var(--card-radius,0.875rem)] border border-current/[0.10] pl-4 text-left text-zinc-900 transition-shadow cursor-pointer hover:border-current/25 disabled:opacity-40 ${
                lead ? "py-4" : "py-3"
              } ${onDiscard ? "pr-14" : "pr-4"} ${opening ? "border-current/25" : ""}`}
            >
              {/* The draft's made cover: the list carries no picture or date,
                  so the cover prints neither, and the same artwork every visit
                  is what makes a row recognisable. */}
              <span className={`shrink-0 overflow-hidden rounded-xl ${lead ? "h-16 w-16" : "h-12 w-12"}`} aria-hidden="true">
                <ListingCover listing={{ kind: "event", id: draft.id, name: draft.name ?? "", startDate: null }} size="tiny" />
              </span>

              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className={`min-w-0 truncate font-semibold leading-snug ${lead ? "text-[16px]" : "text-[14.5px]"}`}>
                    {draft.name}
                  </span>
                  {/* WHOSE it is: a community-owned draft resumes into different
                      ownership and payouts than the member's own. */}
                  {draft.communityId && (
                    <span className="shrink-0 rounded-full bg-current/[0.08] px-2 py-0.5 text-[11px] font-medium opacity-70">
                      {communityName}
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block truncate text-[12.5px] opacity-60">{meta}</span>
                {/* How far it got, at a glance: the same fact as "Left on ...",
                    drawn so two half-written events tell apart without reading. */}
                <span
                  className="mt-2 flex gap-1"
                  role="img"
                  aria-label={t("draftProgress", { done: filled, total: DRAFT_STAGES })}
                  data-testid="draft-progress"
                  data-filled={filled}
                >
                  {Array.from({ length: DRAFT_STAGES }, (_, i) => (
                    <span
                      key={i}
                      className="h-1 w-8 rounded-full"
                      style={{ background: i < filled ? "var(--text-color,#18181b)" : "rgba(24,24,27,.10)" }}
                    />
                  ))}
                </span>
              </span>

              {opening ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="shrink-0 animate-spin opacity-70" aria-hidden="true">
                  <path d="M21 12a9 9 0 1 1-6.2-8.6" />
                </svg>
              ) : lead ? (
                <span
                  className="shrink-0 rounded-[var(--button-radius,0.75rem)] px-4 py-2 text-[13px] font-semibold"
                  style={{
                    background: "var(--primary-btn-bg,#18181b)",
                    color: "var(--brand-contrast,#fff)",
                    boxShadow: "0 1px 0 var(--mg-shine,rgba(255,255,255,.18)) inset,0 2px 4px rgba(24,24,27,.22)",
                  }}
                  data-testid="draft-continue"
                >
                  {t("draftContinue")}
                </span>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 opacity-30 transition-all group-hover:translate-x-0.5 group-hover:opacity-70" aria-hidden="true">
                  <path d="M9 18l6-6-6-6" />
                </svg>
              )}
            </button>

            {/* Outside the row BUTTON: a button inside a button is invalid and
                the browser's recovery breaks Continue. Shown on hover or focus
                on a pointer device; always there on a phone, which has no hover. */}
            {onDiscard && !resumingId && (
              <span className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center">
                <button
                  type="button"
                  onClick={() => setConfirming(draft.id)}
                  aria-label={t("draftDiscard")}
                  className="rounded-[var(--button-radius,0.375rem)] p-1.5 text-red-600 opacity-0 transition-opacity hover:opacity-100 focus-visible:opacity-100 group-hover/row:opacity-60 max-md:opacity-50 cursor-pointer"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
                  </svg>
                </button>
              </span>
            )}
            </div>
          );
        })}
      </div>

      {onDiscard && confirming && (() => {
        const target = drafts.find((d) => d.id === confirming);
        if (!target) return null;
        const busy = discarding === confirming;
        const close = () => { if (!busy) setConfirming(null); };
        if (!portalTarget) return null;
        return createPortal(
          <div data-window-dim=""
            className="fixed inset-0 z-[95] bg-black/40 flex items-center justify-center p-4"
            onClick={close}
            role="dialog"
            aria-modal="true"
          >
            <div data-window="" onClick={(e) => e.stopPropagation()} className="w-full max-w-[400px] bg-white text-zinc-900 rounded-2xl shadow-xl p-6">
              <div className="flex items-start justify-between gap-4">
                <div className="flex min-w-0 items-center gap-3">
                  <ModalIconWell><Trash2 /></ModalIconWell>
                  <h3 className="text-[16px] font-semibold">{t("draftDiscard")}</h3>
                </div>
                <button
                  type="button"
                  onClick={close}
                  disabled={busy}
                  aria-label={t("draftDiscardClose")}
                  className="-mr-1 -mt-1 shrink-0 grid h-7 w-7 place-items-center rounded-full bg-zinc-100 text-zinc-600 hover:bg-zinc-200 disabled:opacity-40 cursor-pointer"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <p className="mt-1.5 text-[13.5px] text-zinc-500 leading-relaxed">
                {t("draftDiscardBody", { name: target.name ?? "" })}
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={close}
                  disabled={busy}
                  className="px-4 py-2 rounded-[var(--button-radius,0.5rem)] text-[13px] font-medium bg-zinc-100 text-zinc-700 hover:bg-zinc-200 disabled:opacity-40 cursor-pointer"
                >
                  {t("draftDiscardCancel")}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setDiscarding(target.id);
                    // The parent filters the row out as soon as onDiscard marks
                    // it, so close first rather than sit open over nothing.
                    setConfirming(null);
                    try { await onDiscard(target); } finally { setDiscarding(null); }
                  }}
                  className="px-4 py-2 rounded-[var(--button-radius,0.5rem)] text-[13px] font-medium bg-red-600 text-white hover:opacity-90 disabled:opacity-40 cursor-pointer"
                >
                  {t("draftDiscardConfirm")}
                </button>
              </div>
            </div>
          </div>,
          portalTarget,
        );
      })()}
    </div>
  );
}

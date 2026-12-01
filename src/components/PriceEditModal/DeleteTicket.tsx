"use client";

import * as React from "react";
import { Trash2 } from "lucide-react";
import { WizardMotionStyles } from "@cobuntu/management-ui-shared";
import { useEventT } from "../../create-wizard/i18n";
import { isTierLocked } from "./helpers";
import type { DraftTier } from "./types";

/**
 * Delete on the Edit ticket window (T-457, boards EditTicket-LastTicket,
 * EditTicket-DeleteFocus, EditTicket-DeleteConfirm).
 *
 * Two rules decide whether a ticket can go, and both are shown, not toasted:
 *  - the last ticket cannot go (an event always sells or registers through
 *    at least one), and
 *  - a ticket with sales cannot go (real buyers hold it; refund them first).
 * Delete is then disabled with its reason beside it. It used to stay enabled
 * and answer a press with a toast, so the host only learned it was not allowed
 * after trying.
 *
 * Otherwise Delete asks first, inside the window's own footer (no browser
 * confirm): the footer turns into "Delete <name>?  Cancel  Delete ticket".
 */

/** Why this ticket cannot be deleted, or null when it can. */
export function deleteBlockReason(
  t: DraftTier | null | undefined,
  liveTicketCount: number,
): "hasSales" | "lastTicket" | null {
  if (!t) return null;
  if (isTierLocked(t)) return "hasSales";
  if (liveTicketCount <= 1) return "lastTicket";
  return null;
}

/**
 * The wizard's own focus ring (board EditTicket-DeleteFocus): a white gap then
 * the brown accent, never the browser's blue outline. Scoped by class.
 */
const FOCUS_CSS =
  ".emui-wfocus:focus{outline:none}" +
  ".emui-wfocus:focus-visible{outline:none!important;box-shadow:0 0 0 2px #fff,0 0 0 4px #cc8450!important}" +
  ".emui-wfocus[data-danger]:focus-visible{background:#fef2f2}";

export function WizardFocusStyles() {
  return <style>{FOCUS_CSS}</style>;
}

export function DeleteTicketButton({
  reason,
  onAsk,
  v2,
}: {
  reason: "hasSales" | "lastTicket" | null;
  onAsk: () => void;
  /** The playful wizard look; the manage page keeps its zinc footer. */
  v2: boolean;
}) {
  const tx = useEventT("eventsUi.manageUi.priceEditModal");
  const whyId = React.useId();
  const blocked = reason != null;
  const why = reason === "hasSales" ? tx("deleteHasSales") : reason === "lastTicket" ? tx("deleteLastTicket") : null;
  return (
    <>
      <WizardFocusStyles />
      <button
        type="button"
        className={v2 ? "cw2-gbtn emui-wfocus" : "emui-wfocus inline-flex h-11 items-center gap-2 rounded-lg px-3.5 text-[13px] font-medium text-red-700 hover:bg-red-50 cursor-pointer"}
        data-danger={blocked ? undefined : ""}
        data-testid="delete-ticket"
        disabled={blocked}
        aria-disabled={blocked || undefined}
        aria-describedby={blocked ? whyId : undefined}
        onClick={blocked ? undefined : onAsk}
        style={blocked ? { color: "#c4c4c8", cursor: "not-allowed", background: "transparent" } : undefined}
      >
        <Trash2 size={16} aria-hidden />
        {tx("delete")}
      </button>
      {why && (
        <span id={whyId} className="min-w-0 text-[13px] text-zinc-500" data-testid="delete-ticket-reason">
          {why}
        </span>
      )}
    </>
  );
}

export function DeleteTicketConfirm({
  name,
  onCancel,
  onConfirm,
}: {
  name: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const tx = useEventT("eventsUi.manageUi.priceEditModal");
  const title = tx("deleteConfirmTitle", { name });
  return (
    <span
      role="alertdialog"
      aria-label={title}
      className="flex min-h-11 flex-1 flex-wrap items-center gap-2.5"
      data-testid="delete-ticket-confirm"
      onKeyDown={(e) => {
        // Escape backs out of the question, not out of the whole window.
        if (e.key === "Escape") { e.stopPropagation(); onCancel(); }
      }}
    >
      {/* cw2-gbtn lives in the wizard stylesheet; the manage page has none. */}
      <WizardMotionStyles />
      <WizardFocusStyles />
      <span
        aria-hidden
        className="flex h-8 w-8 flex-none items-center justify-center rounded-[10px]"
        style={{ background: "#fee2e2", color: "#b91c1c" }}
      >
        <Trash2 size={16} />
      </span>
      <b className="min-w-0 flex-1 text-[15px] font-semibold text-zinc-900">{title}</b>
      <button type="button" className="cw2-gbtn emui-wfocus" onClick={onCancel} autoFocus>
        {tx("cancel")}
      </button>
      <button
        type="button"
        className="emui-wfocus"
        onClick={onConfirm}
        style={{
          height: 44,
          padding: "0 20px",
          border: 0,
          borderRadius: 10,
          background: "#b91c1c",
          color: "#fff",
          fontSize: 15,
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        {tx("deleteTicket")}
      </button>
    </span>
  );
}

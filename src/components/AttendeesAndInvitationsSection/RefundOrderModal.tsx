"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useScrollLock } from "@cobuntu/management-ui-shared";
import { useSalesUiConfig } from "@cobuntu/sales-ui";
import { useEventT } from "../../create-wizard/i18n";
import {
  ModalHeading, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE,
} from "../../ui/modal-heading";

/**
 * Refund both (T-514, board 05 D): every ticket of one order in one window,
 * one total, one reason. Finances refunds them together and sends the buyer
 * ONE email (POST /communities/:tag/sales/refund-order).
 *
 * Same rules as the single refund window (RefundSaleModal): a reason is
 * required, and a "why past the window" reason when any ticket is past
 * escrow. A refusal refunds nothing, so its message is shown as is. If Stripe
 * fails midway (502 ORDER_PARTLY_REFUNDED) some tickets WERE refunded: the
 * list is refreshed (onRefunded) and the message says how many.
 */
export interface RefundOrderModalProps {
  open: boolean;
  onClose: () => void;
  /** After a refund went through, even partly: refresh the sales. */
  onRefunded: (count: number) => void;
  communityTag: string;
  /** "Tomás"; null reads "The buyer". */
  buyerName: string | null;
  /** One line per ticket: its type and what it cost. */
  lines: Array<{ label: string; amount: string }>;
  /** "€ 115.00". */
  total: string;
  saleIds: string[];
  /** Any ticket past escrow: the window asks why, as the single one does. */
  bypass: boolean;
}

const MAX_REASON = 500;

export function RefundOrderModal({ open, onClose, onRefunded, communityTag, buyerName, lines, total, saleIds, bypass }: RefundOrderModalProps) {
  const tx = useEventT("eventsUi.manageUi.attendeeDetailDrawer");
  const config = useSalesUiConfig();
  const [reason, setReason] = useState("");
  const [bypassReason, setBypassReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useScrollLock(open);

  useEffect(() => {
    if (!open) return;
    setReason("");
    setBypassReason("");
    setSubmitting(false);
    setError(null);
  }, [open, saleIds.join(",")]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !submitting) onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, submitting, onClose]);

  if (!open || typeof document === "undefined") return null;

  const count = saleIds.length;
  const canSubmit = !submitting && reason.trim().length > 0 && (!bypass || bypassReason.trim().length > 0);

  async function confirm() {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const auth = await config.getAuthHeaders();
      const res = await fetch(`${config.apiBaseUrl}/communities/${communityTag}/sales/refund-order`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...auth },
        body: JSON.stringify({
          saleIds,
          reason: reason.trim(),
          ...(bypass ? { bypassReason: bypassReason.trim() } : {}),
        }),
      });
      if (res.ok) {
        onRefunded(count);
        onClose();
        return;
      }
      let body: { error?: string; code?: string; refunds?: unknown[] } = {};
      try { body = await res.json(); } catch { /* no JSON body */ }
      if (body.code === "ORDER_PARTLY_REFUNDED" && Array.isArray(body.refunds) && body.refunds.length > 0) {
        onRefunded(body.refunds.length);
      }
      setError(body.error || tx("refundOrderFailed"));
    } catch {
      setError(tx("refundOrderFailed"));
    } finally {
      setSubmitting(false);
    }
  }

  const close = () => { if (!submitting) onClose(); };
  const icon = (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  );

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/40" onClick={close}>
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={count === 2 ? tx("refundBothTitle") : tx("refundAllTitle", { count })}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-[400px] overflow-hidden"
        data-testid="refund-order-modal"
      >
        <ModalHeading
          className="px-5 pt-5"
          icon={icon}
          title={count === 2 ? tx("refundBothTitle") : tx("refundAllTitle", { count })}
          subtitle={buyerName
            ? tx("refundOrderSubtitle", { name: buyerName, amount: total })
            : tx("refundOrderSubtitleBuyer", { amount: total })}
          onClose={close}
        />
        <div className="px-5 pt-4 pb-4">
          <div className="rounded-xl border border-zinc-200 overflow-hidden divide-y divide-zinc-100">
            {lines.map((l, i) => (
              <div key={i} className="flex items-center justify-between gap-3.5 px-4 py-3" data-testid="refund-order-line">
                <span className="text-[13px] text-zinc-500 min-w-0">{l.label}</span>
                <span className="text-sm font-medium text-zinc-900 tabular-nums text-right">{l.amount}</span>
              </div>
            ))}
            <div className="flex items-center justify-between gap-3.5 px-4 py-3 bg-zinc-50">
              <span className="text-[13px] font-medium text-zinc-900">{tx("refundOrderTotal")}</span>
              <span className="text-sm font-semibold text-zinc-900 tabular-nums" data-testid="refund-order-total">{total}</span>
            </div>
          </div>
          <label className="block mt-3.5 text-[13px] font-medium text-zinc-900">
            {tx("refundOrderReason")}
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={MAX_REASON}
              disabled={submitting}
              data-testid="refund-order-reason"
              className="mt-1.5 block w-full h-[72px] resize-none rounded-[10px] border border-zinc-200 px-3 py-2.5 text-[13.5px] text-zinc-900 outline-none focus:border-zinc-400"
            />
          </label>
          {bypass && (
            <label className="block mt-3.5 text-[13px] font-medium text-zinc-900">
              {tx("refundOrderBypass")}
              <span className="block mt-0.5 text-[12px] font-normal text-zinc-500">{tx("refundOrderBypassHint")}</span>
              <textarea
                value={bypassReason}
                onChange={(e) => setBypassReason(e.target.value)}
                maxLength={MAX_REASON}
                disabled={submitting}
                data-testid="refund-order-bypass-reason"
                className="mt-1.5 block w-full h-[72px] resize-none rounded-[10px] border border-zinc-200 px-3 py-2.5 text-[13.5px] text-zinc-900 outline-none focus:border-zinc-400"
              />
            </label>
          )}
          {error && (
            <p role="alert" className="mt-3 text-[12.5px] text-red-600 leading-relaxed" data-testid="refund-order-error">{error}</p>
          )}
        </div>
        <div className="flex justify-end gap-2.5 px-5 py-4 border-t border-zinc-100">
          <button type="button" onClick={close} disabled={submitting} className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}>
            {tx("refundOrderCancel")}
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={!canSubmit}
            className={MODAL_BUTTON_PRIMARY}
            style={MODAL_BUTTON_PRIMARY_STYLE}
            data-testid="refund-order-confirm"
          >
            {submitting ? tx("refundOrderSubmitting") : tx("refundOrderConfirm", { amount: total })}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

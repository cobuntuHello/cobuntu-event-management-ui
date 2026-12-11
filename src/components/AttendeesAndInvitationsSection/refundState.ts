/**
 * What a host can do about one attendee's money, shown as the last line of the
 * Payment section in the attendee's drawer.
 *
 * The matrix (feat/configurable-event-refund-policy), unchanged from when it
 * decided the row's Refund button:
 *
 *   ESCROW (any mode)   → refund      inside the standard window
 *   HOLD (any mode)     → refund      parked below the payout threshold, still
 *                                     in Cobuntu's balance, cleanly refundable
 *   ELIGIBLE + extended → refund-extended  past the standard window, the host
 *                                     opted in (the modal shows its bypass banner)
 *   ELIGIBLE + default  → closed      past the standard window (Settings no
 *                                     longer offers Extended refunds, T-234)
 *   PAID (any mode)     → paid-out    the money left Cobuntu: refund in Stripe
 *   no sale / anything else → none    nothing to refund (free, comped, blocked)
 *
 * A NULL refund policy is 'default', so an event that never opted in keeps the
 * standard window.
 */
export type RefundState = "refund" | "refund-extended" | "closed" | "paid-out" | "none";

export function refundStateOf(
  sale: { payoutStatus?: string | null } | null | undefined,
  refundPolicy: { mode?: string | null } | null | undefined,
): RefundState {
  if (!sale) return "none";
  const extended = refundPolicy?.mode === "extended";
  switch (sale.payoutStatus) {
    case "ESCROW":
    case "HOLD":
      return "refund";
    case "ELIGIBLE":
      return extended ? "refund-extended" : "closed";
    case "PAID":
      return "paid-out";
    default:
      return "none";
  }
}

/** The Stripe dashboard, where a paid-out sale is refunded. */
export const STRIPE_PAYMENTS_URL = "https://dashboard.stripe.com/payments";

/**
 * Refund both (T-514): one window for every ticket of one order, and the buyer
 * gets one email (finances POST /communities/:tag/sales/refund-order).
 *
 *   "refund"  every ticket has a sale in the SAME order and each can be
 *             refunded here (refund / refund-extended). `bypass` when any is
 *             past escrow, so the window asks why, as the single one does.
 *   "blocked" some can be refunded here and some cannot (paid out, closed):
 *             each ticket keeps its own line and the drawer says why there is
 *             no Refund both.
 *   null      fewer than two tickets, tickets from different orders, or none
 *             refundable here (a Luma ticket has no sale): nothing extra.
 */
export type OrderRefund =
  | { kind: "refund"; saleIds: string[]; totalCents: number; currency: string; bypass: boolean }
  | { kind: "blocked" };

export function orderRefundOf(
  tickets: Array<{
    sale?: { id: string; grossAmount: number; currency: string; payoutStatus?: string | null; transaction?: { id?: string | null } | null } | null;
    state: RefundState;
  }>,
): OrderRefund | null {
  if (tickets.length < 2) return null;
  const sales = tickets.map((t) => t.sale);
  if (sales.some((s) => !s)) return null;
  const order = sales[0]!.transaction?.id;
  if (!order || sales.some((s) => s!.transaction?.id !== order)) return null;
  const refundable = tickets.filter((t) => t.state === "refund" || t.state === "refund-extended");
  if (refundable.length === tickets.length) {
    return {
      kind: "refund",
      saleIds: sales.map((s) => s!.id),
      totalCents: sales.reduce((sum, s) => sum + (s!.grossAmount || 0), 0),
      currency: sales[0]!.currency,
      bypass: sales.some((s) => s!.payoutStatus !== "ESCROW"),
    };
  }
  return refundable.length > 0 ? { kind: "blocked" } : null;
}

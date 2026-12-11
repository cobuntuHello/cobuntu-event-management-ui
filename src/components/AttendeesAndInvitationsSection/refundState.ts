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

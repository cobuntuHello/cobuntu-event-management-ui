"use client";

import { useScrollLock } from "@cobuntu/management-ui-shared";
import { useState, useEffect } from "react";
import { useEventManagementConfig } from "../../config";
import { useEventT } from "../../create-wizard/i18n";
import { UserAvatarFallback } from "../../ui/user-avatar-fallback";
import { formatShortDate } from "../../page/helpers";
import { STRIPE_PAYMENTS_URL, type RefundState } from "./refundState";
import { portalTo } from "../../ui/portal-to";

type FormField = {
  id: string;
  type: string;
  label?: string;
  options?: { id: string; label: string }[];
};

type Attendee = {
  id: string;
  type?: string;
  name?: string;
  firstName?: string;
  usertag?: string;
  email?: string | null;
  profileImage?: string | null;
  status?: string | null;
  tier?: { id: string; name: string } | null;
  /** Host-only private note captured on manual add. Never shown to the attendee. */
  internalNote?: string | null;
  formAnswers?: { fields: FormField[]; answer: Record<string, unknown> } | null;
  createdAt?: string;
  /** When they got their place; sent to hosts only. */
  registeredAt?: string | null;
  /** Host view only: who added / gifted this place (add-vs-gift.md). */
  addedBy?: unknown;
  giftedBy?: unknown;
};

interface Props {
  attendee: Attendee | null;
  onClose: () => void;
  /**
   * When true, the drawer renders a "Promote to host" action button.
   * The consumer computes the predicate (typically: viewer is event
   * creator + attendee is APPROVED + attendee paid + attendee isn't
   * already a host + event is paid). The drawer itself stays dumb.
   */
  canPromoteToHost?: boolean;
  /**
   * Called when the "Promote to host" action is clicked. The consumer
   * is expected to open its own PromoteAttendeeModal preselected to
   * this attendee. The drawer closes on its own.
   */
  onPromoteToHost?: (attendee: Attendee) => void;
  /**
   * Fixing a mistake after Add people / Send a gift (add-vs-gift.md phase 5).
   * `onRename` names a GUEST (an account holder's name is their own);
   * `onRemove` takes back a place a host added or gifted, shown only when
   * `canRemove` (the consumer knows whether money is behind the place).
   * Both resolve true when it worked.
   */
  onRename?: (attendee: Attendee, name: string) => Promise<boolean>;
  onRemove?: (attendee: Attendee) => Promise<boolean>;
  canRemove?: boolean;
  /**
   * The Payment section: what they paid and what the host can do about it.
   * The consumer works it out from the sale (see refundStateOf); the drawer
   * only draws it. Absent: no Payment line beyond the ticket.
   */
  payment?: AttendeePayment;
  /**
   * Every ticket this person's buyer holds, when there are two or more
   * (T-514). Payment becomes Tickets: one line per ticket, each with its own
   * refund, since each ticket is its own sale.
   */
  orderTickets?: AttendeeOrderTicket[];
  /**
   * Refund both (T-514), under the Tickets: one refund for the whole order,
   * one email to the buyer. Without `onRefund` it is only the reason there is
   * none (one ticket was paid out), shown under the list.
   */
  orderRefund?: AttendeeOrderRefund;
  /**
   * Check-in (T-516, board 10): one line per ticket the buyer holds, from the
   * event day on. The consumer words each line; the drawer only draws it.
   */
  checkIn?: AttendeeCheckIn;
}

export interface AttendeeCheckIn {
  title: string;
  rows: AttendeeCheckInRow[];
}

export interface AttendeeCheckInRow {
  id: string;
  /** "For Tomás"; null when there is one ticket. */
  who: string | null;
  /** "Came", "Missed", "Not yet". */
  state: string;
  in: boolean;
  /** "21:06 · by Ana", "Scanned on Luma", "Late, added by Ana". */
  detail?: string | null;
  /** Undo, Mark came or Check in; absent for a role that does not check in. */
  action?: { label: string; onClick: () => void; busy?: boolean };
}

export interface AttendeeOrderRefund {
  /** "Both tickets", "All 3 tickets". */
  title: string;
  /** "Inside the refund window"; or, with no onRefund, why there is no Refund both. */
  note: string;
  /** "Refund both € 115.00". */
  action: string;
  onRefund?: () => void;
}

export interface AttendeeOrderTicket {
  id: string;
  /** The ticket type ("Dinner, wine included"); null when the event has none. */
  ticket: string | null;
  /** "For Tomás", "Guest of Tomás". */
  who: string;
  /** The place this drawer is open on. */
  current: boolean;
  payment: AttendeePayment;
}

export interface AttendeePayment {
  /** "€ 25.00", "Free", "Complimentary"; null while the sales are still loading. */
  paid: string | null;
  /** When they paid (the sale's date), if there is a sale. */
  paidOn?: string | null;
  /** The money line's state; only an APPROVED place shows it. */
  refund: RefundState;
  /** The amount Refund gives back, for the button's label. */
  refundAmount?: string;
  /** Opens the refund window. Absent: this viewer's role does not refund. */
  onRefund?: () => void;
}

export function AttendeeDetailDrawer({ attendee, onClose, canPromoteToHost, onPromoteToHost, onRename, onRemove, canRemove, payment, orderTickets, orderRefund, checkIn }: Props) {
  const config = useEventManagementConfig();
  const tx = useEventT("eventsUi.manageUi.attendeeDetailDrawer");
  // Pkg-portable avatar rendering: consumer can inject its own via
  // config.UserAvatar; otherwise the minimal initials fallback ships
  // with the pkg.
  const UserAvatar = config.UserAvatar ?? UserAvatarFallback;
  const [visible, setVisible] = useState(false);
  const [animating, setAnimating] = useState(false);
  // T-450: the page behind does not scroll while this is open (iOS included).
  useScrollLock(!!attendee || visible);
  // Edit name / Remove (add-vs-gift.md phase 5). Reset for every attendee.
  const [editing, setEditing] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setEditing(false); setConfirmRemove(false); setBusy(false); }, [attendee?.id]);

  useEffect(() => {
    if (attendee) {
      setVisible(true);
      requestAnimationFrame(() => requestAnimationFrame(() => setAnimating(true)));
    } else {
      setAnimating(false);
      const t = setTimeout(() => setVisible(false), 300);
      return () => clearTimeout(t);
    }
  }, [attendee?.id]);

  useEffect(() => {
    if (!attendee) return;
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") handleClose(); }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [attendee?.id]);

  function handleClose() { setAnimating(false); setTimeout(onClose, 300); }

  if (!visible || !attendee) return null;

  const phoneFromForm = pickPhone(attendee.formAnswers);
  const fields = attendee.formAnswers?.fields ?? [];
  const answers = attendee.formAnswers?.answer ?? {};
  const hasAnswers = fields.length > 0 && Object.keys(answers).length > 0;

  const status = (attendee.status || "APPROVED").toUpperCase();
  // PENDING_PAYMENT mapping retained for legacy rows from before the
  // Reserve-Before-Decide cutover (2026-06-14). No new rows are created
  // in this status; once the legacy cron sweeps the queue + a follow-up
  // migration drops the enum value, this branch can be removed.
  const statusStyle =
    status === "REJECTED" ? "text-red-600"
    : status === "PENDING" ? "text-amber-700"
    : status === "PENDING_PAYMENT" ? "text-orange-700"
    : status === "CANCELLED" ? "text-zinc-500"
    : "text-emerald-700";
  const statusLabel =
    status === "APPROVED" ? tx("statusConfirmed")
    : status === "PENDING_PAYMENT" ? tx("statusPaymentPendingLegacy")
    : status === "CANCELLED" ? tx("statusCancelled")
    : status === "REJECTED" ? tx("statusRejected")
    : status === "PENDING" ? tx("statusPending")
    : status.charAt(0) + status.slice(1).toLowerCase();

  return portalTo(
    <>
      <div data-window-dim=""
        className={`fixed inset-0 z-[120] transition-opacity duration-300 ${animating ? "bg-black/50" : "bg-black/0"}`}
        onClick={handleClose}
      />
      <div data-window="sm"
        className={`fixed inset-y-0 right-0 z-[120] w-full max-w-lg bg-white shadow-2xl flex flex-col rounded-l-2xl overflow-hidden transition-transform duration-300 ease-out ${animating ? "translate-x-0" : "translate-x-full"}`}
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-zinc-100 shrink-0">
          <button
            onClick={handleClose}
            className="w-8 h-8 rounded-lg hover:bg-zinc-100 flex items-center justify-center cursor-pointer shrink-0"
            aria-label={tx("closeDrawer")}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-zinc-400">
              <polyline points="13 17 18 12 13 7" />
              <polyline points="6 17 11 12 6 7" />
            </svg>
          </button>
          <UserAvatar
            user={{
              name: attendee.name,
              usertag: attendee.usertag,
              email: attendee.email || undefined,
              profileImage: attendee.profileImage || undefined,
              id: attendee.id,
            }}
            className="w-10 h-10"
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              {editing ? (
                <form
                  className="flex items-center gap-1.5 min-w-0 flex-1"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!nameDraft.trim() || !onRename) return;
                    setBusy(true);
                    const ok = await onRename(attendee, nameDraft.trim());
                    setBusy(false);
                    if (ok) setEditing(false);
                  }}
                >
                  <input
                    autoFocus
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    maxLength={120}
                    aria-label={tx("nameLabel")}
                    placeholder={tx("namePlaceholder")}
                    className="min-w-0 flex-1 border border-zinc-200 rounded-lg px-2 py-1 text-[16px] sm:text-[13px] text-zinc-900 focus:outline-none focus:border-zinc-400"
                  />
                  <button type="submit" disabled={busy || !nameDraft.trim()} className="px-2.5 py-1 text-[12px] font-medium bg-zinc-900 text-white rounded-lg cursor-pointer disabled:opacity-40">
                    {tx("saveName")}
                  </button>
                  <button type="button" onClick={() => setEditing(false)} className="px-2.5 py-1 text-[12px] rounded-lg cursor-pointer bg-zinc-100 text-zinc-900 hover:bg-zinc-200">
                    {tx("cancelEdit")}
                  </button>
                </form>
              ) : (
                <h2 className="text-sm font-semibold text-zinc-900 truncate">{attendee.name || tx("unknown")}</h2>
              )}
              {!editing && attendee.type === "guest" && (
                <span className="text-[9px] font-medium text-zinc-500 bg-zinc-100 px-1.5 py-0.5 rounded">{tx("guest")}</span>
              )}
            </div>
            {attendee.usertag && <p className="text-[11px] text-zinc-400 truncate">@{attendee.usertag}</p>}
            {/* A guest's name is the host's to fix; an account holder's is theirs. */}
            {!editing && attendee.type === "guest" && onRename && (
              <button
                onClick={() => { setNameDraft(attendee.name && !attendee.name.includes("@") ? attendee.name : ""); setEditing(true); }}
                className="mt-0.5 text-[11px] font-medium text-zinc-500 hover:text-zinc-800 cursor-pointer bg-transparent border-0 p-0"
              >
                {attendee.name && !attendee.name.includes("@") ? tx("editName") : tx("addName")}
              </button>
            )}
          </div>
          <span className={`text-[12.5px] font-medium shrink-0 ${statusStyle}`}>
            {statusLabel}
          </span>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto">
          {/* Contact + registration meta */}
          <div className="px-5 pt-5">
            <p className="text-[12.5px] font-medium text-zinc-400 mb-3">{tx("contact")}</p>
            <div className="rounded-xl border border-zinc-200 divide-y divide-zinc-100">
              <InfoRow label={tx("email")}>
                {attendee.email ? (
                  <a href={`mailto:${attendee.email}`} className="text-sm text-blue-600 hover:underline truncate block">
                    {attendee.email}
                  </a>
                ) : (
                  <span className="text-sm text-zinc-400">-</span>
                )}
              </InfoRow>
              {phoneFromForm && (
                <InfoRow label={tx("phone")}>
                  <a
                    href={`tel:${phoneFromForm.replace(/[^\d+]/g, "")}`}
                    className="text-sm text-blue-600 hover:underline"
                  >
                    {phoneFromForm}
                  </a>
                </InfoRow>
              )}
              {/* registeredAt is the host-view date (bought, added, gifted or
                  signed up); createdAt keeps the line for an older payload. */}
              {(attendee.registeredAt || attendee.createdAt) && (
                <InfoRow label={tx("registered")}>
                  <span className="text-sm text-zinc-700">
                    {formatShortDate(attendee.registeredAt || attendee.createdAt)}
                  </span>
                </InfoRow>
              )}
            </div>
          </div>

          {/* Check-in (T-516): came or missed per ticket, with who and when,
              and Undo / Mark came, so a late tick the next morning is one tap. */}
          {checkIn && checkIn.rows.length > 0 && (
            <div className="px-5 pt-6" data-testid="attendee-check-in">
              <p className="text-[12.5px] font-medium text-zinc-400 mb-3">{checkIn.title}</p>
              <div className="rounded-xl border border-zinc-200 divide-y divide-zinc-100">
                {checkIn.rows.map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-2" data-testid="check-in-row" data-in={r.in || undefined}>
                    <div className="min-w-0 flex items-center gap-2.5">
                      <span
                        className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full ${r.in ? "bg-zinc-900 text-white" : "border-[1.5px] border-zinc-300"}`}
                        aria-hidden="true"
                      >
                        {r.in && (
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-zinc-900 truncate">{r.who ? `${r.state} · ${r.who}` : r.state}</p>
                        {r.detail && <p className="text-[12.5px] text-zinc-500 truncate">{r.detail}</p>}
                      </div>
                    </div>
                    {r.action && (
                      <button
                        type="button"
                        onClick={r.action.onClick}
                        disabled={r.action.busy}
                        className="inline-flex h-11 shrink-0 items-center rounded-[10px] px-3.5 text-[13.5px] font-semibold text-zinc-900 cursor-pointer whitespace-nowrap hover:brightness-95 disabled:opacity-50"
                        style={{ background: "rgba(24,24,27,.07)" }}
                      >
                        {r.action.label}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Payment: the ticket, what they paid, and the one thing the host
              can do about the money (or why not). Refund used to sit on the
              row; it lives here so the list stays a list. */}
          {/* Tickets: a buyer with several, one line each, each refunded on
              its own (only confirmed tickets are listed, so each may refund). */}
          {orderTickets && orderTickets.length > 1 ? (
            <div className="px-5 pt-6" data-testid="attendee-tickets">
              <p className="text-[12.5px] font-medium text-zinc-400 mb-3">{tx("tickets")}</p>
              <div className="rounded-xl border border-zinc-200 divide-y divide-zinc-100">
                {orderTickets.map((t) => (
                  <div key={t.id} data-testid="order-ticket" data-current={t.current || undefined}>
                    <div className="px-4 pt-3 pb-1">
                      <p className="text-sm font-medium text-zinc-900">{t.ticket || tx("ticket")}</p>
                      <p className="text-[13px] text-zinc-500 tabular-nums">
                        {t.who}{t.payment.paid ? ` · ${t.payment.paid}` : ""}
                      </p>
                    </div>
                    {t.payment.onRefund
                      ? <RefundLine payment={t.payment} tx={tx} onRefund={() => { handleClose(); t.payment.onRefund!(); }} />
                      : <div className="pb-2" />}
                  </div>
                ))}
                {orderRefund?.onRefund && (
                  <div className="flex items-center justify-between gap-4 px-4 py-3 bg-zinc-50" data-testid="order-refund">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-zinc-900">{orderRefund.title}</p>
                      <p className="text-[12.5px] text-zinc-500 mt-0.5">{orderRefund.note}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => { handleClose(); orderRefund.onRefund!(); }}
                      className="inline-flex h-11 shrink-0 items-center gap-2 rounded-[10px] px-4 text-[13.5px] font-semibold text-zinc-900 cursor-pointer whitespace-nowrap hover:brightness-95"
                      style={{ background: "rgba(24,24,27,.07)" }}
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
                      </svg>
                      {orderRefund.action}
                    </button>
                  </div>
                )}
              </div>
              {orderRefund && !orderRefund.onRefund && (
                <p className="mt-3 text-[12.5px] text-zinc-500 leading-relaxed" data-testid="order-refund-none">{orderRefund.note}</p>
              )}
            </div>
          ) : (attendee.tier?.name || payment?.paid) && (
            <div className="px-5 pt-6" data-testid="attendee-payment">
              <p className="text-[12.5px] font-medium text-zinc-400 mb-3">{tx("payment")}</p>
              <div className="rounded-xl border border-zinc-200 divide-y divide-zinc-100">
                {attendee.tier?.name && (
                  <InfoRow label={tx("ticket")}>
                    <span className="text-sm font-medium text-zinc-900">{attendee.tier.name}</span>
                  </InfoRow>
                )}
                {payment?.paid && (
                  <InfoRow label={tx("paid")}>
                    <span className="text-sm font-medium text-zinc-900 tabular-nums">{payment.paid}</span>
                    {payment.paidOn && <span className="text-[13px] text-zinc-400"> · {formatShortDate(payment.paidOn)}</span>}
                  </InfoRow>
                )}
                {payment && status === "APPROVED" && payment.onRefund && (
                  <RefundLine payment={payment} tx={tx} onRefund={() => { handleClose(); payment.onRefund!(); }} />
                )}
              </div>
            </div>
          )}

          {/* Internal note — host-only, captured when a host manually added
              this attendee. Only reaches the drawer for host viewers (gated
              server-side in normalizeAttendees). */}
          {attendee.internalNote && (
            <div className="px-5 pt-6">
              <p className="text-[12.5px] font-medium text-zinc-400 mb-3">{tx("internalNote")}</p>
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3">
                <p className="text-sm text-zinc-800 whitespace-pre-wrap break-words">{attendee.internalNote}</p>
                <p className="text-[11px] text-zinc-400 mt-2">{tx("internalNoteHint")}</p>
              </div>
            </div>
          )}

          {/* Form answers */}
          {hasAnswers && (
            <div className="px-5 pt-6 pb-6">
              <p className="text-[12.5px] font-medium text-zinc-400 mb-3">{tx("formAnswers")}</p>
              <div className="rounded-xl border border-zinc-200 divide-y divide-zinc-100">
                {fields.map((f) => {
                  const v = answers[f.id];
                  return (
                    <div key={f.id} className="px-4 py-3">
                      <p className="text-[11px] text-zinc-500 mb-1">{f.label || f.id}</p>
                      <FormAnswerValue field={f} value={v} />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {!hasAnswers && (
            <div className="px-5 pt-6 pb-6">
              <p className="text-[12px] text-zinc-400 text-center py-6">
                {attendee.type === "guest" || attendee.formAnswers === null
                  ? tx("noFormAnswersDirect")
                  : tx("noFormAnswers")}
              </p>
            </div>
          )}
        </div>

        {/* Footer actions. Renders only when the consumer enabled the
            promote-to-host affordance (admin / community-app gate on
            isCreator + paid + APPROVED + not-already-a-host + isPaid). */}
        {/* Take back a place a host gave by mistake (add-vs-gift.md phase 5).
            Asked once, in place: the person gets a short email. */}
        {canRemove && onRemove && (
          <div className="border-t border-zinc-100 px-5 py-4 shrink-0">
            {confirmRemove ? (
              <div className="space-y-3">
                <p className="text-[13px] text-zinc-900 font-medium">{tx("removeConfirm", { name: attendee.name || attendee.email || tx("unknown") })}</p>
                <p className="text-[12px] text-zinc-500">{tx("removeConfirmBody")}</p>
                <div className="flex gap-2">
                  <button
                    onClick={async () => {
                      setBusy(true);
                      const ok = await onRemove(attendee);
                      setBusy(false);
                      if (ok) handleClose();
                    }}
                    disabled={busy}
                    className="flex-1 px-4 py-2.5 text-[13px] font-medium bg-red-600 text-white rounded-lg hover:bg-red-700 cursor-pointer disabled:opacity-50"
                  >
                    {tx("removeYes")}
                  </button>
                  <button onClick={() => setConfirmRemove(false)} className="flex-1 px-4 py-2.5 text-[13px] rounded-lg cursor-pointer bg-zinc-100 text-zinc-900 hover:bg-zinc-200">
                    {tx("keepPlace")}
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setConfirmRemove(true)}
                className="w-full px-4 py-2.5 text-[13px] rounded-lg cursor-pointer bg-zinc-100 text-zinc-900 hover:bg-zinc-200"
              >
                {tx("removePlace")}
              </button>
            )}
          </div>
        )}

        {canPromoteToHost && onPromoteToHost && (
          <div className="border-t border-zinc-100 px-5 py-4 shrink-0">
            <button
              onClick={() => {
                onPromoteToHost(attendee);
                handleClose();
              }}
              className="w-full px-4 py-2.5 text-[13px] font-medium bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 cursor-pointer flex items-center justify-center gap-2"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 15a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z"/><path d="M20 21a8 8 0 1 0-16 0"/><path d="m17 8 2 2 4-4"/></svg>
              {tx("promoteToHost")}
            </button>
            <p className="text-[11px] text-zinc-400 text-center mt-2">
              {tx("promoteHint")}
            </p>
          </div>
        )}
      </div>
    </>
  );
}

/**
 * The last line of Payment. Refund closes the drawer and opens the refund
 * window the consumer owns, the same hand-off as Promote to host, so the window
 * opens exactly as it always has.
 */
function RefundLine({ payment, tx, onRefund }: { payment: AttendeePayment; tx: ReturnType<typeof useEventT>; onRefund: () => void }) {
  const muted = { background: "rgba(24,24,27,.07)" };
  if (payment.refund === "refund" || payment.refund === "refund-extended") {
    return (
      <div className="flex items-center justify-between gap-4 px-4 py-3" data-refund={payment.refund}>
        <span className="text-[13px] text-zinc-500 leading-snug">
          {payment.refund === "refund" ? tx("refundInWindow") : tx("refundExtended")}
        </span>
        <button
          type="button"
          onClick={onRefund}
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-[10px] px-4 text-[13.5px] font-semibold text-zinc-900 cursor-pointer whitespace-nowrap hover:brightness-95"
          style={muted}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
          </svg>
          {payment.refundAmount ? tx("refundAmount", { amount: payment.refundAmount }) : tx("refund")}
        </button>
      </div>
    );
  }
  if (payment.refund === "closed") {
    return (
      <div className="flex items-start gap-2.5 px-4 py-3.5" data-refund="closed">
        <svg className="mt-px shrink-0 text-zinc-400" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" />
        </svg>
        <div>
          <p className="text-[13.5px] font-medium text-zinc-900">{tx("refundClosed")}</p>
          <p className="text-[12.5px] text-zinc-500 mt-0.5 leading-relaxed">{tx("refundClosedBody")}</p>
        </div>
      </div>
    );
  }
  if (payment.refund === "paid-out") {
    return (
      <div className="flex items-start justify-between gap-3 px-4 py-3.5" data-refund="paid-out">
        <div className="min-w-0">
          <p className="text-[13.5px] font-medium text-zinc-900">{tx("paidOut")}</p>
          <p className="text-[12.5px] text-zinc-500 mt-0.5 leading-relaxed">{tx("paidOutBody")}</p>
        </div>
        <a
          href={STRIPE_PAYMENTS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-[10px] px-3.5 text-[13.5px] font-semibold text-zinc-900 whitespace-nowrap hover:brightness-95"
          style={muted}
        >
          {tx("openStripe")}
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="M7 17 17 7" /><path d="M7 7h10v10" /></svg>
        </a>
      </div>
    );
  }
  return null;
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-2.5">
      <span className="text-[11px] text-zinc-500 shrink-0">{label}</span>
      <div className="text-right min-w-0 flex-1">{children}</div>
    </div>
  );
}

function FormAnswerValue({ field, value }: { field: FormField; value: unknown }) {
  if (value == null || value === "") {
    return <p className="text-sm text-zinc-400">-</p>;
  }

  switch (field.type) {
    case "EMAIL": {
      const v = String(value);
      return (
        <a href={`mailto:${v}`} className="text-sm text-blue-600 hover:underline break-all">
          {v}
        </a>
      );
    }
    case "PHONE": {
      const v = String(value);
      const cleaned = v.replace(/[^\d+]/g, "");
      return (
        <a href={`tel:${cleaned}`} className="text-sm text-blue-600 hover:underline">
          {v}
        </a>
      );
    }
    case "URL": {
      const v = String(value);
      return (
        <a href={v} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-600 hover:underline break-all">
          {v}
        </a>
      );
    }
    // SINGLE_CHOICE / MULTIPLE_CHOICE are what the form builder writes; the
    // RADIO / CHECKBOXES names predate it. Without them a host saw the raw
    // option id ("opt-1") instead of the answer.
    case "DROPDOWN":
    case "SINGLE_CHOICE":
    case "RADIO": {
      const opt = (field.options || []).find((o) => o.id === value);
      return <p className="text-sm text-zinc-800">{opt?.label || String(value)}</p>;
    }
    case "MULTIPLE_CHOICE":
    case "CHECKBOXES": {
      if (!Array.isArray(value)) return <p className="text-sm text-zinc-800">{String(value)}</p>;
      const labels = (value as string[]).map(
        (id) => (field.options || []).find((o) => o.id === id)?.label || id,
      );
      return (
        <div className="flex flex-wrap gap-1">
          {labels.map((l, i) => (
            <span key={i} className="text-[11px] font-medium text-zinc-700 bg-zinc-100 px-2 py-0.5 rounded">
              {l}
            </span>
          ))}
        </div>
      );
    }
    case "LONG_TEXT": {
      return <p className="text-sm text-zinc-800 whitespace-pre-wrap leading-relaxed">{String(value)}</p>;
    }
    default:
      return <p className="text-sm text-zinc-800 break-words">{String(value)}</p>;
  }
}

// Pick the first PHONE field's value out of form answers, for the contact card.
function pickPhone(formAnswers: Attendee["formAnswers"]): string | null {
  if (!formAnswers) return null;
  const phoneField = formAnswers.fields.find((f) => f.type === "PHONE");
  if (!phoneField) return null;
  const v = formAnswers.answer[phoneField.id];
  return typeof v === "string" && v.trim() ? v : null;
}

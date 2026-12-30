"use client";

import { useEventT } from "../create-wizard/i18n";
import { ActionDialog, DialogButton, DialogButtons, DialogNote, DialogSection } from "./ActionDialog";
import { activeListings } from "./listingRows";
import { ActionIcon } from "../page/sections/actionTones";

interface Props {
  event: any;
  isPaid: boolean;
  attendeeCount: number;
  /**
   * The event has ended. Deleting it is then NOT a cancellation: the backend
   * sends no "event cancelled" email and runs no refunds (it happened, and an
   * ended event with paid sales cannot be deleted at all). So the line that
   * promises those is left out. Default false.
   */
  isPast?: boolean;
  /**
   * Somebody has PAID (EventActionsBar's hasPaidSales). The backend refuses
   * the delete (409): hard-deleting would orphan sales, payouts and invoices.
   * The dialog then explains that instead of offering a button that fails.
   * Default false, so a consumer that does not pass it is unchanged.
   */
  hasPaidSales?: boolean;
  /** Tickets sold: one `sales` row per ticket (a ticket order is one sale per place). */
  salesCount?: number;
  /**
   * Offered when the viewer may cancel the event and it has not started:
   * cancelling keeps the event's records (sales, payouts, invoices), refunds
   * and tells everyone, and can be reopened. It is the way to call off an
   * event that has sales, which Delete refuses.
   */
  onCancelInstead?: () => void;
  onClose: () => void;
  onConfirm: () => void;
}

const LOCK = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
);
/* Cancel event's glyph (actionTones): a circle struck through. */
const CANCEL = <ActionIcon tone="cancel" size={16} />;
const REFUND = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="1 4 1 10 7 10" /><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" /></svg>
);

export function DeleteModal({
  event, isPaid, attendeeCount, isPast = false, hasPaidSales = false, salesCount, onCancelInstead, onClose, onConfirm,
}: Props) {
  const t = useEventT("eventsUi.manageUi.deleteModal");
  const tc = useEventT("eventsUi.manageUi.overviewCommon");
  const listings = activeListings(event);
  const name = event?.name ?? "";

  if (hasPaidSales) {
    return (
      <ActionDialog
        tone="delete"
        title={t("blockedTitle")}
        subtitle={t("blockedSubtitle", { name })}
        onClose={onClose}
        footer={
          <DialogButtons>
            <DialogButton onClick={onClose}>{tc("close")}</DialogButton>
            {onCancelInstead ? (
              <DialogButton variant="warn" onClick={onCancelInstead}>{t("cancelInstead")}</DialogButton>
            ) : null}
          </DialogButtons>
        }
      >
        <DialogNote
          tone="red"
          icon={LOCK}
          title={typeof salesCount === "number" && salesCount > 0 ? t("salesCount", { count: salesCount }) : t("hasSales")}
        >
          {t("blockedBody")}
        </DialogNote>
        <DialogSection label={t("insteadLabel")}>
          {onCancelInstead ? (
            <button type="button" className="emui-opt" onClick={onCancelInstead}>
              <span className="emui-av" aria-hidden="true" style={{ background: "var(--mg-warn-wash,#fdf0dc)", color: "var(--mg-warn,#b45309)" }}>{CANCEL}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14.5px] font-semibold">{t("insteadCancelTitle")}</span>
                <span className="block text-[13px] leading-snug text-zinc-600">{t("insteadCancelBody")}</span>
              </span>
            </button>
          ) : null}
          <div className="emui-opt" style={{ cursor: "default" }}>
            <span className="emui-av" aria-hidden="true">{REFUND}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14.5px] font-semibold">{t("insteadRefundTitle")}</span>
              <span className="block text-[13px] leading-snug text-zinc-600">{t("insteadRefundBody")}</span>
            </span>
          </div>
        </DialogSection>
      </ActionDialog>
    );
  }

  const lines: { key: string; strong: string; rest: string }[] = [
    { key: "event", strong: t("goneEventStrong"), rest: t("goneEventRest") },
  ];
  if (listings.length > 0) {
    lines.push({
      key: "listings",
      strong: t("goneListingsStrong", { count: listings.length }),
      rest: t("goneListingsRest", { names: listings.map((l) => l.name).join(", ") }),
    });
  }
  if (!isPast && attendeeCount > 0) {
    lines.push({
      key: "people",
      strong: t("gonePeopleStrong", { count: attendeeCount }),
      rest: isPaid ? t("gonePeopleRestPaid") : t("gonePeopleRest"),
    });
  }

  return (
    <ActionDialog
      tone="delete"
      title={t("title")}
      subtitle={t("permanentSubtitle")}
      onClose={onClose}
      footer={
        <DialogButtons>
          <DialogButton onClick={onClose}>{tc("cancel")}</DialogButton>
          <DialogButton variant="danger" onClick={onConfirm}>{t("confirm")}</DialogButton>
        </DialogButtons>
      }
    >
      <DialogSection label={t("goneLabel")}>
        <ul className="m-0 flex list-none flex-col gap-3 p-0 text-[14px] leading-relaxed">
          {lines.map((l) => (
            <li key={l.key} className="flex items-start gap-3">
              <span aria-hidden="true" className="mt-[7px] h-2 w-2 flex-none rounded-full bg-[#b42318]" />
              <span><b className="font-semibold">{l.strong}</b> {l.rest}</span>
            </li>
          ))}
        </ul>
      </DialogSection>
      {onCancelInstead && !isPast ? (
        <DialogNote tone="amber" icon={CANCEL} title={t("onlyCallOffTitle")}>
          <button type="button" onClick={onCancelInstead} className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-[color:var(--mg-warn,#7c3a06)] underline">
            {t("cancelInstead")}
          </button>{" "}
          {t("onlyCallOffBody")}
        </DialogNote>
      ) : null}
    </ActionDialog>
  );
}

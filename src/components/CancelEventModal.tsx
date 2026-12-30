"use client";

import { useState } from "react";
import * as React from "react";
import { ActionDialog, DialogButton, DialogButtons, DialogNote, DialogSection } from "./ActionDialog";
import { activeListings, ListingRows } from "./listingRows";
import { useEventManagementConfig, useEventManageClient } from "../config";
import { useEventT } from "../create-wizard/i18n";

interface Props {
  event: any;
  communityTag: string;
  /** The event is already cancelled: the dialog offers Reopen. */
  isCancelled: boolean;
  isPaid: boolean;
  attendeeCount: number;
  onClose: () => void;
  onDone: () => void;
  showToast: (msg: string) => void;
}

/**
 * Cancel event and Reopen event (T-517), which replaced Publish/Unpublish.
 *
 * Cancelling (EventLifecycleService.cancelEvent): every listing stops selling,
 * every payment not yet paid out is refunded (the host bears the payment fee,
 * HOST_CANCELLATION), everyone is emailed and removed, and the event is marked
 * cancelled so no route can give anyone a place until it is reopened.
 *
 * Reopening lifts the cancelled state ONLY. Nobody gets their place back or is
 * charged again, and the listings stay paused: the host resumes each one from
 * the Communities tab. The copy says both, because a host who expects Reopen to
 * undo the cancel would otherwise think it failed.
 *
 * Pausing sales without cancelling is a different action: Pause listings, on
 * the Communities tab.
 */
export function CancelEventModal({ event, communityTag, isCancelled, isPaid, attendeeCount, onClose, onDone, showToast }: Props) {
  const { authHeaders } = useEventManagementConfig();
  const client = useEventManageClient();
  const [saving, setSaving] = useState(false);
  const t = useEventT("eventsUi.manageUi.cancelEventModal");

  async function execute() {
    const failed = isCancelled ? t("failedToReopen") : t("failedToCancel");
    setSaving(true);
    try {
      const res = await client.fetch(isCancelled ? "event.reopen" : "event.cancel", { communityTag, eventId: event.id }, {
        method: "POST",
        headers: authHeaders(),
      });
      if (res.ok) {
        showToast(isCancelled ? t("reopened") : t("cancelled"));
        onDone();
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(typeof err?.error === "string" && err.error ? err.error : failed);
      }
    } catch {
      showToast(failed);
    } finally {
      setSaving(false);
    }
  }

  if (isCancelled) {
    return (
      <ActionDialog
        tone="reopen"
        title={t("reopenTitle")}
        subtitle={t("reopenSubtitle")}
        onClose={onClose}
        footer={
          <DialogButtons>
            <DialogButton onClick={onClose}>{t("keep")}</DialogButton>
            <DialogButton variant="primary" onClick={execute} disabled={saving}>
              {saving ? t("reopening") : t("confirmReopen")}
            </DialogButton>
          </DialogButtons>
        }
      >
        <DialogNote tone="neutral" icon={PEOPLE} title={t("reopenNobodyBack")}>
          {t("reopenListings")}
        </DialogNote>
      </ActionDialog>
    );
  }

  const listings = activeListings(event);
  const fromLuma = event?.originPlatform === "LUMA";
  // Born here and copied to Luma: Cancel cancels that copy too.
  const lumaCopy = event?.lumaCopy === true;
  const ownCount = cobuntuPlaces(event, attendeeCount);

  return (
    <ActionDialog
      tone="cancel"
      title={t("cancelTitle")}
      subtitle={t("cancelSubtitle")}
      onClose={onClose}
      footer={
        <DialogButtons>
          <DialogButton onClick={onClose}>{t("keep")}</DialogButton>
          <DialogButton variant="warn" onClick={execute} disabled={saving}>
            {saving ? t("cancelling") : t("confirmCancel")}
          </DialogButton>
        </DialogButtons>
      }
    >
      {listings.length > 0 ? (
        <DialogSection label={t("listingsLabel", { count: listings.length })}>
          <ListingRows
            listings={listings}
            ownerLabel={t("ownerLabel")}
            pill={{ text: t("pausedPill"), bg: "var(--mg-warn-wash,#fdf0dc)", fg: "var(--mg-warn,#7c3a06)" }}
          />
        </DialogSection>
      ) : null}
      <div className={listings.length > 0 ? "mt-4" : undefined}>
        {ownCount > 0 ? (
          <DialogNote tone="red" icon={PEOPLE} title={t("peopleRemoved", { count: ownCount })}>
            {t("peopleRemovedBody")}
          </DialogNote>
        ) : null}
        {isPaid ? (
          <DialogNote tone="amber" icon={TICKET} title={t("autoRefundsTitle")}>
            {t("autoRefundsBody")}
          </DialogNote>
        ) : null}
        {fromLuma ? (
          <DialogNote tone="amber" icon={LINK} title={t("lumaTitle")}>
            {t("lumaBody")}
          </DialogNote>
        ) : lumaCopy ? (
          <DialogNote tone="amber" icon={LINK} title={t("lumaCopyTitle")}>
            {t("lumaCopyBody")}
          </DialogNote>
        ) : null}
        <DialogNote tone="neutral" icon={UNDO} title={t("reopenLater")} />
      </div>
    </ActionDialog>
  );
}

/**
 * The places Cancel removes: those booked on Cobuntu. A place Luma's guest
 * list made (importedFrom, no Cobuntu sale) is left to Luma, which tells its
 * own guests. Counted like the header (APPROVED only); without the list, the
 * caller's count.
 */
export function cobuntuPlaces(event: any, fallback: number): number {
  if (!Array.isArray(event?.attendees)) return fallback;
  return event.attendees.filter((a: any) => a?.status === "APPROVED" && !(a?.importedFrom && !a?.saleId)).length;
}

const svg = (children: React.ReactNode) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);
const PEOPLE = svg(<><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /></>);
const TICKET = svg(<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />);
const LINK = svg(<><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></>);
const UNDO = svg(<><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><polyline points="3 3 3 8 8 8" /></>);

"use client";

import { useState } from "react";
import * as React from "react";
import { ActionDialog, DialogButton, DialogButtons, DialogNote, DialogSection } from "./ActionDialog";
import { ListingRows, type ListingRow } from "./listingRows";
import { useEventManagementConfig, useEventManageClient } from "../config";
import { useEventT } from "../create-wizard/i18n";

interface Props {
  eventId: string;
  /** The community whose page this is (the partner client's base needs it). */
  communityTag: string;
  /** The listings on sale now: the ones this pauses. */
  listings: ListingRow[];
  onClose: () => void;
  /** After the call, with how many were paused and how many could not be. */
  onDone: (result: { paused: number; failed: number }) => void;
  showToast: (msg: string) => void;
}

/**
 * Pause listings (T-517): stops sales in every community that sells the event,
 * after this confirmation.
 *
 * A plain pause (POST /event-listings/event/:id/pause-all, each listing through
 * the seller's own pause): nobody is removed, refunded or told. There is no
 * "Resume all" on purpose; each listing is resumed from its own page. Calling
 * the event off is Cancel event, a quick action.
 */
export function PauseListingsModal({ eventId, communityTag, listings, onClose, onDone, showToast }: Props) {
  const client = useEventManageClient();
  const { apiBaseUrl, authHeaders } = useEventManagementConfig();
  const [saving, setSaving] = useState(false);
  const t = useEventT("eventsUi.manageUi.pauseListings");
  const tc = useEventT("eventsUi.manageUi.overviewCommon");

  async function execute() {
    setSaving(true);
    try {
      const res = await client.fetch("listing.pauseAll", { communityTag, eventId }, {
        method: "POST",
        headers: authHeaders(),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(typeof body?.error === "string" && body.error ? body.error : t("failed"));
        return;
      }
      const paused = Array.isArray(body?.paused) ? body.paused.length : 0;
      const failed = Array.isArray(body?.failed) ? body.failed.length : 0;
      showToast(failed > 0 ? t("partial", { paused, failed }) : t("done", { count: paused }));
      onDone({ paused, failed });
    } catch {
      showToast(t("failed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ActionDialog
      tone="pause"
      title={t("title")}
      subtitle={t("subtitle")}
      onClose={onClose}
      footer={
        <DialogButtons>
          <DialogButton onClick={onClose}>{tc("cancel")}</DialogButton>
          <DialogButton variant="warn" onClick={execute} disabled={saving || listings.length === 0}>
            {saving ? t("pausing") : t("confirm")}
          </DialogButton>
        </DialogButtons>
      }
    >
      {listings.length > 0 ? (
        <DialogSection label={t("listingsLabel", { count: listings.length })}>
          <ListingRows listings={listings} ownerLabel={t("ownerLabel")} pill={{ text: t("pausedPill"), bg: "var(--mg-warn-wash,#fdf0dc)", fg: "var(--mg-warn,#7c3a06)" }} />
        </DialogSection>
      ) : null}
      <div className={listings.length > 0 ? "mt-4" : undefined}>
        <DialogNote tone="green" icon={PEOPLE} title={t("keepsPlaces")}>
          {t("keepsPlacesBody")}
        </DialogNote>
        <DialogNote tone="neutral" icon={PLAY} title={t("resumeOneByOne")} />
      </div>
    </ActionDialog>
  );
}

const svg = (children: React.ReactNode) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);
const PEOPLE = svg(<><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /></>);
const PLAY = svg(<polygon points="6 4 20 12 6 20 6 4" />);

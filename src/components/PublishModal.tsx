"use client";

import { useState } from "react";
import * as React from "react";
import { ActionDialog, DialogButton, DialogButtons, DialogNote, DialogSection } from "./ActionDialog";
import { activeListings, ListingRows } from "./listingRows";
import { useEventManagementConfig } from "../config";
import { missingRequirementLabel } from "../page/helpers";
import { useEventT } from "../create-wizard/i18n";

interface Props {
  event: any;
  communityTag: string;
  isPublished: boolean;
  isPaid: boolean;
  attendeeCount: number;
  missingRequirements: string[];
  onClose: () => void;
  onDone: () => void;
  showToast: (msg: string) => void;
}

export function PublishModal({ event, communityTag, isPublished, isPaid, attendeeCount, missingRequirements, onClose, onDone, showToast }: Props) {
  const { apiBaseUrl, authHeaders } = useEventManagementConfig();
  const [saving, setSaving] = useState(false);
  const t = useEventT("eventsUi.manageUi.publishModal");
  const tc = useEventT("eventsUi.manageUi.overviewCommon");

  async function execute() {
    const endpoint = isPublished ? "unpublish" : "publish";
    setSaving(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/communities/${communityTag}/events/${event.id}/${endpoint}`, {
        method: "POST",
        headers: authHeaders(),
      });
      if (res.ok) { showToast(isPublished ? t("unpublished") : t("published")); onDone(); }
      else {
        const err = await res.json().catch(() => ({}));
        // 2026-06-15: surface the BE's detailed validation list when
        // present. EventListingService throws ValidationError('Cannot
        // publish listing', [...validationErrors]) and the controller
        // exposes both `error` (main message) AND `validationErrors[]`
        // (the actionable detail). Pre-fix the toast only showed the
        // main message, so a host who hit "Event has no published
        // ticket tier — publish at least one tier before listing" saw
        // only "Cannot publish event" with no idea what to fix.
        const details: string[] = Array.isArray(err.validationErrors) ? err.validationErrors : [];
        const baseMsg = err.error || (isPublished ? t("failedToUnpublish") : t("failedToPublish"));
        showToast(details.length > 0 ? `${baseMsg}: ${details.join(" · ")}` : baseMsg);
      }
    } catch { showToast(isPublished ? t("failedToUnpublish") : t("failedToPublish")); }
    finally { setSaving(false); }
  }

  const listings = activeListings(event);

  if (isPublished) {
    /*
     * What unpublishing does TODAY (EventLifecycleService.unpublishEvent):
     * every ACTIVE listing goes to PAUSED, escrowed sales are refunded,
     * attendees get a cancellation email and are removed. So the copy says
     * exactly that. The redesign wants Unpublish to be a pause that keeps
     * people's places; that needs the backend to change first.
     */
    return (
      <ActionDialog
        tone="unpublish"
        title={t("unpublishTitle")}
        subtitle={t("unpublishSubtitle")}
        onClose={onClose}
        footer={
          <DialogButtons>
            <DialogButton onClick={onClose}>{tc("cancel")}</DialogButton>
            <DialogButton variant="warn" onClick={execute} disabled={saving}>
              {saving ? t("unpublishing") : t("unpublish")}
            </DialogButton>
          </DialogButtons>
        }
      >
        {listings.length > 0 ? (
          <DialogSection label={t("listingsLabel", { count: listings.length })}>
            <ListingRows
              listings={listings}
              ownerLabel={t("ownerLabel")}
              pill={{ text: t("pausedPill"), bg: "#fdf0dc", fg: "#7c3a06" }}
            />
          </DialogSection>
        ) : null}
        <div className={listings.length > 0 ? "mt-4" : undefined}>
          {attendeeCount > 0 ? (
            <DialogNote tone="red" icon={PEOPLE} title={t("peopleRemoved", { count: attendeeCount })}>
              {t("peopleRemovedBody")}
            </DialogNote>
          ) : null}
          {isPaid ? (
            <DialogNote tone="amber" icon={TICKET} title={t("autoRefundsTitle")}>
              {t("autoRefundsBody")}
            </DialogNote>
          ) : null}
          <DialogNote tone="neutral" icon={EYE_OFF} title={t("hiddenTitle")}>
            {t("hiddenEverywhere")}
          </DialogNote>
        </div>
      </ActionDialog>
    );
  }

  const blocked = missingRequirements.length > 0;
  return (
    <ActionDialog
      tone="publish"
      title={t("publishTitle")}
      onClose={onClose}
      footer={
        <DialogButtons>
          <DialogButton onClick={onClose}>{tc("cancel")}</DialogButton>
          <DialogButton variant="primary" onClick={execute} disabled={saving || blocked}>
            {saving ? t("publishing") : t("publish")}
          </DialogButton>
        </DialogButtons>
      }
    >
      {blocked ? (
        <DialogNote tone="red" icon={EYE_OFF} title={t("cannotPublishYet")}>
          {t("mustBefore", { requirements: missingRequirements.map(missingRequirementLabel).join(", ") })}
        </DialogNote>
      ) : (
        <DialogNote tone="green" icon={EYE} title={t("readyTitle")}>
          {t("readyBody")}
        </DialogNote>
      )}
    </ActionDialog>
  );
}

const svg = (children: React.ReactNode) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);
const PEOPLE = svg(<><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /></>);
const TICKET = svg(<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />);
const EYE = svg(<><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></>);
const EYE_OFF = svg(<><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-10-8-10-8a18.45 18.45 0 0 1 5.06-5.94" /><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19" /><line x1="1" y1="1" x2="23" y2="23" /></>);

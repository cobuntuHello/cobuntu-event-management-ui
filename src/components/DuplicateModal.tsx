"use client";

import { useState } from "react";
import { ActionDialog, DialogButton, DialogButtons, DialogSection } from "./ActionDialog";
import { useEventManagementConfig, useEventManageClient } from "../config";
import { useEventT } from "../create-wizard/i18n";

export interface DuplicateModalProps {
  event: any;
  communityTag: string;
  onClose: () => void;
  showToast: (msg: string) => void;
  /**
   * Called when the duplicate succeeds. Receives the new event from the
   * backend's response (typically `{ event: { id, slug }, ... }`). The
   * consumer navigates to its preferred URL — admin uses
   * `/${communityTag}/events/${newId}`; community-app uses
   * `/events/${newSlug}/manage`. The component does NOT navigate itself.
   */
  onDuplicated?: (newEvent: { id?: string; slug?: string }) => void;
}

export function DuplicateModal({ event, communityTag, onClose, showToast, onDuplicated }: DuplicateModalProps) {
  const client = useEventManageClient();
  const { apiBaseUrl, authHeaders } = useEventManagementConfig();
  const [saving, setSaving] = useState(false);
  const t = useEventT("eventsUi.manageUi.duplicateModal");
  const tc = useEventT("eventsUi.manageUi.overviewCommon");

  async function execute() {
    setSaving(true);
    try {
      const res = await client.fetch("event.duplicate", { communityTag, eventId: event.id }, {
        method: "POST",
        headers: authHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        const newEvent = {
          id: data.event?.id || data.id,
          slug: data.event?.slug || data.slug,
        };
        if (newEvent.id || newEvent.slug) {
          showToast(t("duplicated"));
          onDuplicated?.(newEvent);
        }
      } else {
        showToast(t("failed"));
      }
    } catch {
      showToast(t("failed"));
    } finally {
      setSaving(false);
    }
  }

  const steps = [t("nextDates"), t("nextListings"), t("nextPublish")];
  return (
    <ActionDialog
      tone="duplicate"
      title={t("title")}
      subtitle={t("body", { name: event.name })}
      onClose={onClose}
      footer={
        <DialogButtons>
          <DialogButton onClick={onClose}>{tc("cancel")}</DialogButton>
          <DialogButton variant="primary" onClick={execute} disabled={saving}>
            {saving ? t("duplicating") : t("duplicate")}
          </DialogButton>
        </DialogButtons>
      }
    >
      <DialogSection label={t("nextHeading")}>
        <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
          {steps.map((step, i) => (
            <li key={step} className="flex items-center gap-3 text-[14px]">
              <span
                aria-hidden="true"
                className="flex h-7 w-7 flex-none items-center justify-center rounded-[9px] text-[13px] font-bold"
                style={{ background: "var(--mg-info-wash,#e0f2f6)", color: "var(--mg-info,#0a5468)" }}
              >
                {i + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </DialogSection>
    </ActionDialog>
  );
}

"use client";

import { useState } from "react";
import { ActionDialog, DialogButton, DialogButtons, DialogNote, DialogSection } from "./ActionDialog";
import { useEventManagementConfig, useEventManageClient } from "../config";
import { useEventT } from "../create-wizard/i18n";

/**
 * Soft threshold above which a large open chat gets noisy — we nudge the host
 * toward announce-only (and pre-select it). The hard cap (~5k) lives on the
 * backend (conversations.maxMembers for event chats). See
 * docs/features/event-group-chat.md "cap strategy".
 */
const SOFT_THRESHOLD = 500;

export interface CreateGroupChatModalProps {
  event: { id: string; name?: string };
  communityTag: string;
  onClose: () => void;
  showToast: (msg: string) => void;
  /**
   * Current approved-attendee count, if known. When it already exceeds the
   * soft threshold we pre-select announce-only and warn — a 1,000-person open
   * chat is chaos. Optional: omit to default to an open chat.
   */
  attendeeCount?: number;
  /**
   * Called when the chat is created (or already existed — the backend is
   * idempotent on eventId). Receives the conversation id so the consumer can
   * deep-link to it. The component does NOT navigate itself.
   */
  onCreated?: (result: { conversationId?: string; created?: boolean }) => void;
}

/**
 * Host-only "Create Group Chat" modal. Creates one GROUP conversation per event
 * (named after it); everyone who joins the event is auto-added by the backend.
 * The only choice here is the posting policy — open (everyone posts) vs
 * announce-only (hosts post, attendees read). Idempotent: re-creating returns
 * the existing chat.
 */
export function CreateGroupChatModal({
  event, communityTag, onClose, showToast, attendeeCount, onCreated,
}: CreateGroupChatModalProps) {
  const client = useEventManageClient();
  const { apiBaseUrl, authHeaders } = useEventManagementConfig();
  const isLarge = typeof attendeeCount === "number" && attendeeCount >= SOFT_THRESHOLD;
  // Large events default to announce-only — the host can still flip it.
  const [announceOnly, setAnnounceOnly] = useState(isLarge);
  const [saving, setSaving] = useState(false);
  const t = useEventT("eventsUi.manageUi.createGroupChatModal");
  const tc = useEventT("eventsUi.manageUi.overviewCommon");

  async function execute() {
    setSaving(true);
    try {
      const res = await client.fetch("event.createGroupChat", { communityTag, eventId: event.id },
        {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({ announceOnly }),
        },
      );
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        showToast(data.created === false ? t("opened") : t("created"));
        onCreated?.({ conversationId: data.conversationId, created: data.created });
      } else {
        showToast(t("failed"));
      }
    } catch {
      showToast(t("failed"));
    } finally {
      setSaving(false);
    }
  }

  const option = (on: boolean, title: string, body: string, pick: () => void) => (
    <button type="button" role="radio" aria-checked={on} className="emui-opt" onClick={pick}>
      <span className="emui-dot" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-[14.5px] font-semibold">{title}</span>
        <span className="block text-[13px] leading-snug text-zinc-600">{body}</span>
      </span>
    </button>
  );
  return (
    <ActionDialog
      tone="chat"
      title={t("title")}
      subtitle={t("body", { name: event.name || t("thisEvent") })}
      onClose={onClose}
      footer={
        <DialogButtons>
          <DialogButton onClick={onClose}>{tc("cancel")}</DialogButton>
          <DialogButton variant="primary" onClick={execute} disabled={saving}>
            {saving ? t("creating") : t("title")}
          </DialogButton>
        </DialogButtons>
      }
    >
      <DialogSection label={t("whoCanPost")}>
        <div role="radiogroup" aria-label={t("whoCanPost")}>
          {option(!announceOnly, t("openTitle"), t("openBody"), () => setAnnounceOnly(false))}
          {option(announceOnly, t("announceTitle"), t("announceBody"), () => setAnnounceOnly(true))}
        </div>
      </DialogSection>
      {isLarge && (
        <div className="mt-4">
          <DialogNote
            tone="green"
            icon={
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
            }
            title={t("largeTitle", { count: attendeeCount?.toLocaleString() ?? "" })}
          >
            {t("largeNotice", { count: attendeeCount?.toLocaleString() ?? "" })}
          </DialogNote>
        </div>
      )}
    </ActionDialog>
  );
}

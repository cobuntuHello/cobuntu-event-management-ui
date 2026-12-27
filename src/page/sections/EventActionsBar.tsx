"use client";

/**
 * The event's quick actions: share, settings, duplicate, group chat, private
 * hire, add-ons, cancel (or reopen), delete. They sit ABOVE the tabs so they are one tap
 * away on every tab, not only Details.
 *
 * This owns everything those actions open (their modals and the settings
 * drawer), so DetailsView keeps only the edit rows' own modals. Read-only
 * viewers still share and duplicate: neither changes THIS event, and
 * duplicating last edition is the main thing a host does with an ended one.
 */

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  ShareModal,
  PrivateHireModal,
  EventAddonsModal,
  CancelEventModal,
  DeleteModal,
  DuplicateModal,
  SettingsDrawer,
  CreateGroupChatModal,
  EventChatCapacityNotice,
} from "@cobuntu/event-management-ui";
import { getEventStatus, placesHeld, apiBase, authHeaders } from "../helpers";
import { useEventManagementConfig, useEventManageClient } from "../../config";
import { useCan, useCanDelete, useCanEdit } from "../../lib/manageAccess";
import { OverviewActionCards } from "./OverviewActionCards";
import type { RenderShareQr } from "../../components/ShareModal";

/** The window event a host's Overview dispatches to ask this bar to do something. */
export const MANAGE_ACTION_EVENT = "cobuntu:manage-action";

type ActionModal = "share" | "cancel" | "reopen" | "delete" | "duplicate" | "groupChat" | "privateHire" | "eventAddons" | null;

interface GroupChatState {
  conversationId: string | null;
  announceOnly: boolean;
  memberCount: number;
  maxMembers: number;
}

/**
 * Has anyone actually PAID? Delete locks on this, because hard-deleting an
 * event with sales orphans payouts, invoices and disputes (the host cancels and
 * refunds first).
 *
 * The backend's real count wins. The old rule was "priced event AND any
 * attendee", a guess that locked an event with seven free invitees and no sales
 * at all. When the count is not there (an older backend) the guess stays, so a
 * paid event is never left deletable by mistake.
 */
export function hasPaidSales(event: any, status: { isPaid: boolean; attendeeCount: number }): boolean {
  const sales = event?._count?.sales;
  if (typeof sales === "number") return sales > 0;
  return !!status.isPaid && status.attendeeCount > 0;
}

interface Props {
  event: any;
  communityTag: string;
  isPublished: boolean;
  onUpdate: () => void;
  onDelete: () => void;
  showToast: (msg: string) => void;
  /** The Share modal's QR code row (EventManagePage's `renderShareQr`). */
  renderShareQr?: RenderShareQr;
  /**
   * The event's group chat (tile, capacity notice, create window). Default
   * true. False for a site without the app's chats: nothing is fetched or
   * drawn, so a viewer who may not read the chat never waits on it.
   */
  groupChat?: boolean;
  /**
   * Cancel event / Reopen and Delete. Default true. EventManagePage passes
   * false for a community leader on a member's event listed on their
   * community: the "Listed on" row carries that leader's actions instead.
   */
  ownerActions?: boolean;
}

export function EventActionsBar({ event, communityTag, isPublished, onUpdate, onDelete, showToast, renderShareQr, groupChat: chatOn = true, ownerActions = true }: Props) {
  const client = useEventManageClient();
  const router = useRouter();
  const canEdit = useCanEdit();
  /*
   * Item roles: each action answers to its own capability (the backend's
   * gates): Settings and Duplicate 'details', a new group chat 'guests',
   * cancelling and reopening, private hire and add-ons 'publish', Delete 'owner'. Share
   * changes nothing and is always open.
   */
  const canDetails = useCan("details");
  const canPublish = useCan("publish");
  const canGuests = useCan("guests");
  // Not useCan("owner"): Delete is the one write an ENDED event still allows
  // its owner (useCanDelete). The backend refuses it if the event had paid sales.
  const canDelete = useCanDelete();
  const [modal, setModalState] = useState<ActionModal>(null);
  const [drawerOpen, setDrawerOpenState] = useState(false);

  const allowedModal = (v: ActionModal): boolean => {
    switch (v) {
      case null:
      case "share": return true;
      case "duplicate": return canDetails;
      case "groupChat": return canGuests;
      case "delete": return canDelete;
      case "cancel":
      case "reopen":
      case "privateHire":
      case "eventAddons": return canPublish;
      default: return canEdit;
    }
  };
  const setModal = (v: ActionModal) => {
    if (!allowedModal(v)) return;
    setModalState(v);
  };
  const setDrawerOpen = (v: boolean) => {
    if (!canDetails && v) return;
    setDrawerOpenState(v);
  };

  // Event group chat. Null until fetched; conversationId null = no chat yet,
  // so the card offers "Create".
  const [groupChat, setGroupChat] = useState<GroupChatState | null>(null);
  const loadGroupChat = useCallback(() => {
    if (!chatOn) return;
    client.fetch("event.groupChat", { communityTag, eventId: event.id }, { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setGroupChat(d); })
      .catch(() => {});
  }, [communityTag, event.id, chatOn]);
  useEffect(() => { loadGroupChat(); }, [loadGroupChat]);

  const status = getEventStatus(event, communityTag);
  const paidSales = hasPaidSales(event, status);
  const salesCount: number | undefined = typeof event?._count?.sales === "number" ? event._count.sales : undefined;

  const isCancelled = !!event?.cancelledAt;

  /*
   * The Overview tab can ask for Share (the sales chart before the first sale).
   * It is rendered by the HOST app through a slot, so it cannot reach this
   * bar's state; a window event is the seam. It used to ask for Publish too;
   * that action is gone (T-517: listings are paused or resumed one by one).
   */
  useEffect(() => {
    const onAsk = (e: Event) => {
      const action = (e as CustomEvent).detail?.action;
      if (action === "share") setModal("share");
    };
    window.addEventListener(MANAGE_ACTION_EVENT, onAsk);
    return () => window.removeEventListener(MANAGE_ACTION_EVENT, onAsk);
    // setModal closes over canEdit; re-subscribe when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit]);

  // The chat lives in the community app, at /conversations/<id>.
  const { communityAppUrl } = useEventManagementConfig();
  const openGroupChat = useCallback(() => {
    const conversationId = groupChat?.conversationId;
    if (!conversationId) return;
    window.open(
      `${(communityAppUrl ? communityAppUrl(communityTag) : `https://${communityTag}.cobuntu.com`)}/conversations/${conversationId}`,
      "_blank",
      "noopener",
    );
  }, [groupChat?.conversationId, communityTag, communityAppUrl]);

  function close() { setModal(null); }
  function saved() { setModal(null); onUpdate(); }

  return (
    <div className="space-y-4 mb-6">
      <OverviewActionCards
        canConfigureSettings
        readOnly={!canEdit}
        roleCan={{ settings: canDetails, duplicate: canDetails, createChat: canGuests, publish: canPublish, delete: canDelete }}
        deleteWhileReadOnly={canDelete}
        isPublished={isPublished}
        isCancelled={isCancelled}
        isEventPast={!!status.isPast}
        isEventLive={!!status.isLive}
        nobodySignedUp={placesHeld(event) === 0}
        hasPaidAttendees={paidSales}
        salesCount={salesCount}
        ownerActions={ownerActions}
        onShare={() => setModal("share")}
        onEdit={() => setDrawerOpen(true)}
        onDuplicate={() => setModal("duplicate")}
        onCancel={() => setModal("cancel")}
        onReopen={() => setModal("reopen")}
        onDelete={() => setModal("delete")}
        groupChatExists={!!groupChat?.conversationId}
        onGroupChat={chatOn ? () => (groupChat?.conversationId ? openGroupChat() : setModal("groupChat")) : undefined}
        onPrivateHire={() => setModal("privateHire")}
        onEventAddons={() => setModal("eventAddons")}
      />

      {chatOn && groupChat?.conversationId && (
        <EventChatCapacityNotice
          memberCount={groupChat.memberCount}
          maxMembers={groupChat.maxMembers}
          announceOnly={groupChat.announceOnly}
          onOpenChat={openGroupChat}
        />
      )}

      {modal === "share" && <ShareModal event={event} communityTag={communityTag} onClose={close} renderQr={renderShareQr} />}
      {modal === "privateHire" && <PrivateHireModal event={event} communityTag={communityTag} onClose={close} />}
      {modal === "eventAddons" && <EventAddonsModal event={event} communityTag={communityTag} onClose={close} />}
      {chatOn && modal === "groupChat" && (
        <CreateGroupChatModal
          event={event}
          communityTag={communityTag}
          attendeeCount={status.attendeeCount}
          onClose={close}
          showToast={showToast}
          onCreated={() => { close(); loadGroupChat(); }}
        />
      )}
      {(modal === "cancel" || modal === "reopen") && (
        <CancelEventModal event={event} communityTag={communityTag} isCancelled={modal === "reopen"}
          isPaid={status.isPaid} attendeeCount={status.attendeeCount}
          onClose={close} onDone={saved} showToast={showToast} />
      )}
      {modal === "delete" && (
        <DeleteModal
          event={event}
          isPaid={status.isPaid}
          attendeeCount={status.attendeeCount}
          isPast={!!status.isPast}
          hasPaidSales={paidSales}
          salesCount={salesCount}
          // Offered only where Cancel event is: this viewer may cancel, the
          // event is not cancelled already and has not started.
          onCancelInstead={canPublish && !isCancelled && !status.isPast && !status.isLive ? () => setModal("cancel") : undefined}
          onClose={close}
          onConfirm={() => { close(); onDelete(); }}
        />
      )}
      {modal === "duplicate" && (
        <DuplicateModal
          event={event}
          communityTag={communityTag}
          onClose={close}
          showToast={showToast}
          onDuplicated={(newEvent) => {
            const target = newEvent.id || newEvent.slug;
            if (target) router.push(`/${communityTag}/events/${target}`);
          }}
        />
      )}

      {/* Mounted for EVERY event, community-owned or not: the drawer scopes
          its own rows, so the entry point need not know which settings exist. */}
      <SettingsDrawer
        event={event}
        communityTag={communityTag}
        isOpen={drawerOpen}
        isPast={!!status.isPast}
        onClose={() => setDrawerOpen(false)}
        onSaved={() => { onUpdate(); }}
        showToast={showToast}
      />
    </div>
  );
}

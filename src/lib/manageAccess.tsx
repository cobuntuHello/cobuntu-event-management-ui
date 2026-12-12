"use client";

import React, { createContext, useCallback, useContext } from "react";

/**
 * May the viewer CHANGE this event, or only look at it?
 *
 * ── Why the manage page needed a second answer ──────────────────────────────
 *
 * Opening the manage page and editing what is on it are different permissions,
 * and the backend has always treated them that way: a leader of a community
 * that CARRIES someone's event may look at it, while editing follows OWNERSHIP
 * — the host, or a leader of the community that owns it.
 *
 * The page only ever asked the first question. So a carrying community's leader
 * got the full edit interface, and every save came back 403. The server was
 * right and the interface was lying about what it would accept.
 *
 * `canEdit` is that second answer, resolved server-side as `viewerCanEdit` by
 * the same predicate the write endpoints enforce, and threaded down here.
 *
 * ── Why a context and not a prop ────────────────────────────────────────────
 *
 * The affordances that write are spread across views, modals and drawers that
 * are several levels apart and mostly do not talk to each other. Threading a
 * boolean through all of them is how one of them ends up missing it — and a
 * missed one is not a cosmetic bug, it is a control that looks live and is not.
 *
 * DEFAULT TRUE, deliberately. Every existing consumer renders exactly as it did
 * before without changing a line; read-only is opt-in by the one page that
 * knows it is showing someone else's event. The alternative default would
 * silently freeze every surface that has not been updated yet.
 */
/*
 * ── Item roles: WHAT they may change ────────────────────────────────────────
 *
 * Under item roles (backend docs/features/item-roles.md) everyone on the
 * event's team opens every tab, and their role decides what they change:
 * an Editor the page, pricing and agenda; Door and guests the guest list; a
 * Viewer nothing. The manage payload carries the viewer's
 * `viewerCapabilities` (the backend's own map), and each surface asks for the
 * one it writes with `useCan`.
 *
 * `capabilities` null = the backend did not say (older API, or a host app
 * that has not passed it): every capability follows `canEdit`, exactly as
 * before roles. That is the same deliberate default as canEdit's.
 */
export type EventCapability =
  | "details" | "publish" | "pricing" | "agenda" | "guests" | "checkin" | "gifts"
  | "affiliates" | "reviews" | "refunds" | "team" | "listings" | "owner";

const ManageAccessContext = createContext<{
  canEdit: boolean;
  capabilities: ReadonlySet<string> | null;
  /** Read-only ONLY because the event has ended (see useCanDelete). */
  endedOnly: boolean;
  /** The server's own answer to "may this viewer delete it?" (`event.viewerCanDelete`), or null when it did not say. */
  serverCanDelete: boolean | null;
}>({
  canEdit: true,
  capabilities: null,
  endedOnly: false,
  serverCanDelete: null,
});

export function ManageAccessProvider({
  canEdit,
  capabilities,
  endedOnly = false,
  serverCanDelete = null,
  children,
}: {
  canEdit: boolean;
  /** The viewer's capabilities on this event (`event.viewerCapabilities`); omit for "follow canEdit". */
  capabilities?: readonly string[] | null;
  /**
   * True when `canEdit` is false ONLY because the event has ended - the
   * viewer could otherwise change it. Lets Delete through (useCanDelete)
   * while every edit stays frozen. Default false: nothing changes for a
   * consumer that does not pass it.
   */
  endedOnly?: boolean;
  /**
   * `event.viewerCanDelete`: the backend runs the same who-may-delete rule as
   * the delete itself. Omit (or null) on an older API: the owner capability
   * decides, as before.
   */
  serverCanDelete?: boolean | null;
  children: React.ReactNode;
}) {
  const set = React.useMemo(() => (Array.isArray(capabilities) ? new Set(capabilities) : null), [capabilities]);
  return (
    <ManageAccessContext.Provider value={{ canEdit, capabilities: set, endedOnly: !canEdit && endedOnly, serverCanDelete: typeof serverCanDelete === "boolean" ? serverCanDelete : null }}>{children}</ManageAccessContext.Provider>
  );
}

/**
 * True when the page is read-only ONLY because the event is over (the viewer
 * would otherwise edit it). Lets a view say why it is locked, instead of
 * looking broken.
 */
export function useEndedOnly(): boolean {
  return useContext(ManageAccessContext).endedOnly;
}

/** True when the viewer may change this event at all (any capability, and not read-only). */
export function useCanEdit(): boolean {
  return useContext(ManageAccessContext).canEdit;
}

/**
 * May the viewer do THIS on the event? Their role decides (item roles), and
 * read-only (a carrying community, an event that is over) still wins.
 */
export function useCan(capability: EventCapability): boolean {
  const { canEdit, capabilities } = useContext(ManageAccessContext);
  if (!canEdit) return false;
  return capabilities === null || capabilities.has(capability);
}

/**
 * May the viewer check people in at the door (T-516)?
 *
 * Like Delete, the one kind of write an ENDED event still takes: the paper
 * list gets typed in the morning after, so check-in never closes. Everything
 * else on an ended event stays frozen. A carrying community's leader (read-only
 * for another reason) still may not.
 */
export function useCanCheckIn(): boolean {
  const { canEdit, capabilities, endedOnly } = useContext(ManageAccessContext);
  if (!canEdit && !endedOnly) return false;
  return capabilities === null || capabilities.has("checkin");
}

/**
 * May the viewer DELETE this event?
 *
 * The one write an ended event still allows. Read-only on an ended event is
 * about not rewriting what attendees already paid for - its details, its
 * pricing. Removing the event entirely is a different question, and the
 * backend answers it: an ended event can be deleted by its owner unless it had
 * PAID ticket sales, whose records must be kept (409 EVENT_HAS_PAID_SALES; the
 * button also locks on `_count.sales`, see hasPaidSales).
 *
 * Who may: the server says (`serverCanDelete`, Dec 2026). Since 2026-12-10 a
 * community's event managers can delete its events too, and they read as
 * Co-hosts with no 'owner' capability, so a page deciding from the
 * capabilities kept Delete off for exactly the people the server allowed.
 * When the server did not say (an older API), the owner capability decides,
 * as before.
 *
 * Either way, Delete is open on an editable page and when the page is
 * read-only ONLY because the event ended. Any other read-only reason - a
 * community that merely carries the event - still blocks it.
 */
export function useCanDelete(): boolean {
  const { canEdit, capabilities, endedOnly, serverCanDelete } = useContext(ManageAccessContext);
  if (!canEdit && !endedOnly) return false;
  if (serverCanDelete !== null) return serverCanDelete;
  return capabilities === null || capabilities.has("owner");
}

/**
 * May the viewer change what the event is CALLED and how it is FILED: its
 * name, description, pictures, tags and category?
 *
 * Like useCanDelete, this survives the end of the event (Dec 2026). Read-only
 * on an ended event protects what people bought and turned up for: the when,
 * where and price. A host tidying a past series (one naming scheme, the right
 * category, a better cover) changes none of that, and the backend lets these
 * fields through on a live or ended event for the same reason. Any other
 * read-only reason (a community that only carries the event) still blocks.
 */
export function useCanCurate(): boolean {
  const { canEdit, capabilities, endedOnly } = useContext(ManageAccessContext);
  if (!canEdit && !endedOnly) return false;
  return capabilities === null || capabilities.has("details");
}

/**
 * Wrap a handler that opens an editing surface.
 *
 * Gating the OPENER rather than each button is what makes this hard to get
 * wrong: a modal that cannot be opened cannot save, so a control that slips
 * through and still renders leads nowhere instead of leading to a 403.
 *
 * Returns undefined when read-only, so a button given this handler is inert
 * and — where the receiving component checks for a handler before rendering —
 * disappears rather than sitting there looking clickable.
 */
export function useEditAction<T extends (...args: any[]) => void>(fn: T, capability?: EventCapability): T | undefined {
  const canEditAll = useCanEdit();
  const canDo = useCan(capability ?? "details");
  // No capability named: the old meaning, "may edit at all".
  const canEdit = capability ? canDo : canEditAll;
  const wrapped = useCallback(
    (...args: Parameters<T>) => {
      if (!canEdit) return;
      fn(...args);
    },
    [canEdit, fn],
  ) as T;
  return canEdit ? wrapped : undefined;
}

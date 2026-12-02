"use client";

import * as React from "react";

import { useEventT } from "../../create-wizard/i18n";

interface Card {
  label: string;
  icon: React.ReactNode;
  iconBg: string;
  iconColor: string;
  disabled?: boolean;
  destructive?: boolean;
  onClick: () => void;
}

interface Props {
  isPublished: boolean;
  isEventPast: boolean;
  isEventLive: boolean;
  /**
   * When true, Delete Event locks regardless of lifecycle. Orphaning
   * financial state (sales / payouts / invoices / disputes) by hard-
   * deleting an event with paid registrations is unsafe; the host
   * has to cancel + refund first, then delete.
   */
  hasPaidAttendees: boolean;
  /**
   * Whether this event can have community-scoped settings at all.
   *
   * FALSE ⇒ the Settings card is NOT RENDERED, not disabled. Everything behind
   * it — visibility, access, distribution, after-checkout — is a statement
   * about a COMMUNITY: who among its members may see or RSVP, where its
   * storefront sends people. A user-owned event has no membership to gate
   * against, and the backend now refuses all of them with a 403 (see
   * communityScopedSettings on the server).
   *
   * A disabled card would advertise a capability this event cannot have and
   * invite "how do I unlock it?", a question with no answer. Defaults true so
   * a consumer that has not been updated keeps today's behaviour.
   */
  canConfigureSettings?: boolean;
  /**
   * The viewer cannot change this event (it has ended, or it is somebody
   * else's). Everything that writes is shown disabled so nothing looks like
   * it works and then does nothing; the page's read-only notice says why.
   * Share, Duplicate and opening an existing group chat stay: they change
   * nothing on this event (T-370).
   */
  readOnly?: boolean;
  /**
   * Item roles: what the viewer's role on the event lets them do, per card
   * (Settings and Duplicate 'details', a new group chat 'guests', publishing,
   * private hire and add-ons 'publish', Delete 'owner'). Absent = allowed,
   * so a consumer that does not pass it is unchanged.
   */
  roleCan?: { settings?: boolean; duplicate?: boolean; createChat?: boolean; publish?: boolean; delete?: boolean };
  /**
   * Keep Delete available while `readOnly`. Set when the page is read-only
   * only because the event ENDED (useCanDelete): an ended event's details are
   * frozen, but its owner may still delete it if nobody paid. Live events and
   * paid sales still lock it. Default false, so other read-only viewers (a
   * carrying community) and existing consumers are unchanged.
   */
  deleteWhileReadOnly?: boolean;
  onShare: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onPublish: () => void;
  onUnpublish: () => void;
  onDelete: () => void;
  /** Whether this event already has a linked group chat. */
  groupChatExists: boolean;
  /**
   * Group-chat card action. Parent decides the behavior by lifecycle:
   * no chat yet → open the create-group-chat modal; chat already exists
   * (card label "Group chat active") → open the chat in the community-app.
   */
  onGroupChat: () => void;
  /**
   * T-286 ("Packages v2") — opens PrivateHireModal. Visible on every
   * event for now, not gated on a feature flag or event type; see the
   * modal's own doc comment for the design this implements.
   */
  onPrivateHire: () => void;
  /**
   * feat/event-addon-charging — opens EventAddonsModal. Visible on every
   * event for now, same "no feature flag yet" stance as onPrivateHire.
   */
  onEventAddons: () => void;
}

/**
 * 3-up quick action cards rendered on the event overview tab only.
 *
 * Mirrors Luma's "primary actions" tile pattern. Lifecycle actions
 * (Share / Edit / Publish-Unpublish / Delete) live here instead of a
 * compact toolbar; the page header just has Preview.
 */
export function OverviewActionCards({
  isPublished, isEventPast, isEventLive, hasPaidAttendees,
  canConfigureSettings = true,
  readOnly = false,
  roleCan = {},
  deleteWhileReadOnly = false,
  onShare, onEdit, onDuplicate, onPublish, onUnpublish, onDelete,
  groupChatExists, onGroupChat, onPrivateHire, onEventAddons,
}: Props) {
  const t = useEventT("eventsUi.manageUi.overviewActionCards");
  // Item roles: each card answers to its own capability; absent = allowed.
  const rc = { settings: true, duplicate: true, createChat: true, publish: true, delete: true, ...roleCan };
  const publishDisabled = readOnly || !rc.publish || isEventPast || (isPublished && isEventLive);
  const deleteDisabled = (readOnly && !deleteWhileReadOnly) || !rc.delete || isEventLive || hasPaidAttendees;

  const cards: Card[] = [
    {
      label: t("share"),
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>,
      iconBg: "bg-blue-50",
      iconColor: "text-blue-500",
      disabled: !isPublished,
      onClick: onShare,
    },
    ...(canConfigureSettings ? [{
      // feat/manage-event-restructure: was "Edit Event" (opened the legacy
      // EditEventDrawer). Now opens the SettingsDrawer — visibility,
      // access, distribution, membership funnel. The `onEdit` callback
      // prop name is preserved to keep this component-internal; parent
      // wires it to setSettingsDrawerOpen.
      label: t("settings"),
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>,
      iconBg: "bg-zinc-100",
      iconColor: "text-zinc-700",
      disabled: readOnly || !rc.settings,
      // Open always (unless read-only). The drawer surfaces a past-event note for the
      // settings that no longer change anything for buyers (Access);
      // Visibility and the landing page stay legitimately editable post-event.
      onClick: onEdit,
    }] : []),
    {
      label: t("duplicate"),
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>,
      iconBg: "bg-violet-50",
      iconColor: "text-violet-500",
      disabled: !rc.duplicate,
      onClick: onDuplicate,
    },
    {
      label: groupChatExists ? t("groupChatActive") : t("createGroupChat"),
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>,
      iconBg: groupChatExists ? "bg-emerald-50" : "bg-sky-50",
      iconColor: groupChatExists ? "text-emerald-500" : "text-sky-500",
      // Opening a chat that exists is reading; creating one is not.
      disabled: (readOnly || !rc.createChat) && !groupChatExists,
      onClick: onGroupChat,
    },
    {
      label: t("privateHire"),
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7"/><path d="M5 10v9a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-5h4v5a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-9"/></svg>,
      iconBg: "bg-amber-50",
      iconColor: "text-amber-600",
      disabled: readOnly || !rc.publish,
      onClick: onPrivateHire,
    },
    {
      label: t("eventAddons"),
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>,
      iconBg: "bg-rose-50",
      iconColor: "text-rose-500",
      disabled: readOnly || !rc.publish,
      onClick: onEventAddons,
    },
    {
      label: isPublished ? t("unpublish") : t("publish"),
      icon: isPublished
        ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
        : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>,
      iconBg: "bg-zinc-100",
      iconColor: "text-zinc-700",
      disabled: publishDisabled,
      onClick: isPublished ? onUnpublish : onPublish,
    },
    {
      label: t("delete"),
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>,
      iconBg: "bg-red-50",
      iconColor: "text-red-500",
      // Disabled mid-event (don't yank a live event) and when there
      // are paid sales (hard-deleting orphans sales/payouts/
      // invoices/disputes — host must cancel + refund first, then
      // delete the now-empty event). An ENDED event with paid sales
      // stays locked for good: its records are kept. An ended event
      // nobody paid for can be deleted (deleteWhileReadOnly).
      disabled: deleteDisabled,
      destructive: true,
      onClick: onDelete,
    },
  ];

  return (
    <FadingScroller>
      {cards.map((c) => (
        <button
          key={c.label}
          onClick={c.disabled ? undefined : c.onClick}
          disabled={c.disabled}
          className={`flex shrink-0 items-center gap-3 p-3 sm:p-4 min-w-[168px] rounded-xl bg-zinc-50 text-left transition-colors ${
            c.disabled
              ? "opacity-40 cursor-not-allowed"
              : c.destructive
                ? "hover:bg-red-50/60 cursor-pointer"
                : "hover:bg-zinc-100 cursor-pointer"
          }`}>
          <div className={`w-8 h-8 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center shrink-0 ${c.iconBg} ${c.iconColor}`}>
            {c.icon}
          </div>
          <span className={`text-[13px] sm:text-[14px] font-medium whitespace-nowrap ${c.destructive ? "text-red-600" : "text-zinc-900"}`}>
            {c.label}
          </span>
        </button>
      ))}
    </FadingScroller>
  );
}

/**
 * One row that scrolls sideways. Two rows of cards ate the top of every tab;
 * one scrolling row costs a single line.
 *
 * Telling people it scrolls (T-377, 2026-11-22): a 40px fade over near-white
 * cards on a white page was too faint to notice, so the row read as complete
 * and the cards past the edge went unseen. Now, on whichever edge still has
 * more to show:
 *  - the fade is wide enough to visibly dim the card it cuts, and
 *  - a round arrow button sits over it, which scrolls the row by most of its
 *    width when pressed (a trackpad or a swipe still works as before).
 * The fade is a mask on the scroller itself, so it works on any background.
 */
function FadingScroller({ children }: { children: React.ReactNode }) {
  const t = useEventT("eventsUi.manageUi.overviewActionCards");
  const ref = React.useRef<HTMLDivElement>(null);
  const [edge, setEdge] = React.useState({ left: false, right: false });
  const measure = React.useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setEdge({
      left: el.scrollLeft > 4,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
    });
  }, []);
  React.useEffect(() => {
    measure();
    const el = ref.current;
    if (!el) return;
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    window.addEventListener("resize", measure);
    return () => { ro?.disconnect(); window.removeEventListener("resize", measure); };
  }, [measure, children]);
  const scrollBy = (dir: -1 | 1) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(160, el.clientWidth * 0.8), behavior: "smooth" });
  };
  const fade = 96;
  const mask = `linear-gradient(to right, ${edge.left ? "transparent" : "#000"} 0, #000 ${edge.left ? fade : 0}px, #000 calc(100% - ${edge.right ? fade : 0}px), ${edge.right ? "transparent" : "#000"} 100%)`;
  const arrow = (dir: -1 | 1) => (
    <button
      type="button"
      onClick={() => scrollBy(dir)}
      aria-label={dir === -1 ? t("scrollLeft") : t("scrollRight")}
      data-scroll-arrow={dir === -1 ? "left" : "right"}
      className={`absolute top-1/2 -translate-y-1/2 ${dir === -1 ? "left-1" : "right-1"} z-10 w-9 h-9 rounded-full bg-white text-zinc-700 flex items-center justify-center cursor-pointer shadow-[0_1px_3px_rgba(0,0,0,0.12),0_4px_12px_rgba(0,0,0,0.08)] ring-1 ring-zinc-200 hover:bg-zinc-50 active:scale-95 transition`}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {dir === -1 ? <polyline points="15 18 9 12 15 6" /> : <polyline points="9 18 15 12 9 6" />}
      </svg>
    </button>
  );
  return (
    <div className="relative">
      <div
        ref={ref}
        onScroll={measure}
        data-edge-left={edge.left}
        data-edge-right={edge.right}
        className="flex gap-2 sm:gap-3 overflow-x-auto scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ WebkitMaskImage: mask, maskImage: mask }}
      >
        {children}
      </div>
      {edge.left && arrow(-1)}
      {edge.right && arrow(1)}
    </div>
  );
}

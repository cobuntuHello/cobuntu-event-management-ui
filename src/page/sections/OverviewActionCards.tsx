"use client";

import * as React from "react";

import { useEventT } from "../../create-wizard/i18n";
import { ActionIcon, toneStyle, type ActionTone } from "./actionTones";

interface Card {
  key: string;
  label: string;
  tone: ActionTone;
  disabled?: boolean;
  /**
   * Looks unavailable (faded) but still opens its dialog, which says why.
   * Only Delete uses it: an event with paid sales cannot be deleted, and a
   * greyed button with no explanation made hosts ask support why.
   */
  blocked?: boolean;
  blockedHint?: string;
  destructive?: boolean;
  onClick: () => void;
}

interface Props {
  isPublished: boolean;
  /**
   * The event was cancelled (T-517): the card offers Reopen instead of
   * Cancel event. Absent = not cancelled.
   */
  isCancelled?: boolean;
  isEventPast: boolean;
  isEventLive: boolean;
  /**
   * Nobody holds a place on the event. A live event like that can still be
   * deleted (the server allows it since Dec 2026): it went live by mistake,
   * nobody is turning up. Cancel stays refused once it has started.
   */
  nobodySignedUp?: boolean;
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
   * (Settings and Duplicate 'details', a new group chat 'guests', cancelling
   * and reopening, private hire and add-ons 'publish', Delete 'owner'). Absent = allowed,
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
  onCancel: () => void;
  onReopen: () => void;
  onDelete: () => void;
  /** Whether this event already has a linked group chat. */
  groupChatExists?: boolean;
  /**
   * Group-chat card action. Parent decides the behavior by lifecycle:
   * no chat yet → open the create-group-chat modal; chat already exists
   * (card label "Group chat active") → open the chat in the community-app.
   * Leave it out and there is no Group chat tile at all: a site without the
   * app's chats (a partner site, EventManagePage groupChat={false}).
   */
  onGroupChat?: () => void;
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
  /** Tickets sold (one sale per ticket), for the hint on a Delete that sales block. */
  salesCount?: number;
  /**
   * Show the two that take the event down (Cancel event / Reopen, Delete).
   * Default true. False for a community leader on a member's event listed on
   * their community: those are the member's alone, so they are HIDDEN rather
   * than greyed, and the leader's own actions sit in the "Listed on" row above
   * (ListingContextRow).
   */
  ownerActions?: boolean;
}

/**
 * The event's quick actions, above the tabs on every tab (EventActionsBar).
 *
 * Two groups: the everyday actions (Share, Settings, Group chat, Duplicate;
 * Private hire and Add-ons are hidden for now), then the two that take the event
 * down (Cancel event or Reopen, Delete), so a destructive one is never the
 * neighbour of an everyday one. Each action has its own colour and glyph
 * (actionTones), repeated on the badge of the dialog it opens.
 */
export function OverviewActionCards({
  isPublished, isCancelled = false, isEventPast, isEventLive, nobodySignedUp = false, hasPaidAttendees,
  canConfigureSettings = true,
  readOnly = false,
  roleCan = {},
  deleteWhileReadOnly = false,
  onShare, onEdit, onDuplicate, onCancel, onReopen, onDelete,
  // onPrivateHire and onEventAddons stay on Props (hosts still pass them) but
  // are unread while their tiles are hidden (T-503).
  groupChatExists, onGroupChat,
  salesCount,
  ownerActions = true,
}: Props) {
  const t = useEventT("eventsUi.manageUi.quickActions");
  const rail = useRailScroll();
  // Item roles: each card answers to its own capability; absent = allowed.
  const rc = { settings: true, duplicate: true, createChat: true, publish: true, delete: true, ...roleCan };
  // Cancelling is refused once the event has started; reopening once it has
  // ended (the backend's rules, EventLifecycleService).
  const cancelDisabled = readOnly || !rc.publish || isEventPast || (!isCancelled && isEventLive);
  // Delete is off for good reasons that have nothing to explain (no rights,
  // read-only, the event is happening now with people at it) ...
  const deleteOff = (readOnly && !deleteWhileReadOnly) || !rc.delete || (isEventLive && !nobodySignedUp);
  // ... and BLOCKED by paid sales, which the host can act on (refund, or
  // cancel the event instead), so that one still opens the dialog that says so.
  const deleteBlocked = !deleteOff && hasPaidAttendees;

  const everyday: Card[] = [
    { key: "share", label: t("share"), tone: "share", disabled: !isPublished, onClick: onShare },
    ...(canConfigureSettings
      ? [{
          // Opens the SettingsDrawer (visibility, access, distribution, ...).
          // Hidden, not disabled, on a user-owned event: see canConfigureSettings.
          key: "settings", label: t("settings"), tone: "settings" as const,
          disabled: readOnly || !rc.settings, onClick: onEdit,
        }]
      : []),
    ...(onGroupChat
      ? [{
          key: "chat",
          label: groupChatExists ? t("groupChatActive") : t("groupChat"),
          tone: "chat" as const,
          // Opening a chat that exists is reading; creating one is not.
          disabled: (readOnly || !rc.createChat) && !groupChatExists,
          onClick: onGroupChat,
        }]
      : []),
    { key: "duplicate", label: t("duplicate"), tone: "duplicate", disabled: !rc.duplicate, onClick: onDuplicate },
    // Private hire and Add-ons are HIDDEN for now (T-503): not offered to hosts
    // yet. Their props, dialogs and endpoints stay, so bringing a tile back is
    // putting its line back here:
    // (and onPrivateHire / onEventAddons back into the destructuring above)
    //   { key: "privateHire", label: t("privateHire"), tone: "privateHire", disabled: readOnly || !rc.publish, onClick: onPrivateHire },
    //   { key: "addons", label: t("addons"), tone: "addons", disabled: readOnly || !rc.publish, onClick: onEventAddons },
  ];
  const takeDown: Card[] = !ownerActions ? [] : [
    {
      key: isCancelled ? "reopen" : "cancel",
      label: isCancelled ? t("reopen") : t("cancelEvent"),
      tone: isCancelled ? "reopen" : "cancel",
      disabled: cancelDisabled,
      onClick: isCancelled ? onReopen : onCancel,
    },
    {
      key: "delete",
      label: t("delete"),
      tone: "delete",
      disabled: deleteOff,
      blocked: deleteBlocked,
      blockedHint: deleteBlocked
        ? (typeof salesCount === "number" && salesCount > 0 ? t("deleteBlockedCount", { count: salesCount }) : t("deleteBlocked"))
        : undefined,
      destructive: true,
      onClick: onDelete,
    },
  ];

  const tile = (c: Card) => (
    <button
      key={c.key}
      type="button"
      data-action={c.key}
      onClick={c.disabled ? undefined : c.onClick}
      disabled={c.disabled}
      aria-disabled={c.blocked || undefined}
      aria-label={c.blockedHint ? `${c.label}. ${c.blockedHint}` : undefined}
      title={c.blockedHint}
      className={["emui-qa-tile", c.destructive ? "emui-qa-del" : "", c.blocked ? "emui-qa-blocked" : ""].filter(Boolean).join(" ")}
      style={toneStyle(c.tone)}
    >
      <span className="emui-qa-ico"><ActionIcon tone={c.tone} /></span>
      <span className="emui-qa-lbl">{c.label}</span>
    </button>
  );

  return (
    <>
      <style>{QUICK_ACTIONS_CSS}</style>
      <div className="emui-qa-wrap" data-prev={rail.canPrev || undefined} data-next={rail.canNext || undefined}>
        <nav ref={rail.ref} className="emui-qa" aria-label={t("label")}>
          <div className="emui-qa-g emui-qa-g1" role="group" aria-label={t("groupEveryday")}>
            {everyday.map(tile)}
          </div>
          {takeDown.length > 0 && (
            <div className="emui-qa-g emui-qa-g2" role="group" aria-label={t("groupTakeDown")}>
              {takeDown.map(tile)}
            </div>
          )}
        </nav>
        {rail.canPrev && (
          <button type="button" className="emui-qa-arrow emui-qa-prev" aria-label={t("scrollPrev")} onClick={() => rail.page(-1)}>
            <Chevron dir="left" />
          </button>
        )}
        {rail.canNext && (
          <button type="button" className="emui-qa-arrow emui-qa-next" aria-label={t("scrollNext")} onClick={() => rail.page(1)}>
            <Chevron dir="right" />
          </button>
        )}
      </div>
    </>
  );
}

/**
 * Whether the rail has more tiles past either edge, kept current on scroll and
 * on resize, and a way to slide it by most of a view.
 */
function useRailScroll() {
  const ref = React.useRef<HTMLElement>(null);
  const [edges, setEdges] = React.useState({ canPrev: false, canNext: false });
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      const next = { canPrev: el.scrollLeft > 2, canNext: el.scrollLeft < max - 2 };
      setEdges((cur) => (cur.canPrev === next.canPrev && cur.canNext === next.canNext ? cur : next));
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    ro?.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      ro?.disconnect();
    };
  }, []);
  const page = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const still = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: still ? "auto" : "smooth" });
  };
  return { ref, ...edges, page };
}

function Chevron({ dir }: { dir: "left" | "right" }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={dir === "left" ? "M15 18l-6-6 6-6" : "M9 18l6-6-6-6"} />
    </svg>
  );
}

/**
 * One row that slides sideways (a carousel) at every width, snapping tile by
 * tile: the everyday actions, then the two that take the event down, with
 * no divider between them (it read as a stray line). Each tile is a light
 * button (grey fill, icon left of the label) sized to its label, and never
 * grows: tiles that stretched to fill the row read as a fixed column grid
 * (T-502). Glyphs are ink; only Delete is red. When the tiles don't all fit,
 * the edge with more behind it fades and, with a mouse, gets an arrow.
 *
 * (The old desktop grid sized its columns with `var(--qa-n)fr`, which is not
 * valid CSS: the browser dropped the whole grid and stacked the two groups
 * with the divider as a full-width band between them.)
 */
export const QUICK_ACTIONS_CSS = `
.emui-qa-wrap{position:relative;--qa-fade:48px}
.emui-qa{display:flex;align-items:center;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding:0 2px;padding:2px 2px 8px;scrollbar-width:none;overscroll-behavior-x:contain}
.emui-qa::-webkit-scrollbar{display:none}
.emui-qa-wrap[data-next] .emui-qa{-webkit-mask-image:linear-gradient(to right,#000 calc(100% - var(--qa-fade)),transparent);mask-image:linear-gradient(to right,#000 calc(100% - var(--qa-fade)),transparent)}
.emui-qa-wrap[data-prev] .emui-qa{-webkit-mask-image:linear-gradient(to left,#000 calc(100% - var(--qa-fade)),transparent);mask-image:linear-gradient(to left,#000 calc(100% - var(--qa-fade)),transparent)}
.emui-qa-wrap[data-prev][data-next] .emui-qa{-webkit-mask-image:linear-gradient(to right,transparent,#000 var(--qa-fade),#000 calc(100% - var(--qa-fade)),transparent);mask-image:linear-gradient(to right,transparent,#000 var(--qa-fade),#000 calc(100% - var(--qa-fade)),transparent)}
.emui-qa-g{display:contents}
.emui-qa-tile{flex:0 0 auto;scroll-snap-align:start;position:relative;display:flex;flex-direction:row;align-items:center;justify-content:center;gap:8px;height:44px;padding:0 14px;box-sizing:border-box;border-radius:10px;background:color-mix(in srgb,var(--mg-ink,#151515) 4%,transparent);border:0;font:inherit;font-size:14px;font-weight:500;line-height:1.25;color:var(--mg-ink,#151515);white-space:nowrap;cursor:pointer;transition:background-color .15s ease}
.emui-qa-tile:hover:not(:disabled):not(.emui-qa-blocked){background:color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent)}
.emui-qa-tile:focus-visible{outline:2px solid #151515;outline-offset:2px}
.emui-qa-ico{width:18px;height:18px;color:color-mix(in srgb,var(--mg-ink,#151515) 64%,transparent);display:flex;align-items:center;justify-content:center;flex:none}
.emui-qa-ico svg{width:18px;height:18px}
.emui-qa-del,.emui-qa-del .emui-qa-ico{color:var(--mg-danger,#c0392b)}
.emui-qa-tile:disabled{opacity:.45;cursor:not-allowed}
.emui-qa-blocked{opacity:.5;cursor:pointer}
.emui-qa-arrow{display:none;position:absolute;top:calc(50% - 4px);transform:translateY(-50%);z-index:1;width:36px;height:36px;border-radius:999px;border:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent);background:var(--mg-paper,#fff);color:var(--mg-ink,#151515);align-items:center;justify-content:center;cursor:pointer;box-shadow:0 1px 3px #00000008,0 2px 8px #0000000d;transition:transform .15s ease,border-color .15s ease}
.emui-qa-arrow:hover{border-color:color-mix(in srgb,var(--mg-ink,#151515) 24%,transparent)}
.emui-qa-arrow:active{transform:translateY(-50%) scale(.94)}
.emui-qa-arrow:focus-visible{outline:3px solid #18181b;outline-offset:2px}
.emui-qa-prev{left:-6px}
.emui-qa-next{right:-6px}
@media (hover:hover) and (pointer:fine){.emui-qa-arrow{display:flex}}
@media (max-width:767px){
  .emui-qa-wrap{--qa-fade:56px}
  /* Phones keep ONE row that scrolls sideways (the fade on the right says there is more),
     lined up with the title above it. */
  .emui-qa{gap:8px;margin:0;padding:2px 0 8px}
  .emui-qa-tile{padding:0 12px}
}
@media (prefers-reduced-motion:reduce){.emui-qa-tile,.emui-qa-arrow{transition:none}}
`;

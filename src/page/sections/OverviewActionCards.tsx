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
  /** Tickets sold (one sale per ticket), for the hint on a Delete that sales block. */
  salesCount?: number;
}

/**
 * The event's quick actions, above the tabs on every tab (EventActionsBar).
 *
 * Two groups: the everyday actions (Share, Settings, Group chat, Duplicate,
 * Private hire, Add-ons), then, after a divider, the two that take the event
 * down (Publish/Unpublish, Delete), so a destructive one is never the
 * neighbour of an everyday one. Each action has its own colour and glyph
 * (actionTones), repeated on the badge of the dialog it opens.
 */
export function OverviewActionCards({
  isPublished, isEventPast, isEventLive, hasPaidAttendees,
  canConfigureSettings = true,
  readOnly = false,
  roleCan = {},
  deleteWhileReadOnly = false,
  onShare, onEdit, onDuplicate, onPublish, onUnpublish, onDelete,
  groupChatExists, onGroupChat, onPrivateHire, onEventAddons,
  salesCount,
}: Props) {
  const t = useEventT("eventsUi.manageUi.quickActions");
  // Item roles: each card answers to its own capability; absent = allowed.
  const rc = { settings: true, duplicate: true, createChat: true, publish: true, delete: true, ...roleCan };
  const publishDisabled = readOnly || !rc.publish || isEventPast || (isPublished && isEventLive);
  // Delete is off for good reasons that have nothing to explain (no rights,
  // read-only, the event is happening now) ...
  const deleteOff = (readOnly && !deleteWhileReadOnly) || !rc.delete || isEventLive;
  // ... and BLOCKED by paid sales, which the host can act on (refund, or
  // unpublish instead), so that one still opens the dialog that says so.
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
    {
      key: "chat",
      label: groupChatExists ? t("groupChatActive") : t("groupChat"),
      tone: "chat",
      // Opening a chat that exists is reading; creating one is not.
      disabled: (readOnly || !rc.createChat) && !groupChatExists,
      onClick: onGroupChat,
    },
    { key: "duplicate", label: t("duplicate"), tone: "duplicate", disabled: !rc.duplicate, onClick: onDuplicate },
    { key: "privateHire", label: t("privateHire"), tone: "privateHire", disabled: readOnly || !rc.publish, onClick: onPrivateHire },
    { key: "addons", label: t("addons"), tone: "addons", disabled: readOnly || !rc.publish, onClick: onEventAddons },
  ];
  const takeDown: Card[] = [
    {
      key: "publish",
      label: isPublished ? t("unpublish") : t("publish"),
      tone: isPublished ? "unpublish" : "publish",
      disabled: publishDisabled,
      onClick: isPublished ? onUnpublish : onPublish,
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
      <nav
        className="emui-qa"
        aria-label={t("label")}
        style={{ ["--qa-n" as string]: everyday.length }}
      >
        <div className="emui-qa-g emui-qa-g1" role="group" aria-label={t("groupEveryday")}>
          {everyday.map(tile)}
        </div>
        <span className="emui-qa-sep" aria-hidden="true" />
        <div className="emui-qa-g emui-qa-g2" role="group" aria-label={t("groupTakeDown")}>
          {takeDown.map(tile)}
        </div>
      </nav>
    </>
  );
}

/**
 * Desktop (>=768px): one row of equal tiles, the everyday actions, a divider,
 * then the two that take the event down. Every action is visible at once:
 * the old side-scrolling row hid Delete past the right edge.
 *
 * Phone (<768px): one row that slides sideways and snaps tile by tile, with
 * the next tile peeking under a fade at the right edge, so it reads as
 * scrollable. Unpublish and Delete come last, after the divider.
 */
export const QUICK_ACTIONS_CSS = `
.emui-qa{display:grid;grid-template-columns:var(--qa-n,6)fr 2px 2fr;gap:14px;align-items:center}
.emui-qa-g{display:grid;gap:10px}
.emui-qa-g1{grid-template-columns:repeat(var(--qa-n,6),minmax(0,1fr))}
.emui-qa-g2{grid-template-columns:repeat(2,minmax(0,1fr))}
.emui-qa-sep{height:58px;border-radius:2px;background:#efe6dd}
.emui-qa-tile{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:88px;padding:12px 6px 10px;box-sizing:border-box;border-radius:16px;background:#fff;border:2px solid #efe6dd;border-bottom-width:4px;font:inherit;font-size:13.5px;font-weight:600;line-height:1.25;color:#18181b;text-align:center;cursor:pointer;transition:transform .18s ease,border-color .18s ease}
.emui-qa-tile:hover:not(:disabled):not(.emui-qa-blocked){transform:translateY(-2px);border-color:var(--act-fg)}
.emui-qa-tile:active:not(:disabled):not(.emui-qa-blocked){transform:translateY(1px)}
.emui-qa-tile:focus-visible{outline:3px solid var(--act-fg);outline-offset:2px}
.emui-qa-ico{width:40px;height:40px;border-radius:12px;background:var(--act-bg);color:var(--act-fg);display:flex;align-items:center;justify-content:center;flex:none}
.emui-qa-del{color:#b42318}
.emui-qa-tile:disabled{opacity:.45;cursor:not-allowed}
.emui-qa-blocked{opacity:.5;cursor:pointer}
@media (max-width:767px){
  .emui-qa{display:flex;gap:8px;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding:0 16px;margin:0 -16px;padding:2px 16px 8px;scrollbar-width:none;-webkit-mask-image:linear-gradient(to right,#000 82%,transparent);mask-image:linear-gradient(to right,#000 82%,transparent)}
  .emui-qa::-webkit-scrollbar{display:none}
  .emui-qa-g{display:contents}
  .emui-qa-tile{flex:0 0 84px;scroll-snap-align:start;min-height:84px;font-size:12px;padding:11px 4px 9px}
  .emui-qa-ico{width:38px;height:38px}
  .emui-qa-sep{flex:0 0 2px;align-self:center;height:52px;margin:0 4px}
}
@media (prefers-reduced-motion:reduce){.emui-qa-tile{transition:none}}
`;

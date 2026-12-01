"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useEventManagementConfig } from "../../config";
import { useEventT } from "../../create-wizard/i18n";
import { UserAvatarFallback } from "../../ui/user-avatar-fallback";
import type { ViewKey } from "../../page/sections/SectionsNav";
import { BRAND, PAGE_BG, TEXT, HAIRLINE, HAIRLINE_SOFT, pill, tone } from "../manageTable";
import type { Host } from "./HostChip";
import { ItemRoleCapabilityList, ItemRoleRadioList, type ItemRoleOption, useScrollLock } from "@cobuntu/management-ui-shared";
import { capabilityLists, roleKey, type AssignableEventRole, type EventItemRole } from "./eventRoles";

/**
 * One host, opened: who they are, how to reach them, what they can do here,
 * and (at the bottom, behind one in-panel confirm) taking them off the event.
 *
 * ── Why a panel and not a Remove button on the row ──────────────────────────
 *
 * The Hosts list used to carry an inline "Remove" on every row, one tap from a
 * destructive action, while answering none of the questions a host actually
 * opens a co-host for (can they see the money? how do I message them?). The
 * row now opens this panel; Remove lives at its bottom and asks once first.
 *
 * ── Layout ──────────────────────────────────────────────────────────────────
 *
 * ONE panel, placed by breakpoint: a bottom sheet on a phone, a 440px side
 * panel from md up. A single element moves rather than two copies toggling,
 * so its buttons exist once (for screen readers and tests alike).
 *
 * Focus is trapped inside while open, Escape closes, and focus goes back to
 * the row that opened it. The confirm step is in the panel because the
 * product never uses the browser's confirm().
 */

export interface HostPanelProps {
  host: Host;
  onClose: () => void;
  /** The user-owned event's creator: shown as the Owner, never removable. */
  isOwner: boolean;
  /** The viewer is looking at themselves: no Message, second-person copy. */
  isSelf: boolean;
  /** They also hold a live attendance, so removal demotes them to attendee. */
  hasAttendance: boolean;
  /** Today's rule for taking a host off (canManage, not past, not the owner). */
  canRemove: boolean;
  onConfirmRemove: () => void;
  removing?: boolean;
  /** Why the last removal failed, shown in the panel. */
  error?: string | null;
  /** For the "still manages via their role" warning ("…in PBN"). */
  communityName?: string;
  /** The tabs a host gets on this page; the Access list is built from them. */
  hostViews: readonly ViewKey[];
  /** Opens a DM with this host. Absent: no Message button. */
  onMessage?: () => void;
  /** Their public profile. Absent: no View profile link. */
  profileUrl?: string | null;
  /**
   * Item roles. Their role on this event; absent on an older API, where the
   * panel shows the old "Full access" block.
   */
  itemRole?: EventItemRole;
  /** The four roles, worded for an event. */
  roleOptions?: ItemRoleOption[];
  /** Change their role. Absent: the role shows, read-only (only the Owner and Co-hosts change roles). */
  onChangeRole?: (role: AssignableEventRole) => void;
  /** The "What each role can do" help page. */
  helpUrl?: string | null;
}

export function HostPanel({
  host, onClose, isOwner, isSelf, hasAttendance, canRemove, onConfirmRemove,
  removing, error, communityName, hostViews, onMessage, profileUrl,
  itemRole, roleOptions, onChangeRole, helpUrl,
}: HostPanelProps) {
  const config = useEventManagementConfig();
  const tx = useEventT("eventsUi.manageUi.hostPanel");
  const tr = useEventT("eventsUi.manageUi.itemRoles");
  const tc = useEventT("eventsUi.manageUi.confirmRemoveHostModal");
  const UserAvatar = config.UserAvatar ?? UserAvatarFallback;
  const titleId = useId();

  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [confirming, setConfirming] = useState(false);
  // Slides in on the frame after mount, so the off-screen start is what paints first.
  const [shown, setShown] = useState(false);
  // T-450: the page behind does not scroll while this is open (iOS included).
  useScrollLock(true);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  // Focus in on open, back to whatever opened it (the row) on close.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => { opener?.focus?.(); };
  }, []);

  // A failed removal drops back out of the confirm step, where the error shows.
  useEffect(() => { if (error) setConfirming(false); }, [error]);
  useEffect(() => { if (confirming) cancelRef.current?.focus(); }, [confirming]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape" || removing) return;
      // Escape backs out of the confirm step first, then closes.
      if (confirming) setConfirming(false);
      else onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirming, removing, onClose]);

  /** Keep Tab inside the panel. */
  function trapTab(e: React.KeyboardEvent) {
    if (e.key !== "Tab" || !panelRef.current) return;
    const nodes = Array.from(
      panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );
    if (nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  if (typeof document === "undefined") return null;

  const name = host.user.name || tx("unknown");
  const usertag = host.user.usertag;
  const roleLine = isOwner
    ? tx("ownerLine")
    : itemRole ? tr("roleOnEvent", { role: tr(roleKey("role", itemRole)) }) : tx("coHostLine");

  /*
   * Item roles: what their role changes, limited to the tabs this page gives
   * (a capability whose tab the host app does not render is not claimed, the
   * same rule as the old Access list below).
   */
  const TAB_OF: Record<string, ViewKey | null> = {
    details: "details", pricing: "pricing", agenda: "agenda", reviews: "reviews",
    guests: "attendees", gifts: "attendees", affiliates: "referrals", team: "hosts",
    publish: null, refunds: null,
  };
  const onPage = (cap: string) => {
    const v = TAB_OF[cap];
    return v === null || v === undefined || hostViews.includes(v);
  };
  const roleLists = itemRole && !isOwner ? capabilityLists(tr, itemRole, onPage) : null;

  /*
   * What a host can do HERE, from the tabs this page actually gives a host.
   * A slot the host app does not pass (Ledger, Affiliates, Reviews) is not
   * claimed, so the list never promises a tab the co-host will not find.
   * Gifts ride with Attendees: the Attendees tab always offers Send a gift.
   */
  const has = (k: ViewKey) => hostViews.includes(k);
  const access: string[] = [];
  if (has("details") || has("pricing")) access.push(tx("accessDetailsPricing"));
  if (has("agenda")) access.push(tx("accessAgenda"));
  if (has("attendees")) { access.push(tx("accessAttendees")); access.push(tx("accessGifts")); }
  if (has("referrals")) access.push(tx("accessAffiliates"));
  if (has("reviews")) access.push(tx("accessReviews"));
  if (has("ledger") && has("activity")) access.push(tx("accessLedgerActivity"));
  else if (has("ledger")) access.push(tx("accessLedger"));
  else if (has("activity")) access.push(tx("accessActivity"));
  if (has("hosts")) access.push(tx("accessHosts"));

  // Same copy the old confirm modal used, so the translations carry over.
  const removeLabel = hasAttendance ? tc("actionDemote") : tc("actionRemove");
  const confirmTitle = hasAttendance
    ? tc("titleDemote", { name: host.user.name || tc("thisHost") })
    : tc("titleRemove", { name: host.user.name || tc("thisHost") });
  const confirmBody = hasAttendance ? tc("explainDemote") : tc("explainRemove");
  const inCommunity = communityName ? tc("inCommunity", { community: communityName }) : "";
  const roleWarning = host.hasManageEventsRole
    ? isSelf
      ? tc("roleWarningSelf", { inCommunity })
      : tc("roleWarningOther", { name: host.user.name || tc("they"), inCommunity })
    : null;
  // The one-line consequence under the button. Not shown when a role keeps
  // their access anyway: the confirm step explains that case properly.
  const removeHint = host.hasManageEventsRole
    ? null
    : hasAttendance
      ? tx("demoteHint", { name })
      : isSelf ? tx("removeHintSelf") : tx("removeHint", { name });

  const primary = pill("primary");
  const outline = pill("outline");
  const red = "#B42318";
  const brandTint = `color-mix(in srgb, ${BRAND} 10%, ${PAGE_BG})`;
  const external = !!profileUrl && /^https?:\/\//i.test(profileUrl);

  return createPortal(
    <>
      <div
        className={`fixed inset-0 z-[120] transition-opacity duration-300 motion-reduce:transition-none ${shown ? "opacity-100" : "opacity-0"}`}
        style={{ background: "rgba(10,10,10,0.32)" }}
        onClick={() => { if (!removing) onClose(); }}
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={trapTab}
        className={`fixed inset-x-0 bottom-0 z-[120] flex max-h-[88vh] flex-col overflow-y-auto rounded-t-[20px] transition-transform duration-300 ease-out motion-reduce:transition-none md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[440px] md:rounded-none ${shown ? "translate-y-0 md:translate-x-0" : "translate-y-full md:translate-x-full md:translate-y-0"}`}
        style={{ background: PAGE_BG, color: TEXT, boxShadow: "-16px 0 40px rgba(10,10,10,0.14)" }}
      >
        {/* Brand-tinted band with the avatar overlapping its bottom edge. */}
        <div className="relative h-[112px] shrink-0" style={{ background: brandTint }}>
          <span aria-hidden="true" className="absolute left-1/2 top-2 h-1 w-9 -translate-x-1/2 rounded-full md:hidden" style={{ background: tone(18) }} />
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            disabled={removing}
            aria-label={tx("close")}
            className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full cursor-pointer disabled:cursor-not-allowed"
            style={{ background: PAGE_BG, color: TEXT, boxShadow: "0 1px 3px rgba(10,10,10,0.1)" }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
          </button>
          <span className="absolute -bottom-9 left-7 rounded-full p-1" style={{ background: PAGE_BG }}>
            <UserAvatar user={host.user} className="h-[68px] w-[68px] text-[22px]" />
          </span>
        </div>

        <div className="flex flex-1 flex-col gap-5 px-7 pb-6 pt-12">
          <div className="flex flex-col gap-[3px]">
            <h2 id={titleId} className="text-[21px] font-bold tracking-[-0.01em]" style={{ color: TEXT }}>{name}</h2>
            <p className="text-[13.5px]" style={{ color: tone(58) }}>
              {[usertag ? `@${usertag}` : null, roleLine].filter(Boolean).join(" · ")}
            </p>
            {isOwner && <p className="text-[12.5px]" style={{ color: tone(58) }}>{tx("ownerPays")}</p>}
          </div>

          {(onMessage || profileUrl) && (
            <div className={`grid gap-2 ${onMessage && profileUrl ? "grid-cols-2" : "grid-cols-1"}`}>
              {onMessage && (
                <button type="button" onClick={onMessage} className={`${primary.className} w-full`} style={primary.style}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
                  {tx("message")}
                </button>
              )}
              {profileUrl && (
                <a
                  href={profileUrl}
                  {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  className={`${outline.className} w-full no-underline`}
                  style={outline.style}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
                  {tx("viewProfile")}
                </a>
              )}
            </div>
          )}

          {itemRole ? (
            <div className="flex flex-col gap-4">
              {isOwner ? (
                <p className="text-[13px] leading-relaxed" style={{ color: tone(64) }}>{tr("ownerEverything")}</p>
              ) : (
                <>
                  {roleOptions && (
                    <ItemRoleRadioList
                      label={tr("roleLabel")}
                      options={roleOptions}
                      value={itemRole}
                      disabled={!onChangeRole || removing}
                      onChange={(v) => onChangeRole?.(v as AssignableEventRole)}
                    />
                  )}
                  {roleLists && (
                    <ItemRoleCapabilityList
                      title={tr("canTitle")}
                      can={roleLists.can}
                      cannot={roleLists.cannot}
                      cannotLabel={tr("cannotLabel")}
                      note={tr("seesEverything")}
                    />
                  )}
                </>
              )}
              {helpUrl && (
                <a href={helpUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center text-[13px] font-semibold underline-offset-2 hover:underline" style={{ color: BRAND }}>
                  {tr("whatEachRoleDoes")}
                </a>
              )}
            </div>
          ) : (
          <section aria-label={tx("fullAccess")} className="overflow-hidden rounded-2xl border" style={{ borderColor: HAIRLINE }}>
            <div className="flex items-center gap-3 px-4 py-3.5" style={{ borderBottom: `1px solid ${HAIRLINE_SOFT}` }}>
              <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]" style={{ background: brandTint, color: BRAND }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></svg>
              </span>
              <span className="flex flex-col gap-px">
                <b className="text-[14px]" style={{ color: TEXT }}>{tx("fullAccess")}</b>
                <span className="text-[12.5px]" style={{ color: tone(60) }}>{tx("fullAccessBody")}</span>
              </span>
            </div>
            <ul className="m-0 grid list-none grid-cols-2 gap-x-3 gap-y-2.5 px-4 py-3.5 text-[13px]">
              {access.map((label) => (
                <li key={label} className="flex items-center gap-2" style={{ color: TEXT }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#1F7A4D" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0"><path d="M20 6 9 17l-5-5" /></svg>
                  {label}
                </li>
              ))}
            </ul>
          </section>
          )}

          {error && <p role="alert" className="text-[12.5px] text-red-600">{error}</p>}

          {canRemove && (
            <div className="mt-auto flex flex-col gap-1.5">
              {confirming ? (
                <div
                  className="flex flex-col gap-3 rounded-2xl border p-4"
                  style={{ borderColor: `color-mix(in srgb, ${red} 24%, ${PAGE_BG})`, background: `color-mix(in srgb, ${red} 4%, ${PAGE_BG})` }}
                >
                  <p className="text-[14px] font-semibold" style={{ color: TEXT }}>{confirmTitle}</p>
                  <p className="text-[13px] leading-relaxed" style={{ color: tone(68) }}>{confirmBody}</p>
                  {roleWarning && (
                    <p className="rounded-xl px-3 py-2.5 text-[12.5px] leading-relaxed" style={{ background: "rgba(183,121,31,0.1)", color: TEXT }}>
                      {roleWarning}
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <button ref={cancelRef} type="button" onClick={() => setConfirming(false)} disabled={removing} className={outline.className} style={outline.style}>
                      {tc("cancel")}
                    </button>
                    <button
                      type="button"
                      onClick={onConfirmRemove}
                      disabled={removing}
                      className="inline-flex h-11 items-center justify-center px-4 text-[13.5px] font-semibold cursor-pointer hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                      style={{ background: red, color: "#fff", borderRadius: "var(--button-radius, 999px)" }}
                    >
                      {removing ? tc("removing") : removeLabel}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setConfirming(true)}
                    className="inline-flex h-11 w-full items-center justify-center border text-[14px] font-semibold cursor-pointer hover:bg-[rgba(180,35,24,0.05)]"
                    style={{ background: PAGE_BG, color: red, borderColor: `color-mix(in srgb, ${red} 28%, ${PAGE_BG})`, borderRadius: "var(--button-radius, 999px)" }}
                  >
                    {removeLabel}
                  </button>
                  {removeHint && <span className="text-center text-[12px]" style={{ color: tone(55) }}>{removeHint}</span>}
                </>
              )}
            </div>
          )}
        </div>
      </aside>
    </>,
    document.body,
  );
}

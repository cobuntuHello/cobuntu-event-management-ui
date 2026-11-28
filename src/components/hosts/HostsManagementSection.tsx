"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useEventManagementConfig } from "../../config";
import { useEventT } from "../../create-wizard/i18n";
import type { Host } from "./HostChip";
import { AddMemberAsHostModal } from "./AddMemberAsHostModal";
import { HostPanel } from "./HostPanel";
import { PromoteAttendeeModal } from "../PromoteAttendeeModal";
import { EmptyState, HostsIcon, ManageSectionHeader } from "@cobuntu/management-ui-shared";
import { UserAvatarFallback } from "../../ui/user-avatar-fallback";
import type { ViewKey } from "../../page/sections/SectionsNav";
import { ManageCard, ColumnHeader, Chevron, pill, tone, TEXT, HAIRLINE_SOFT, ROW_HOVER } from "../manageTable";

/**
 * Single shared host-management surface used by admin + community-app.
 *
 * Header: the standard tab header ("Hosts" + count, one line, actions on the
 * right): "Promote attendee" (outline, only when someone is eligible) and
 * "Add host" (primary). Hidden when canManage=false or the event is past.
 *
 * Below: the hosts as a table card (HOST / ROLE). EACH ROW IS A BUTTON that
 * opens the host panel (HostPanel): who they are, Message, View profile, what
 * a host can do here, and at the bottom "Remove from hosts" (or "Demote to
 * attendee") behind an in-panel confirm with context-aware copy:
 *   - If the target also holds EVENTS_MANAGE_LISTINGS in the event's linked
 *     community, the confirm explains the removal is largely aesthetic (they
 *     keep management via the role).
 *   - If the operator is removing themselves, it rephrases in the second
 *     person.
 *
 * No Remove on the rows any more: a destructive action one tap from a list,
 * while the row answered nothing a host opens a co-host for, was the wrong
 * way round.
 *
 * Creator-immutability is enforced both in the UI (the owner of a user-owned
 * event has no Remove in their panel) and on the BE (DELETE returns 403
 * EVENT_CREATOR_IMMUTABLE).
 */

/** The tabs every host gets when the host app passes no slots (see visibleViews). */
const BASE_HOST_VIEWS: readonly ViewKey[] = ["overview", "details", "pricing", "hosts", "attendees", "agenda", "activity"];

export interface HostsManagementSectionProps {
    event: {
        id: string;
        /** NULL = user-owned event (creator immutable). NOT NULL = community-owned. */
        communityId: string | null;
        createdByUserId: string;
        endDate?: string | Date | null;
    };
    communityTag: string;
    /** Display name of the linked community ("PBN | Porto Business Network"). Used in the confirm-removal warning. */
    communityName?: string;
    /** Whether the current user can mutate (is_host OR EVENTS_MANAGE_LISTINGS). */
    canManage: boolean;
    /** The signed-in user's id. Marks "You", hides Message on yourself, and voices the removal warning. */
    currentUserId?: string;
    /**
     * Optional override for the list of paid attendees eligible to be
     * promoted to host. If omitted, the section fetches its own list.
     */
    eligibleAttendees?: PromoteEligibleAttendee[];
    /**
     * The tabs a host gets on this event's manage page (EventManagePage passes
     * its own visibleViews). The host panel's Access list is built from it, so
     * it never claims a tab (Ledger, Affiliates, Reviews) the host app does not
     * render. Omitted: the tabs every host gets with no host-app slots.
     */
    hostViews?: readonly ViewKey[];
}

export interface PromoteEligibleAttendee {
    id: string;
    userId?: string | null;
    name?: string;
    usertag?: string | null;
    email?: string | null;
    profileImage?: string | null;
    tier?: { id: string; name: string } | null;
}

interface Attendee {
    id: string;
    userId: string | null;
    status: string;
    user?: { id: string; name?: string | null; usertag?: string | null; profileImage?: string | null; email?: string | null };
}

/*
 * One grid for both layouts. Phone: avatar | name with the role under it |
 * chevron. Desktop (md+): HOST | ROLE | chevron, the handle under the name.
 * The role cell MOVES between the two by placement rather than being drawn
 * twice.
 */
// Cells placed with one grid-area per breakpoint (see the attendee rows in
// AttendeesAndInvitationsSection: span utilities reset the start lines).
const HOST_GRID = "grid grid-cols-[52px_minmax(0,1fr)_16px] md:grid-cols-[40px_minmax(0,1fr)_180px_20px] md:gap-x-4";
const HOST_HEADER_GRID = "md:grid-cols-[40px_minmax(0,1fr)_180px_20px] md:gap-x-4";

export function HostsManagementSection({
    event,
    communityTag,
    communityName,
    canManage,
    currentUserId,
    eligibleAttendees: eligibleAttendeesProp,
    hostViews = BASE_HOST_VIEWS,
}: HostsManagementSectionProps) {
    const config = useEventManagementConfig();
    const tx = useEventT("eventsUi.manageUi.hostsManagementSection");
    const UserAvatar = config.UserAvatar ?? UserAvatarFallback;
    const [hosts, setHosts] = useState<Host[]>([]);
    const [attendees, setAttendees] = useState<Attendee[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [addOpen, setAddOpen] = useState(false);
    const [promoteOpen, setPromoteOpen] = useState(false);
    /*
     * The host whose panel is open. Held as the object, not looked up by id:
     * removal drops the row optimistically, and the panel must stay on screen
     * (showing the error) if the server then refuses.
     */
    const [panelHost, setPanelHost] = useState<Host | null>(null);
    const [removeError, setRemoveError] = useState<string | null>(null);
    const [removeSubmitting, setRemoveSubmitting] = useState(false);

    const isUserOwned = event.communityId === null;
    const isPastEvent = useMemo(() => {
        if (!event.endDate) return false;
        return new Date(event.endDate) < new Date();
    }, [event.endDate]);

    const refresh = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const headers = config.authHeaders();
            const [hostsRes, attendeesRes] = await Promise.all([
                fetch(`${config.apiBaseUrl}/api/events/${event.id}/hosts`, { headers }),
                /*
                 * COMMUNITY-SCOPED. This called /api/events/:id/attendees,
                 * which is not a route -- the real one lives under the
                 * community. It 404'd on every load of this tab, silently:
                 * the .catch(() => null) and the `attendeesRes?.ok` guard below
                 * turn a missing list into an empty one, so "promote an
                 * attendee to host" simply offered nobody and looked like an
                 * event with no attendees.
                 */
                fetch(`${config.apiBaseUrl}/api/communities/${communityTag}/events/${event.id}/attendees`, { headers })
                    .catch(() => null),
            ]);
            if (!hostsRes.ok) throw new Error(tx("failedToLoad"));
            const hostsData = await hostsRes.json();
            setHosts(Array.isArray(hostsData) ? hostsData : hostsData?.hosts || []);
            if (attendeesRes?.ok) {
                const aData = await attendeesRes.json();
                const raw = Array.isArray(aData) ? aData : aData?.attendees || [];
                setAttendees(raw);
            }
        } catch (e: any) {
            setError(e?.message || tx("failedToLoad"));
        } finally {
            setLoading(false);
        }
    }, [event.id, config, tx]);

    useEffect(() => {
        void refresh();
    }, [refresh]);

    const hostUserIds = useMemo(() => hosts.map((h) => h.userId), [hosts]);

    // Only attendances with a "live" status drive the "Demote to attendee"
    // wording. A CANCELLED or REJECTED row is technically still there,
    // but demoting onto it produces no meaningful preserved registration —
    // the host's removal should read as "Remove" in that case. APPROVED
    // and PENDING are the two statuses that mean the person is actually
    // (or about to be) attending; only those drive the demote label.
    const attendanceByUserId = useMemo(() => {
        const m = new Map<string, Attendee>();
        for (const a of attendees) {
            // BE's normalizeAttendees nests the real user UUID under
            // `user.id` and sets top-level `userId` to null. Try both.
            const uid = (a as any).userId || a.user?.id;
            if (!uid) continue;
            const s = (a.status || "").toUpperCase();
            if (s === "APPROVED" || s === "PENDING") m.set(uid, a);
        }
        return m;
    }, [attendees]);

    const eligibleAttendees: PromoteEligibleAttendee[] = useMemo(() => {
        if (eligibleAttendeesProp) return eligibleAttendeesProp;
        const hostUserIdSet = new Set(hostUserIds);
        return attendees
            .map((a) => {
                const uid = (a as any).userId || a.user?.id || null;
                return { a, uid };
            })
            .filter(({ a, uid }) => a.status === "APPROVED" && uid && !hostUserIdSet.has(uid))
            .map(({ a, uid }) => ({
                id: a.id,
                userId: uid,
                name: a.user?.name || tx("unknown"),
                usertag: a.user?.usertag || undefined,
                email: a.user?.email || undefined,
                profileImage: a.user?.profileImage || undefined,
            }));
    }, [eligibleAttendeesProp, attendees, hostUserIds]);

    /** The owner of a user-owned event: receives the payments, cannot be removed. */
    const isOwner = (h: Host) => isUserOwned && h.userId === event.createdByUserId;

    async function performRemove(host: Host) {
        setRemoveSubmitting(true);
        setRemoveError(null);
        // Optimistic: drop the row immediately. Restore on error.
        const before = hosts;
        setHosts((curr) => curr.filter((h) => h.id !== host.id));
        try {
            const res = await fetch(
                `${config.apiBaseUrl}/api/events/${event.id}/hosts/${host.userId}`,
                { method: "DELETE", headers: config.authHeaders() },
            );
            if (!res.ok) {
                setHosts(before);
                const body = await res.json().catch(() => null);
                if (res.status === 403 && body?.code === "EVENT_CREATOR_IMMUTABLE") {
                    setRemoveError(tx("creatorImmutable"));
                } else {
                    setRemoveError(body?.error || body?.message || tx("failedToRemoveStatus", { status: res.status }));
                }
                return;
            }
            setPanelHost(null);
            // Pull fresh — attendances may have flipped (demote keeps the row).
            void refresh();
        } catch (e: any) {
            setHosts(before);
            setRemoveError(e?.message || tx("failedToRemove"));
        } finally {
            setRemoveSubmitting(false);
        }
    }

    function closePanel() {
        if (removeSubmitting) return;
        setPanelHost(null);
        setRemoveError(null);
    }

    const showActionButtons = canManage && !isPastEvent;
    const outline = pill("outline");
    const primary = pill("primary");

    return (
        <section>
            <ManageSectionHeader
                title={tx("title")}
                count={loading ? null : hosts.length}
                subtitle={tx("subtitleOpen")}
                actions={showActionButtons ? (
                    <>
                        {eligibleAttendees.length > 0 && (
                            <button type="button" onClick={() => setPromoteOpen(true)} className={outline.className} style={outline.style}>
                                {tx("promoteAttendee")}
                            </button>
                        )}
                        <button type="button" onClick={() => setAddOpen(true)} className={primary.className} style={primary.style}>
                            {tx("addHost")}
                        </button>
                    </>
                ) : undefined}
            />

            {hosts.length === 0 && !loading ? (
                /* The shared empty card stands on its own: no list card around it. */
                <EmptyState
                    icon={<HostsIcon />}
                    title={tx("emptyTitle")}
                    body={isUserOwned
                        ? tx("emptyBodyUserOwned")
                        : tx("emptyBodyCommunity")}
                />
            ) : (
                <ManageCard>
                    {loading ? (
                        <p className="px-6 py-12 text-center text-[12.5px]" style={{ color: tone(50) }}>{tx("loading")}</p>
                    ) : (
                        <>
                            <ColumnHeader className={HOST_HEADER_GRID}>
                                <span className="col-span-2">{tx("colHost")}</span>
                                <span>{tx("colRole")}</span>
                                <span />
                            </ColumnHeader>
                            <ul>
                                {hosts.map((h, i) => {
                                    const self = !!currentUserId && h.userId === currentUserId;
                                    return (
                                        <li key={h.id} style={i > 0 ? { borderTop: `1px solid ${HAIRLINE_SOFT}` } : undefined}>
                                            <button
                                                type="button"
                                                aria-haspopup="dialog"
                                                onClick={() => { setRemoveError(null); setPanelHost(h); }}
                                                className={`group ${HOST_GRID} min-h-[64px] w-full items-center px-4 py-2.5 text-left cursor-pointer outline-none transition-colors md:px-5 md:py-3.5 ${ROW_HOVER}`}
                                            >
                                                <span className="self-center [grid-area:1/1/3/2] md:[grid-area:1/1/2/2]">
                                                    <UserAvatar user={h.user} className="w-10 h-10" />
                                                </span>
                                                <span className="block min-w-0 [grid-area:1/2/2/3]">
                                                    <span className="block truncate text-[14px] font-semibold" style={{ color: TEXT }}>
                                                        {h.user.name || tx("unknown")}
                                                        {self && <span className="font-medium" style={{ color: tone(52) }}>{" · "}{tx("you")}</span>}
                                                    </span>
                                                    {h.user.usertag && (
                                                        <span className="hidden truncate text-[12.5px] md:block" style={{ color: tone(58) }}>@{h.user.usertag}</span>
                                                    )}
                                                </span>
                                                <span className="block truncate text-[12.5px] [grid-area:2/2/3/3] md:[grid-area:1/3/2/4] md:text-[13.5px]" style={{ color: TEXT }}>
                                                    <span className="opacity-60 md:opacity-100">{isOwner(h) ? tx("roleOwner") : tx("roleCoHost")}</span>
                                                </span>
                                                <Chevron className="self-center [grid-area:1/3/3/4] md:[grid-area:1/4/2/5]" />
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        </>
                    )}
                </ManageCard>
            )}

            {error && (
                <p className="mt-3 text-[12px] text-red-600">{error}</p>
            )}

            {panelHost && (
                <HostPanel
                    host={panelHost}
                    onClose={closePanel}
                    isOwner={isOwner(panelHost)}
                    isSelf={!!currentUserId && panelHost.userId === currentUserId}
                    hasAttendance={attendanceByUserId.has(panelHost.userId)}
                    // Today's rules, unchanged: anyone who may manage hosts may
                    // take one off (themselves included, with the role warning),
                    // except the owner of a user-owned event, and nobody once the
                    // event has ended.
                    canRemove={canManage && !isPastEvent && !isOwner(panelHost)}
                    onConfirmRemove={() => void performRemove(panelHost)}
                    removing={removeSubmitting}
                    error={removeError}
                    communityName={communityName}
                    hostViews={hostViews}
                    // No DM to yourself; no button at all when the host app has no messaging.
                    onMessage={config.onMessageUser && !(currentUserId && panelHost.userId === currentUserId)
                        ? () => config.onMessageUser!(panelHost.userId)
                        : undefined}
                    profileUrl={panelHost.user.usertag && config.memberProfileUrl
                        ? config.memberProfileUrl(panelHost.user.usertag)
                        : null}
                />
            )}

            <AddMemberAsHostModal
                eventId={event.id}
                communityTag={communityTag}
                excludeUserIds={hostUserIds}
                open={addOpen}
                onClose={() => setAddOpen(false)}
                onAdded={() => {
                    setAddOpen(false);
                    void refresh();
                }}
            />

            <PromoteAttendeeModal
                eventId={event.id}
                eligibleAttendees={eligibleAttendees as any}
                open={promoteOpen}
                onClose={() => setPromoteOpen(false)}
                onPromoted={() => {
                    setPromoteOpen(false);
                    void refresh();
                }}
            />
        </section>
    );
}

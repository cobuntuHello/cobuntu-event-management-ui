"use client";

import { useEffect, useMemo, useState } from "react";
import { HostsManagementSection } from "@cobuntu/event-management-ui";
import { getEventManagementConfig, getEventManageClient } from "../../config";
import { storefrontListing } from "../helpers";
import type { ViewKey } from "../sections/SectionsNav";


interface Props {
    event: any;
    communityTag: string;
    eventId: string;
    /** No-op now — the shared section self-refreshes. Kept for prop compat. */
    onUpdate?: () => void;
    /** No-op now — the shared section surfaces errors inline. Kept for prop compat. */
    showToast?: (msg: string) => void;
    /** The tabs this page gives a host, for the host panel's Access list. */
    hostViews?: readonly ViewKey[];
}

/**
 * Hosts management view — thin wrapper around the shared
 * `HostsManagementSection` from @cobuntu/event-management-ui.
 *
 * Fetches the signed-in user once on mount so the section can
 * detect self-removal and rephrase the confirm-removal warning in the
 * second person ("You'll still…" vs "[Name] will still…"). Community
 * name is derived from the event payload's communities[] relation
 * (already loaded by the parent page; no extra fetch needed), and so is
 * the roster (`event.attendees`, the manage view), which drives "Promote
 * attendee".
 *
 * The page-level layout gates access to hosts + leaders, so canManage
 * is true whenever this component renders.
 */
export function HostsView({ event, communityTag, eventId, hostViews }: Props) {
    const [currentUserId, setCurrentUserId] = useState<string | undefined>(undefined);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                // Whatever the host app uses for auth: the admin sends a
                // Bearer header, the community app sends nothing and relies
                // on its same-origin session cookie. The old "no header, no
                // request" guard meant the community app never knew who was
                // looking, so your own host panel offered to message you and
                // spoke of you in the third person. Default credentials on
                // purpose: same-origin sends the cookie, and the admin's
                // cross-origin Bearer call must not ask for credentials.
                const headers = getEventManagementConfig().authHeaders();
                const res = await getEventManageClient().fetch("viewer.me", { communityTag }, { headers });
                if (!res.ok || cancelled) return;
                const data = await res.json();
                // The app answers { user: { id } } (older gateways { id }); the partner { profile: { id } }.
                const userId = data?.user?.id || data?.profile?.id || data?.id;
                if (userId) setCurrentUserId(userId);
            } catch { /* silent — currentUserId stays undefined → no self-voice warning */ }
        })();
        return () => { cancelled = true; };
    }, []);

    const communityName = useMemo<string | undefined>(() => {
        // This community's row, not whichever came first (Premium multi-community).
        const row = storefrontListing(event, communityTag);
        const c = row?.community || row;
        return c?.name;
    }, [event?.communities, communityTag]);

    return (
        <HostsManagementSection
            event={{
                id: event?.id || eventId,
                communityId: event?.communityId ?? null,
                createdByUserId: event?.createdByUserId,
                endDate: event?.endDate ?? null,
            }}
            communityTag={communityTag}
            communityName={communityName}
            canManage={true}
            currentUserId={currentUserId}
            attendees={Array.isArray(event?.attendees) ? event.attendees : undefined}
            hostViews={hostViews}
        />
    );
}

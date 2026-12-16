"use client";

import { useEffect, useMemo, useState } from "react";
import { useEventManagementConfig, useEventManageClient } from "../config";
import { useEventT } from "../create-wizard/i18n";
import { UserAvatarFallback } from "../ui/user-avatar-fallback";
import { AttendeesActionModalShell } from "./attendees-action/AttendeesActionModalShell";
import { UserPlus } from "lucide-react";
import { MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";

type Attendee = {
    id: string;
    /**
     * The buyer's `users.id`. May be at the top level (consumers that
     * pre-shape the row) OR nested under `user.id` (the BE's
     * normalizeAttendees output puts it there). `resolvedUserId()` below
     * tries both before falling back to null.
     */
    userId?: string | null;
    user?: { id?: string | null; name?: string | null; usertag?: string | null; profileImage?: string | null; email?: string | null };
    name?: string;
    firstName?: string;
    /** Nullable because BE-returned guest-attendances have no usertag. */
    usertag?: string | null;
    email?: string | null;
    profileImage?: string | null;
    status?: string | null;
    tier?: { id: string; name: string } | null;
};

/**
 * Resolve the real `users.id` for an attendee row. The BE's
 * normalizeAttendees shape returns `userId: null` and the actual id at
 * `user.id`; flat-shape consumers may set `userId` at the top level.
 * Previously this code fell back to `picked.id` (the attendance row
 * UUID), which is NOT a users.id and caused a FK violation on
 * event_hosts.userId (Slack alert 2026-06-18 13:32).
 */
function resolvedUserId(attendee: Attendee): string | null {
    return attendee.userId || attendee.user?.id || null;
}

export interface PromoteAttendeeModalProps {
    eventId: string;
    /** The page's community: unused by the app's route, needed on a partner site. */
    communityTag?: string;
    /**
     * The list of attendees eligible to be promoted. The consumer is
     * responsible for filtering — typical filter is APPROVED + paid +
     * not-already-a-host. The modal renders this list verbatim.
     */
    eligibleAttendees: Attendee[];
    /**
     * When set, skips the picker and jumps directly to the confirm
     * screen for this attendee. Used when the promote action is
     * launched from the per-attendee drawer (the user already chose).
     */
    preselected?: Attendee | null;
    open: boolean;
    onClose: () => void;
    /**
     * Fired after a successful POST. The consumer should refresh its
     * hosts list (and optionally show a toast).
     */
    onPromoted: (attendee: Attendee) => void;
}

/**
 * Promote-attendee-to-host modal — restructured 2026-06-17 to ride on
 * the shared `attendees-action/` primitives (same `AttendeesActionModalShell`
 * used by admin's redesigned Add + Invite modals), so all event-host
 * actions render with one visual language.
 *
 * Posts to `/api/events/:eventId/hosts` with `{ coHostUserId }`. Backed
 * by `HostService.addCoHost` which is idempotent on the
 * `(eventId, userId)` unique constraint (HTTP 409 surfaces "already a
 * host"; the consumer's refresh reconciles).
 *
 * Differs from the legacy "Add host" path (which searches all users +
 * bypasses payment). This flow promotes an *attendee* who already paid,
 * so the host displays as host AND the original payment is kept on
 * file — the client's "everyone pays" requirement.
 *
 * Two states inside the same shell:
 *   - picker  → search + tap-to-select from the eligible list
 *   - confirm → selected attendee card + Promote CTA in the footer
 * Preselected callers skip the picker.
 */
export function PromoteAttendeeModal({
    eventId,
    communityTag = "",
    eligibleAttendees,
    preselected,
    open,
    onClose,
    onPromoted,
}: PromoteAttendeeModalProps) {
    const client = useEventManageClient();
    const config = useEventManagementConfig();
    const tx = useEventT("eventsUi.manageUi.promoteAttendeeModal");
    const UserAvatar = config.UserAvatar ?? UserAvatarFallback;
    const [picked, setPicked] = useState<Attendee | null>(null);
    const [query, setQuery] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (open) {
            setPicked(preselected ?? null);
            setQuery("");
            setError(null);
        }
    }, [open, preselected?.id]);

    const filtered = useMemo(() => {
        if (!query.trim()) return eligibleAttendees;
        const q = query.trim().toLowerCase();
        return eligibleAttendees.filter((a) => {
            const hay = `${a.name || ""} ${a.usertag || ""} ${a.email || ""}`.toLowerCase();
            return hay.includes(q);
        });
    }, [query, eligibleAttendees]);

    async function confirm() {
        if (!picked) return;
        const userId = resolvedUserId(picked);
        if (!userId) {
            setError(tx("errNoUser"));
            return;
        }
        setSubmitting(true);
        setError(null);
        try {
            const res = await client.fetch("hosts.add", { communityTag, eventId }, {
                method: "POST",
                headers: { "Content-Type": "application/json", ...config.authHeaders() },
                body: JSON.stringify({ coHostUserId: userId }),
            });
            if (!res.ok) {
                if (res.status === 409) {
                    setError(tx("errAlreadyHost"));
                } else if (res.status === 403) {
                    setError(tx("errOnlyCreator"));
                } else {
                    const body = await res.json().catch(() => null);
                    setError(body?.message || tx("errFailed", { status: res.status }));
                }
                return;
            }
            onPromoted(picked);
            onClose();
        } catch (e: any) {
            setError(e?.message || tx("errNetwork"));
        } finally {
            setSubmitting(false);
        }
    }

    const subtitle = picked
        ? tx("subtitlePicked")
        : tx("subtitlePick");

    return (
        <AttendeesActionModalShell
          icon={<UserPlus />}
            isOpen={open}
            onClose={onClose}
            title={tx("title")}
            subtitle={subtitle}
            unsavedCount={picked && !preselected ? 1 : 0}
            footer={
                <div className="flex items-center justify-between gap-3">
                    {picked ? (
                        <>
                            {!preselected ? (
                                <button
                                    onClick={() => setPicked(null)}
                                    disabled={submitting}
                                    className={`hidden sm:inline-flex ${MODAL_BUTTON_SECONDARY}`} style={MODAL_BUTTON_SECONDARY_STYLE}
                                >
                                    {tx("back")}
                                </button>
                            ) : (
                                <button
                                    onClick={onClose}
                                    disabled={submitting}
                                    className={`hidden sm:inline-flex ${MODAL_BUTTON_SECONDARY}`} style={MODAL_BUTTON_SECONDARY_STYLE}
                                >
                                    {tx("cancel")}
                                </button>
                            )}
                            <button
                                onClick={confirm}
                                disabled={submitting}
                                className={`flex-1 sm:flex-none ${MODAL_BUTTON_PRIMARY}`} style={MODAL_BUTTON_PRIMARY_STYLE}
                            >
                                {submitting ? tx("promoting") : tx("promote")}
                            </button>
                        </>
                    ) : (
                        <>
                            <span className="text-[13px] text-zinc-500 hidden sm:inline">
                                {eligibleAttendees.length === 0
                                    ? tx("noEligible")
                                    : tx("eligibleCount", { count: eligibleAttendees.length })}
                            </span>
                            <button
                                onClick={onClose}
                                className={`ml-auto ${MODAL_BUTTON_SECONDARY}`} style={MODAL_BUTTON_SECONDARY_STYLE}
                            >
                                {tx("cancel")}
                            </button>
                        </>
                    )}
                </div>
            }
        >
            <div className="px-5 sm:px-6 py-5">
                {picked ? (
                    /* Confirm step */
                    <div className="space-y-4">
                        <div className="flex items-center gap-3 p-4 rounded-xl border border-zinc-200 bg-zinc-50">
                            <UserAvatar
                                user={{
                                    name: picked.name,
                                    usertag: picked.usertag,
                                    email: picked.email || undefined,
                                    profileImage: picked.profileImage || undefined,
                                    id: picked.id,
                                }}
                                className="w-12 h-12"
                            />
                            <div className="min-w-0 flex-1">
                                <p className="text-[14px] font-semibold text-zinc-900 truncate">{picked.name || tx("unknown")}</p>
                                {picked.usertag && <p className="text-[12px] text-zinc-500 truncate">@{picked.usertag}</p>}
                                {picked.tier?.name && (
                                    <span className="inline-block mt-1.5 text-[10px] font-medium px-2 py-0.5 rounded bg-zinc-100 text-zinc-600">
                                        {picked.tier.name}
                                    </span>
                                )}
                            </div>
                        </div>

                        <div className="rounded-xl bg-zinc-50 border border-zinc-100 p-3 text-[12px] text-zinc-600 leading-relaxed">
                            <p className="font-medium text-zinc-800 mb-1">{tx("whatNext")}</p>
                            <ul className="space-y-1 list-disc list-inside [&>li]:pl-0">
                                <li>{tx("next1")}</li>
                                <li>{tx("next2")}</li>
                                <li>{tx("next3")}</li>
                            </ul>
                        </div>

                        {error && (
                            <p className="text-[12px] text-red-600">{error}</p>
                        )}
                    </div>
                ) : (
                    /* Picker step */
                    <div className="space-y-3">
                        <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2.5">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-zinc-400 shrink-0">
                                <circle cx="11" cy="11" r="8" />
                                <line x1="21" y1="21" x2="16.65" y2="16.65" />
                            </svg>
                            <input
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                placeholder={tx("searchPlaceholder")}
                                className="flex-1 min-w-0 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none bg-transparent"
                            />
                        </div>

                        <div className="rounded-xl border border-zinc-100 divide-y divide-zinc-100 max-h-[380px] overflow-y-auto">
                            {filtered.length === 0 ? (
                                <p className="px-4 py-8 text-center text-[12px] text-zinc-400">
                                    {eligibleAttendees.length === 0 ? tx("noPaidAttendees") : tx("noMatches")}
                                </p>
                            ) : (
                                filtered.map((a) => (
                                    <button
                                        key={a.id}
                                        onClick={() => setPicked(a)}
                                        className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-zinc-50 text-left cursor-pointer"
                                    >
                                        <UserAvatar
                                            user={{
                                                name: a.name,
                                                usertag: a.usertag,
                                                email: a.email || undefined,
                                                profileImage: a.profileImage || undefined,
                                                id: a.id,
                                            }}
                                            className="w-8 h-8 shrink-0"
                                        />
                                        <div className="min-w-0 flex-1">
                                            <p className="text-[13px] font-medium text-zinc-900 truncate">{a.name || tx("unknown")}</p>
                                            {a.usertag ? (
                                                <p className="text-[11px] text-zinc-400 truncate">@{a.usertag}</p>
                                            ) : a.email ? (
                                                <p className="text-[11px] text-zinc-400 truncate">{a.email}</p>
                                            ) : null}
                                        </div>
                                        {a.tier?.name && (
                                            <span className="text-[10px] font-medium text-zinc-500 bg-zinc-100 px-2 py-0.5 rounded shrink-0">
                                                {a.tier.name}
                                            </span>
                                        )}
                                    </button>
                                ))
                            )}
                        </div>

                        {error && (
                            <p className="text-[12px] text-red-600">{error}</p>
                        )}
                    </div>
                )}
            </div>
        </AttendeesActionModalShell>
    );
}

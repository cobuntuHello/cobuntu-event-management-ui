"use client";

import { useState, useEffect } from "react";
import {
    SettingsDrawer as SharedSettingsDrawer,
    ApprovalModal,
    MemberAccessModal,
    useSettingsDrawerCopy,
    tierAccessSummary,
    toTierAccessValue,
    fetchMembershipTiers,
    type MemberAccessPatch,
    type MemberAccessState,
    type SettingsActionRow,
    type SettingsGroup,
    type SettingsRow,
} from "@cobuntu/management-ui-shared";
import { useEventManagementConfig, useUpdateEvent } from "../config";
import { useEventT } from "../create-wizard/i18n";
import { ViewabilityEditModal } from "./ViewabilityEditModal";
import { AccessibilityEditModal } from "./AccessibilityEditModal";
import { DistributionEditModal } from "./DistributionEditModal";
import { AfterCheckoutEditModal } from "./AfterCheckoutEditModal";
import { PrivacyEditModal, type PrivacyAxis } from "./PrivacyEditModal";
import { ATTENDEE_VISIBILITY_OPTIONS, LOCATION_VISIBILITY_OPTIONS } from "./EventForm";
import { Eye, MapPin } from "lucide-react";
import { RefundPolicyEditModal } from "./RefundPolicyEditModal";
import { eventHasPaidTier } from "../lib/paidEvent";

/**
 * The event manage page's Settings drawer.
 *
 * ── One drawer for events, products and courses (T-444) ─────────────────────
 *
 * The drawer itself is management-ui-shared's SettingsDrawer: grouped cards,
 * label left and value right, square edges, the same rows in the same order
 * with the same words as products and courses. This component only decides
 * WHICH rows an event has, what they say and which modal each one opens. The
 * export keeps its name and props so the apps that mount it need no change.
 *
 *   Who can find it   Visibility, Access
 *   Privacy           Guest list, Location
 *   Where people go   Landing page, After checkout
 *   How you sell      Approval, Refund policy
 *
 * ── Two kinds of event ──────────────────────────────────────────────────────
 *
 * A COMMUNITY's own event keeps its membership-tier pickers (Viewability and
 * Accessibility modals). A MEMBER's own event (no communityId) has no tiers:
 * who can see it and who can register open the shared MemberAccessModal, whose
 * "members" means the members of each community that lists it.
 *
 * ── Modals open ON TOP of the drawer ────────────────────────────────────────
 *
 * The shared drawer owns no form state and leaves Escape to whichever dialog
 * sits above it, so a row's modal opens over it and, once saved or cancelled,
 * the drawer is still there with the new value (the parent reloads the event
 * through `onSaved`). Each modal saves itself.
 */

type ModalKey =
    | "viewability"
    | "accessibility"
    | "member-view"
    | "member-buy"
    | "distribution"
    | "after-checkout"
    | "approval"
    | "refund-policy"
    | "privacy-guests"
    | "privacy-location"
    | null;

interface Props {
    event: any;
    communityTag: string;
    isOpen: boolean;
    /**
     * Shows the shared "this event has ended" note at the top of the drawer.
     * Settings stay editable: Visibility and the landing page still matter once
     * an event is over.
     */
    isPast?: boolean;
    /**
     * Hides the After checkout row. Only honoured on a payload that predates
     * `viewerCanConfigureAccess`: once the event read says who may change it,
     * the server's answer decides, and the row shows (locked when they may not).
     * Kept so the hosts that pass it keep compiling.
     */
    hideAfterCheckout?: boolean;
    /**
     * The community's membership tiers, for the access pickers. Fetched here
     * when not given.
     */
    membershipTiers?: { id: string; name: string }[];
    /** Tier ids currently granted each axis, from the listing. */
    viewTierIds?: string[];
    buyTierIds?: string[];
    onClose: () => void;
    onSaved: () => void;
    showToast: (msg: string) => void;
}

/** What every row has, before it is told whether it opens, is locked or is disabled. */
type RowBase = Pick<SettingsActionRow, "id" | "label" | "value" | "icon">;

/** Names of the communities that carry the event right now (an ACTIVE listing). */
export function activeListingNames(event: any): string[] {
    const rows: any[] = Array.isArray(event?.communities) ? event.communities : [];
    const names = rows
        .filter((c) => c?.status === "ACTIVE")
        .map((c) => (typeof c?.community?.name === "string" ? c.community.name.trim() : ""))
        .filter(Boolean);
    return Array.from(new Set(names));
}

/** The owning community's name, for "Applies on Finance Social Club." */
function owningCommunityName(event: any): string | null {
    const rows: any[] = Array.isArray(event?.communities) ? event.communities : [];
    const owning = rows.find((c) => c?.communityId && c.communityId === event?.communityId);
    const name = owning?.community?.name ?? (event?.hostCommunity?.id === event?.communityId ? event?.hostCommunity?.name : null);
    return typeof name === "string" && name.trim() ? name.trim() : null;
}

export function SettingsDrawer({
    event,
    communityTag,
    isOpen,
    isPast,
    hideAfterCheckout,
    membershipTiers: membershipTiersProp,
    viewTierIds,
    buyTierIds,
    onClose,
    onSaved,
    showToast,
}: Props) {
    const copy = useSettingsDrawerCopy("tickets");
    const updateEvent = useUpdateEvent();
    const tView = useEventT("eventsUi.manageUi.viewabilityEditModal");
    const tAccess = useEventT("eventsUi.manageUi.accessibilityEditModal");
    const tApproval = useEventT("eventsUi.manageUi.approvalEditModal");
    const tPrivacy = useEventT("eventsUi.manageUi.privacyEditModal");
    const tForm = useEventT("eventsUi.manageUi.eventForm");
    const { apiBaseUrl } = useEventManagementConfig();
    const [modal, setModal] = useState<ModalKey>(null);

    const isCommunityOwned = !!event?.communityId;

    /*
     * ── The drawer loads its own tiers ──────────────────────────────
     *
     * No consumer passes `membershipTiers`, so without this every access
     * picker said "This community has no membership tiers yet" for
     * communities with several. A member's own event has no tiers to load.
     */
    const [fetchedTiers, setFetchedTiers] = useState<{ id: string; name: string }[]>([]);
    useEffect(() => {
        if (membershipTiersProp || !isOpen || !communityTag || !isCommunityOwned) return;
        let cancelled = false;
        fetchMembershipTiers(apiBaseUrl, communityTag).then((tiers) => {
            if (!cancelled) setFetchedTiers(tiers);
        });
        return () => { cancelled = true; };
    }, [membershipTiersProp, isOpen, communityTag, apiBaseUrl, isCommunityOwned]);
    const membershipTiers = membershipTiersProp ?? fetchedTiers;

    // A closed drawer has no modal over it; the next opening starts clean.
    useEffect(() => {
        if (!isOpen) setModal(null);
    }, [isOpen]);

    /*
     * ── Who may change who can find it, and where people go ─────────
     *
     * On a community's own event: a leader holding EVENTS_MANAGE in the owning
     * community. A host may edit the event but not these, so they see them
     * locked, with one line saying who can. The event read answers in
     * `viewerCanConfigureAccess`; an older read only has
     * `viewerCanConfigureCommunity`, the same rule under its first name. Only
     * an explicit false locks: a payload that says neither keeps the rows
     * editable, and the server still refuses what it must.
     *
     * A member's own event is never locked here: whoever reaches this drawer
     * may edit the event, and on their own event that is the same thing.
     */
    const canConfigure = event?.viewerCanConfigureAccess ?? event?.viewerCanConfigureCommunity;
    const locked = isCommunityOwned && canConfigure === false;
    const flagsResolved = event?.viewerCanConfigureAccess !== undefined;
    const showAfterCheckout = flagsResolved || locked || !hideAfterCheckout;
    /*
     * The membership upsell is a community's offer, so it is for a community's
     * own event and a leader there. A payload without the flag gets the rule it
     * stands for.
     */
    const allowUpsell = event?.viewerCanUseUpsell ?? isCommunityOwned;

    const isPaid = eventHasPaidTier(event);
    const listedIn = activeListingNames(event);
    const memberState: MemberAccessState = {
        viewability: event?.viewability === "MEMBERS_ONLY" ? "MEMBERS_ONLY" : "PUBLIC",
        accessibility: event?.accessibility === "MEMBERS_ONLY" ? "MEMBERS_ONLY" : "PUBLIC",
        listed: event?.listed,
    };

    /** An action row, or the same row locked when this viewer may not change it. */
    function gated(row: RowBase, open: () => void, isLocked: boolean): SettingsRow {
        return isLocked ? { ...row, kind: "locked" } : { ...row, kind: "action", onClick: open };
    }

    const findRows: SettingsRow[] = isCommunityOwned
        ? [
            gated({
                id: "visibility",
                icon: "visibility",
                label: copy.rows.visibility,
                value: tierAccessSummary(toTierAccessValue(event?.viewability ?? "PUBLIC", viewTierIds), membershipTiers),
            }, () => setModal("viewability"), locked),
            gated({
                id: "access",
                icon: "access",
                label: copy.rows.access,
                value: tierAccessSummary(toTierAccessValue(event?.accessibility ?? "PUBLIC", buyTierIds), membershipTiers),
            }, () => setModal("accessibility"), locked),
        ]
        : [
            {
                kind: "action",
                id: "visibility",
                icon: "visibility",
                label: copy.rows.visibility,
                value: copy.memberVisibilityValue(memberState),
                onClick: () => setModal("member-view"),
            },
            {
                kind: "action",
                id: "access",
                icon: "access",
                label: copy.rows.access,
                value: copy.memberAccessValue(memberState),
                onClick: () => setModal("member-buy"),
            },
        ];

    const owningName = isCommunityOwned ? owningCommunityName(event) : null;
    const findHelper = isCommunityOwned
        ? (owningName ? copy.appliesOn(owningName) : undefined)
        : copy.memberHelper(listedIn);

    /*
     * ── Privacy: guest list and location ────────────────────────────
     *
     * Asked at creation until 16 Dec 2026, now set here. Never locked: it is
     * the host's own choice about their event, like Approval. An online-only
     * event has no physical address to hide, so its Location row is greyed out
     * with the reason instead of offering a choice that changes nothing.
     */
    const guestOption = ATTENDEE_VISIBILITY_OPTIONS.find((o) => o.value === (event?.attendeeVisibility || "PUBLIC"));
    const locationOption = LOCATION_VISIBILITY_OPTIONS.find((o) => o.value === (event?.locationVisibility || "PUBLIC"));
    const hasAddress = !!(typeof event?.physicalLocation === "string" && event.physicalLocation.trim())
        || (Array.isArray(event?.locations) && event.locations.length > 0);
    const privacyRows: SettingsRow[] = [
        {
            kind: "action",
            id: "privacy-guests",
            icon: <Eye size={18} strokeWidth={1.6} />,
            label: tPrivacy("guestListRow"),
            value: guestOption ? tForm(guestOption.labelKey) : "",
            onClick: () => setModal("privacy-guests"),
        },
        hasAddress
            ? {
                kind: "action",
                id: "privacy-location",
                icon: <MapPin size={18} strokeWidth={1.6} />,
                label: tPrivacy("locationRow"),
                value: locationOption ? tForm(locationOption.labelKey) : "",
                onClick: () => setModal("privacy-location"),
            }
            : {
                kind: "disabled",
                id: "privacy-location",
                icon: <MapPin size={18} strokeWidth={1.6} />,
                label: tPrivacy("locationRow"),
                value: tPrivacy("noAddress"),
            },
    ];

    const afterCheckoutValue =
        event?.afterCheckoutMode === "MEMBERSHIP_UPSELL" ? copy.values.membershipUpsell
            : event?.afterCheckoutMode === "EXTERNAL" ? copy.values.sendToPage
                : copy.values.normalConfirmation;

    const goRows: SettingsRow[] = [
        gated({
            id: "landing-page",
            icon: "landingPage",
            label: copy.rows.landingPage,
            value: event?.detailSource === "EXTERNAL" ? copy.values.ownPage : copy.values.cobuntuPage,
        }, () => setModal("distribution"), locked),
        ...(showAfterCheckout
            ? [gated({
                id: "after-checkout",
                icon: "afterCheckout",
                label: copy.rows.afterCheckout,
                value: afterCheckoutValue,
            }, () => setModal("after-checkout"), locked)]
            : []),
    ];

    /*
     * Refund policy is the seller's, on every paid event, a member's own
     * included. A free event has nothing to refund: the row stays, greyed out
     * with the reason, so it is clear where it will appear once a ticket costs
     * something.
     */
    const refundOff = !!event?.refundPolicy && typeof event.refundPolicy === "object"
        && (event.refundPolicy as Record<string, unknown>).customBuyerWindowDays === 0;
    const refundRow: SettingsRow = isPaid
        ? {
            kind: "action",
            id: "refund-policy",
            icon: "refundPolicy",
            label: copy.rows.refundPolicy,
            value: refundOff ? copy.values.noSelfServiceRefunds : copy.values.standardRefunds,
            onClick: () => setModal("refund-policy"),
        }
        : {
            kind: "disabled",
            id: "refund-policy",
            icon: "refundPolicy",
            label: copy.rows.refundPolicy,
            value: copy.values.addPaidFirst,
        };

    const sellRows: SettingsRow[] = [
        {
            kind: "action",
            id: "approval",
            icon: "approval",
            label: copy.rows.approval,
            value: copy.approvalValue(!!event?.requiresApproval),
            onClick: () => setModal("approval"),
        },
        refundRow,
    ];

    const groups: SettingsGroup[] = [
        {
            id: "find",
            title: copy.groups.find,
            helper: findHelper,
            lockedNote: locked ? copy.lockedNote : undefined,
            rows: findRows,
        },
        { id: "privacy", title: tPrivacy("groupTitle"), helper: tPrivacy("groupHelper"), rows: privacyRows },
        { id: "go", title: copy.groups.go, rows: goRows },
        { id: "sell", title: copy.groups.sell, rows: sellRows },
    ];

    function closeModal() {
        setModal(null);
    }

    function modalSaved() {
        // The modal already saved and said so. The parent reloads the event,
        // and the drawer underneath shows the new value.
        setModal(null);
        onSaved();
    }

    async function saveMemberAccess(patch: MemberAccessPatch, axis: "view" | "buy") {
        // Throws with the server's message; MemberAccessModal shows it and stays open.
        await updateEvent(communityTag, event.id, { ...patch });
        showToast(axis === "view" ? tView("updated") : tAccess("updated"));
        onSaved();
    }

    async function saveApproval(next: boolean) {
        await updateEvent(communityTag, event.id, { requiresApproval: next });
        showToast(next ? tApproval("nowNeedApproval") : tApproval("nowInstant"));
        onSaved();
    }

    // Each editor is gated exactly like the row that opens it, so a stale
    // `modal` can never show an editor whose save the server would refuse.
    const editable = isOpen && !locked;

    return (
        <>
            <SharedSettingsDrawer
                isOpen={isOpen}
                onClose={onClose}
                title={copy.title}
                note={isPast ? copy.endedNote : undefined}
                groups={groups}
            />

            {editable && isCommunityOwned && modal === "viewability" && (
                <ViewabilityEditModal
                    event={event}
                    communityTag={communityTag}
                    membershipTiers={membershipTiers}
                    initialTierIds={viewTierIds}
                    onClose={closeModal}
                    onSaved={modalSaved}
                    showToast={showToast}
                />
            )}
            {editable && isCommunityOwned && modal === "accessibility" && (
                <AccessibilityEditModal
                    event={event}
                    communityTag={communityTag}
                    membershipTiers={membershipTiers}
                    initialTierIds={buyTierIds}
                    // The ceiling: registering cannot be offered to people who
                    // cannot see the event in the first place.
                    viewTierIds={viewTierIds}
                    onClose={closeModal}
                    onSaved={modalSaved}
                    showToast={showToast}
                />
            )}
            {!isCommunityOwned && (
                <>
                    <MemberAccessModal
                        isOpen={isOpen && modal === "member-view"}
                        onClose={closeModal}
                        axis="view"
                        unit="tickets"
                        itemName={event?.name ?? ""}
                        listedIn={listedIn}
                        viewability={memberState.viewability}
                        accessibility={memberState.accessibility}
                        listed={memberState.listed}
                        onSave={(patch) => saveMemberAccess(patch, "view")}
                    />
                    <MemberAccessModal
                        isOpen={isOpen && modal === "member-buy"}
                        onClose={closeModal}
                        axis="buy"
                        unit="tickets"
                        itemName={event?.name ?? ""}
                        listedIn={listedIn}
                        viewability={memberState.viewability}
                        accessibility={memberState.accessibility}
                        listed={memberState.listed}
                        onSave={(patch) => saveMemberAccess(patch, "buy")}
                    />
                </>
            )}
            {isOpen && (modal === "privacy-guests" || modal === "privacy-location") && (
                <PrivacyEditModal
                    event={event}
                    communityTag={communityTag}
                    axis={(modal === "privacy-guests" ? "guests" : "location") satisfies PrivacyAxis}
                    onClose={closeModal}
                    onSaved={modalSaved}
                    showToast={showToast}
                />
            )}
            {editable && modal === "distribution" && (
                <DistributionEditModal
                    event={event}
                    communityTag={communityTag}
                    onClose={closeModal}
                    onSaved={modalSaved}
                    showToast={showToast}
                />
            )}
            {editable && showAfterCheckout && modal === "after-checkout" && (
                <AfterCheckoutEditModal
                    event={event}
                    communityTag={communityTag}
                    allowUpsell={allowUpsell}
                    onClose={closeModal}
                    onSaved={modalSaved}
                    showToast={showToast}
                />
            )}
            <ApprovalModal
                isOpen={isOpen && modal === "approval"}
                onClose={closeModal}
                unit="tickets"
                requiresApproval={!!event?.requiresApproval}
                pendingCount={Number(event?.pendingAttendeeCount ?? 0) || 0}
                onSave={saveApproval}
            />
            {isOpen && isPaid && modal === "refund-policy" && (
                <RefundPolicyEditModal
                    event={event}
                    communityTag={communityTag}
                    onClose={closeModal}
                    onSaved={modalSaved}
                    showToast={showToast}
                />
            )}
        </>
    );
}

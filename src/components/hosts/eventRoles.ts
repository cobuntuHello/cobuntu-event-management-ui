/**
 * Item roles on an event (backend docs/features/item-roles.md).
 *
 * The creator is the Owner; everyone else on the team holds one of four
 * roles. `EVENT_ROLE_CAPS` mirrors the backend's map in
 * services/core/src/shared/roles/itemRoles.ts so the panel can say what a
 * role changes the moment it is picked, before the server answers. The
 * server stays the authority: every write is checked there.
 */
import type { ItemRoleOption } from "@cobuntu/management-ui-shared";

export type EventItemRole = "OWNER" | "CO_HOST" | "EDITOR" | "PEOPLE" | "VIEWER";
export type AssignableEventRole = Exclude<EventItemRole, "OWNER">;

export const ASSIGNABLE_EVENT_ROLES: readonly AssignableEventRole[] = ["CO_HOST", "EDITOR", "PEOPLE", "VIEWER"];

const ALL = ["details", "publish", "pricing", "agenda", "guests", "checkin", "gifts", "affiliates", "reviews", "refunds", "team", "listings", "owner"] as const;

export const EVENT_ROLE_CAPS: Record<EventItemRole, readonly string[]> = {
    OWNER: ALL,
    CO_HOST: ALL.filter((c) => c !== "owner" && c !== "refunds"),
    EDITOR: ["details", "pricing", "agenda", "reviews"],
    PEOPLE: ["guests", "checkin", "gifts"],
    VIEWER: [],
};

/** The capabilities the panel lists, in order, with their message key. */
export const DISPLAY_CAPS: ReadonlyArray<[cap: string, key: string]> = [
    ["details", "capDetails"],
    ["pricing", "capPricing"],
    ["agenda", "capAgenda"],
    ["reviews", "capReviews"],
    ["guests", "capGuests"],
    ["gifts", "capGifts"],
    ["affiliates", "capAffiliates"],
    ["publish", "capPublish"],
    ["team", "capTeam"],
    ["refunds", "capRefunds"],
];

/** A host row's role: the server's `itemRole`, else derived from the stored role (older API). */
export function hostItemRole(host: { userId: string; role?: string | null; itemRole?: string | null }, createdByUserId?: string | null): EventItemRole {
    if (host.itemRole === "OWNER" || host.itemRole === "CO_HOST" || host.itemRole === "EDITOR" || host.itemRole === "PEOPLE" || host.itemRole === "VIEWER") {
        return host.itemRole;
    }
    if (host.role === "CREATOR" || (createdByUserId && host.userId === createdByUserId)) return "OWNER";
    if (host.role === "EDITOR") return "EDITOR";
    if (host.role === "DOOR") return "PEOPLE";
    if (host.role === "VIEWER") return "VIEWER";
    return "CO_HOST";
}

const KEY: Record<EventItemRole, string> = { OWNER: "Owner", CO_HOST: "CoHost", EDITOR: "Editor", PEOPLE: "People", VIEWER: "Viewer" };

/** "roleEditor", "subEditor", "bodyEditor", "cardEditor", "toastNowEditor", "addAsEditor"… */
export function roleKey(prefix: string, role: EventItemRole): string {
    return `${prefix}${KEY[role]}`;
}

/** The four roles as options, worded by `t` ("eventsUi.manageUi.itemRoles"). */
export function roleOptions(t: (k: string) => string, bodyPrefix: "body" | "card"): ItemRoleOption[] {
    return ASSIGNABLE_EVENT_ROLES.map((r) => ({ value: r, name: t(roleKey("role", r)), body: t(roleKey(bodyPrefix, r)) }));
}

/**
 * What `role` can and cannot change, as display labels. `include` drops a
 * capability the page has no tab for, so the list never promises a tab the
 * host app does not render.
 */
export function capabilityLists(
    t: (k: string) => string,
    role: EventItemRole,
    include: (cap: string) => boolean = () => true,
): { can: string[]; cannot: string[] } {
    const caps = new Set(EVENT_ROLE_CAPS[role]);
    const can: string[] = [];
    const cannot: string[] = [];
    for (const [cap, key] of DISPLAY_CAPS) {
        if (!include(cap)) continue;
        (caps.has(cap) ? can : cannot).push(t(key));
    }
    return { can, cannot };
}

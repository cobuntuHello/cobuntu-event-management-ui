import type { ManageAccessInput, ManageAccessRole } from "@cobuntu/management-ui-shared";
import { eventManageOwner, eventManageRelationship, type ManageViewer } from "./manageOwner";

/**
 * The /manage header's three answers for an EVENT, from the event payload.
 *
 * The shared grid (ManageAccessGrid) words and draws them; this decides which
 * case the viewer is, on top of eventManageRelationship, which already settles
 * the hard order (a leader of the owning community hosts it as a leader, a
 * member's creator owns it whatever else they lead, ...). What it adds:
 *
 *   - a leader of the OWNING community who may not edit it: the relationship
 *     calls them a reviewer (read only), but they are not reviewing anyone's
 *     event, their own community owns it. They get "Leader" and how to get
 *     access, not "Reviewer".
 *   - Cobuntu staff with no role of their own: "Support", never a role they do
 *     not hold.
 *   - the second role: a leader who is also on the host list, or anyone who
 *     also leads a community that lists it.
 *   - an app that does not pass the viewer yet: the backend's own `viewerRole`
 *     (the viewer's host row) still says creator or co-host, so the header
 *     never claims less than the page lets them do.
 */

export interface EventManageAccessOptions {
  viewer?: ManageViewer | null;
  forceModerator?: boolean;
  /** What the page enforces, after the ended rule. */
  canEdit: boolean;
  ended: boolean;
}

type Row = { name: string; tag: string | null; id: string | null; waiting: boolean };

/** Every community that lists the event or was asked to, owner included. */
function listingRows(event: any): Row[] {
  const rows: any[] = Array.isArray(event?.communities) ? event.communities : [];
  const out: Row[] = [];
  for (const r of rows) {
    const c = r?.community ?? {};
    const name = typeof c.name === "string" && c.name.trim() ? c.name.trim() : null;
    if (!name) continue;
    // A carrier sees other communities by name only (T-506 fair trade): those
    // rows are listings too, just without their terms.
    const status = r?.status ?? (r?.otherCommunity ? "ACTIVE" : null);
    if (status !== "ACTIVE" && status !== "PENDING") continue;
    out.push({ name, tag: c.communityTag ?? c.tagLower ?? null, id: c.id ?? r?.communityId ?? null, waiting: status === "PENDING" });
  }
  return out;
}

export function eventManageAccess(event: any, opts: EventManageAccessOptions): ManageAccessInput {
  const owner = eventManageOwner(event);
  const viewer = opts.viewer ?? null;
  const uid = viewer?.viewerUserId ?? null;
  const leads = (tag: string | null | undefined) => !!tag && !!viewer?.leads?.(tag);
  const hosts: any[] = Array.isArray(event?.hosts) ? event.hosts : [];
  const isHost = !!uid && hosts.some((h) => h?.userId === uid);
  const rows = listingRows(event);

  let rel: ManageAccessRole = viewer ? eventManageRelationship(event, viewer) : null;
  if (!viewer) {
    // No viewer from the app: the backend's host row is the only safe answer.
    if (event?.viewerRole === "CREATOR" || event?.viewerIsOwner === true) rel = event?.communityId ? "cohost" : "owner";
    else if (event?.viewerRole === "CO_HOST") rel = "cohost";
  }

  const owningTag = owner?.kind === "community" ? owner.communityTag : null;
  const leadsOwner = owner?.kind === "community" && leads(owningTag ?? viewer?.communityTag);
  if (rel === "leaderReviewing" && leadsOwner) rel = "leaderNoPermission";
  // Staff only on the app's word (viewer.isSupport): the admin app sets
  // forceModerator for every leader, so it is no sign of staff. Without a
  // viewer at all, forceModerator is the only hint there is.
  if (!rel && (viewer ? viewer.isSupport === true : !!opts.forceModerator)) rel = "support";

  // The carrying community the viewer leads, never the owner's own row.
  const carried = rows.filter((r) => !(owner?.kind === "community" && (r.id === owner.id || (r.tag && r.tag === owningTag))));
  const here = viewer?.communityTag?.toLowerCase();
  const led = carried.filter((r) => leads(r.tag));
  const listsIn = (led.find((r) => r.tag?.toLowerCase() === here) ?? led[0])?.name ?? null;

  return {
    kind: "event",
    role: rel,
    alsoHost: rel === "leaderHosting" && isHost,
    listsIn,
    owner: owner ? { kind: owner.kind, name: owner.name } : null,
    canEdit: opts.canEdit,
    ended: opts.ended,
    listings: rows.map((r) => ({ name: r.name, waiting: r.waiting })),
  };
}

/**
 * The header's state. `itemStatus` is the event's own (DRAFT while unfinished,
 * CREATED once finished); `status` on the payload is derived from the listings
 * and cannot tell an unfinished draft from a finished event nobody lists.
 * An older backend sends no itemStatus: then a never-listed event stays
 * "draft", as before.
 */
export function eventManageState(event: any): "ended" | "live" | "draft" | "cancelled" | "paused" {
  if (event?.itemStatus === "DRAFT") return "draft";
  const end = event?.endDate ? new Date(event.endDate) : null;
  if (end && end < new Date()) return "ended";
  // T-517: a cancelled event says so until it ends or is reopened.
  if (event?.cancelledAt) return "cancelled";
  const live = (event?.communities ?? []).some((c: any) => c?.status === "ACTIVE" && !c?.isHidden);
  if (live) return "live";
  // Finished, but no listing is on sale: its listings are paused (Pause
  // listings, or each one by hand). It was "Unpublished" before T-517.
  return event?.itemStatus ? "paused" : "draft";
}

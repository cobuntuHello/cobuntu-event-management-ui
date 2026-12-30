"use client";

import { useState, useEffect } from "react";
import { useEventManagementConfig, useEventManageClient } from "../../config";
import { useEventT } from "../../create-wizard/i18n";
import {
  EmptyState as SharedEmptyState,
  ExportMenu,
  ManageSectionHeader,
  PeopleIcon,
  InviteIcon,
  LedgerIcon,
  downloadTable,
  type ExportFormat,
  useSheet,
} from "@cobuntu/management-ui-shared";
import {
  ManageCard, ColumnHeader, StatusDot, Chevron, pill, tone,
  TEXT, PAGE_BG, HAIRLINE_SOFT, ROW_HOVER, PILL_RADIUS,
} from "../manageTable";
import { UserAvatarFallback } from "../../ui/user-avatar-fallback";
import { AttendeeDetailDrawer, type AttendeeCheckIn, type AttendeeOrderRefund, type AttendeeOrderTicket, type AttendeePayment } from "./AttendeeDetailDrawer";
import { orderRefundOf, refundStateOf } from "./refundState";
import { RefundOrderModal } from "./RefundOrderModal";
import { useCan, useCanCheckIn } from "../../lib/manageAccess";
import { Check, FileSpreadsheet, FileText, Gift, Send, UserCheck, UserPlus } from "lucide-react";
import { checkInApi } from "../../checkIn/api";
import { doorPhase, timeOf, type CheckIn } from "../../checkIn/checkInRules";
import { RefundSaleModal, SalesUiConfigProvider, type SaleRow } from "@cobuntu/sales-ui";
import { attendeeExportTable } from "./attendeeExport";
import { formatShortDate } from "../../page/helpers";
import { portalTo } from "../../ui/portal-to";
import {
  ActiveFilterChips, AnswerTag, GroupHeader, NoFilterMatches, PeopleFilterToolbar, ShownCount, usePeopleFilters,
  type PeopleFilterConfig,
} from "../peopleFilters/PeopleFilters";
import {
  activeCount, answerColumns, answerValues, applyFilters, groupPeople, NO_FILTERS, questionsOf, sortPeople,
  type Group, type GroupKey, type Person, type SortKey,
} from "../peopleFilters/engine";

interface Props {
  event: any;
  communityTag: string;
  isPublished: boolean;
  isPast: boolean;
  refreshKey?: number;
  onInviteClick?: () => void;
  /**
   * Optional click handler for the "Add Attendees" header button. When
   * provided, replaces the legacy navigate-to-?view=add-attendees fallback
   * so the consumer can open its own modal/drawer inline. The fallback
   * stays for backwards-compat with callers that haven't migrated.
   */
  onAddClick?: () => void;
  /** "Send a gift": the same picker as Add people, delivered as a gift (add-vs-gift.md). */
  onGiftClick?: () => void;
  /**
   * Optional URL slug (or id) for the event, available to the parent
   * before the `event` GET resolves. When supplied, the section fires
   * its supplementary fetches (invitations, stats, pending, sales) in
   * parallel with the parent's event fetch instead of waiting for it.
   * Cuts the load shape from `wave1 + wave2` down to `max(wave1, wave2)`.
   *
   * Falls back to `event.id` / `event.slug` once those become available
   * (no behaviour change for callers that haven't been updated).
   */
  eventIdOrSlug?: string;
  /**
   * Optional render slot inserted between (previously) the revenue KPIs
   * and the Attendees header. With the KPIs extracted to EventRevenueKPIs
   * (feat/manage-event-restructure), this slot now renders just above the
   * Attendees header. Used by cobuntu-admin to surface inline content;
   * undefined = nothing rendered.
   */
  belowRevenueSlot?: React.ReactNode;
  /**
   * Predicate that tells the per-attendee drawer whether to render the
   * "Promote to host" action. The consumer computes it from its own
   * auth context + the attendee's payment/host state. Returning false
   * (or omitting the prop) hides the action.
   */
  canPromoteAttendeeToHost?: (attendee: any) => boolean;
  /**
   * Called when the user clicks "Promote to host" inside the attendee
   * drawer. The consumer is expected to open a PromoteAttendeeModal
   * preselected to the given attendee.
   */
  onPromoteAttendeeFromDrawer?: (attendee: any) => void;
  /** Opens door mode (T-516). Omitted = no Check in button. */
  onCheckInClick?: () => void;
  /** After a tick or undo from the table or drawer, so the page refreshes its counts. */
  onCheckInChanged?: () => void;
}

interface Invitation {
  id: string;
  email: string;
  status: string;
  invitedAt: string;
  // Inviter (the user who SENT this invitation). Comes from the BE
  // `getEventInvitations` `include: { users: { ... } }` which joins
  // event_invitations.invitedBy → users. Required for the per-inviter
  // aggregation that powers the "Top inviters" panel — computed
  // client-side here since v0.2.28 (was a separate /invitations/stats
  // round-trip before).
  invitedBy?: string | null;
  users?: { id: string; name: string; profileImage?: string | null } | null;
  // Invitee (the user with the email that was invited). Added by BE
  // enrichment after the include. Optional — null when the email
  // doesn't match an existing user.
  invitedUser?: { id: string; name: string; usertag: string; profileImage?: string } | null;
}

/** A waiting place whose card is saved, as the server lists it. */
interface CardRequest {
  attendanceId: string;
  requestId: string;
  status: "WAITING" | "CHARGING" | "PAYMENT_DUE";
  /** Minor units, for the whole order. */
  amount: number;
  currency: string;
  paymentDueAt: string | null;
}

type Tab = "approved" | "pending" | "rejected" | "cancelled" | "refunded" | "invitations";

const SYMBOLS: Record<string, string> = { EUR: "€", USD: "$", GBP: "£", BRL: "R$" };

export function AttendeesAndInvitationsSection({ event, communityTag, isPublished, isPast, refreshKey = 0, onInviteClick, onAddClick, onGiftClick, eventIdOrSlug, belowRevenueSlot, canPromoteAttendeeToHost, onPromoteAttendeeFromDrawer, onCheckInClick, onCheckInChanged }: Props) {
  const client = useEventManageClient();
  const config = useEventManagementConfig();
  const tx = useEventT("eventsUi.manageUi.attendeesSection");
  const td = useEventT("eventsUi.manageUi.attendeeDetailDrawer");
  /*
   * Item roles: everyone on the team reads this list; the people side (add,
   * invite, gift, approve, resend, rename, remove a place) is 'guests' (Owner,
   * Co-hosts, Door and guests), and a refund is the Owner's alone. With no
   * capabilities from the server this is exactly the old behaviour.
   */
  const canGuests = useCan("guests");
  const canRefund = useCan("refunds");
  const dateLocale = tx("dateLocale");
  const API = config.apiBaseUrl;
  const authHeaders = config.authHeaders;
  // Pkg-portable avatar: consumer can inject; fall back to the
  // minimal initials primitive shipped with the pkg.
  const UserAvatar = config.UserAvatar ?? UserAvatarFallback;
  const eventId = event?.id || event?.slug;
  const requiresApproval = !!event?.requiresApproval;
  const isPaid = event?.price > 0;
  const currency = event?.currency || "EUR";

  /*
   * A rename or a removal shows at once (add-vs-gift.md phase 5): the list is
   * the event's own payload, so the edits ride on top of it until the next
   * reload brings the same answer from the server.
   */
  const [nameOverrides, setNameOverrides] = useState<Record<string, string>>({});
  const [removedIds, setRemovedIds] = useState<Set<string>>(() => new Set());
  const attendees = (event?.attendees || [])
    .filter((a: any) => !removedIds.has(a.id))
    .map((a: any) => (nameOverrides[a.id] ? { ...a, name: nameOverrides[a.id] } : a));
  /*
   * "Added by Diogo" / "Gift from Diogo · opened" for a place a host made
   * (docs/features/add-vs-gift.md). The ids name a host; the event's hosts give
   * the name, and "a host" covers someone who has since left the host list.
   */
  const hostNameById = new Map<string, string>(
    (event?.hosts || []).map((h: any) => [h.user?.id || h.userId, h.user?.name || h.name || ""] as [string, string]),
  );
  const arrivalLabel = (a: any): string | null => {
    const nameOf = (id: string) => hostNameById.get(id) || tx("aHost");
    if (a.giftedBy) return a.giftOpenedAt ? tx("giftFromOpened", { name: nameOf(a.giftedBy) }) : tx("giftFrom", { name: nameOf(a.giftedBy) });
    if (a.addedBy) return tx("addedBy", { name: nameOf(a.addedBy) });
    return null;
  };
  const approved = attendees.filter((a: any) => !a.status || a.status === "APPROVED");

  /*
   * WHO PAID FOR EACH PLACE (T-514). A companion place (an extra ticket bought
   * for someone else) names its buyer by purchaserUserId / purchaserEmail; the
   * buyer's own place is the one with that account or email. Every place of one
   * buyer shares a key: the id of the buyer's own place when it is on the list,
   * else the buyer's account or email, so tickets bought only for others still
   * sit together. A confirmed own place wins over a cancelled one.
   */
  const placeRank = (a: any) => (!a.status || a.status === "APPROVED" ? 2 : a.status === "PENDING" ? 1 : 0);
  const ownPlaceByBuyer = new Map<string, any>();
  for (const a of attendees) {
    if (a.companion) continue;
    // A guest's user.id is a stand-in (the place's own id), never an account.
    const ids = [
      a.type !== "guest" && a.user?.id ? `u:${a.user.id}` : null,
      (a.email || a.user?.email) ? `e:${String(a.email || a.user?.email).toLowerCase()}` : null,
    ];
    for (const id of ids) {
      if (!id) continue;
      const seen = ownPlaceByBuyer.get(id);
      if (!seen || placeRank(a) > placeRank(seen)) ownPlaceByBuyer.set(id, a);
    }
  }
  function buyerOfPlace(a: any): { key: string; own: any | null } {
    if (!a.companion) return { key: String(a.id), own: a };
    const ids = [
      a.purchaserUserId ? `u:${a.purchaserUserId}` : null,
      a.purchaserEmail ? `e:${String(a.purchaserEmail).toLowerCase()}` : null,
    ].filter((x): x is string => !!x);
    for (const id of ids) {
      const own = ownPlaceByBuyer.get(id);
      if (own) return { key: String(own.id), own };
    }
    return { key: ids[0] ?? String(a.id), own: null };
  }
  /** The confirmed places of each buyer, their own place first. */
  const placesByBuyer = new Map<string, any[]>();
  for (const a of approved) {
    const k = buyerOfPlace(a).key;
    const list = placesByBuyer.get(k);
    if (list) list.push(a); else placesByBuyer.set(k, [a]);
  }
  for (const list of placesByBuyer.values()) list.sort((x, y) => Number(!!x.companion) - Number(!!y.companion));
  const buyerCount = placesByBuyer.size;
  const someoneHoldsSeveral = buyerCount < approved.length;

  const rejected = attendees.filter((a: any) => a.status === "REJECTED");
  // CANCELLED rows. Under the new Reserve-Before-Decide flow (2026-06-14)
  // the bucket covers buyer self-cancel from PENDING + admin removal +
  // (historical) 48h PAYMENT_TIMEOUT rows that the now-deprecated cron
  // produced before cutover. PENDING_PAYMENT is no longer produced; any
  // pre-cutover PENDING_PAYMENT rows still in flight get swept into
  // CANCELLED by the legacy cron and land here.
  const cancelled = attendees.filter((a: any) => a.status === "CANCELLED");

  const [tab, setTab] = useState<Tab>("approved");
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [pendingAttendees, setPendingAttendees] = useState<any[]>([]);
  // Requests whose card is saved and charged only on approval, by place.
  const [cardRequests, setCardRequests] = useState<Map<string, CardRequest>>(new Map());
  // Map buyerUserId → full sale row, so:
  //  (a) the KPI cards above the list can compute totals
  //  (b) the per-row Refund button can open RefundSaleModal with the
  //      full SaleRow shape the @cobuntu/sales-ui modal expects.
  // Phase H of host-refunds-and-sales-visibility (2026-05-25):
  // unified attendees+sales view replacing the prior duplicate sections.
  const [salesByBuyer, setSalesByBuyer] = useState<Map<string, SaleRow>>(new Map());
  // The same live (not refunded) sales keyed by SALE ID. salesByBuyer keeps ONE
  // sale per buyer email, so a buyer with two sales (a guest who bought a place
  // for herself and one for a companion) lost the first to the second: the event
  // revenue counted one of the two, and the place that sale paid for could not
  // be matched. The sale id is the exact link (event_attendances.saleId).
  const [salesById, setSalesById] = useState<Map<string, SaleRow>>(new Map());
  // True only once the sales list actually loaded. A viewer who may not read
  // the community's sales gets an error instead, and then "no sale found" says
  // nothing about whether a place was paid, so the Complimentary label stays off.
  const [salesLoaded, setSalesLoaded] = useState(false);
  // Refunded sales for this event, deduped by sale id. Powers the
  // "Refunded" tab (2026-06-18 — Cátia @ PBN W35 Ana-refund follow-up):
  // hosts can see who got refunded, when, why, for how much, and open
  // the credit-note PDF without leaving the page. Separate from the
  // salesByBuyer map (which intentionally drops refunded rows so they
  // don't double-count in revenue/fees KPIs).
  const [refundedSales, setRefundedSales] = useState<SaleRow[]>([]);
  const [refundSale, setRefundSale] = useState<SaleRow | null>(null);
  // Refund both (T-514): every ticket of one order in one window.
  const [refundOrder, setRefundOrder] = useState<{
    saleIds: string[]; lines: Array<{ label: string; amount: string }>; total: string; bypass: boolean; buyerName: string | null;
  } | null>(null);
  // Places that came from Luma (the Integrations tab), by attendance id. Their
  // money is on Luma: no Cobuntu sale, and nothing to refund here.
  // listPriceMinor: Luma let them in at 0 on a ticket that costs this much
  // here (backend lumaUnpaid.ts); managers only, null otherwise.
  const [fromLuma, setFromLuma] = useState<Map<string, { amountMinor: number | null; currency: string | null; listPriceMinor?: number | null }>>(new Map());
  useEffect(() => {
    if (!event?.id || !communityTag) return;
    let gone = false;
    (async () => {
      try {
        const res = await client.fetch("guests.sources", { communityTag, eventId: event.id }, { headers: authHeaders() });
        if (!res?.ok) return;
        const data = await res.json();
        if (!gone && Array.isArray(data?.sources)) setFromLuma(new Map(data.sources.map((x: any) => [x.attendanceId, x])));
      } catch {
        // The mark is extra: the list reads fine without it.
      }
    })();
    return () => { gone = true; };
  }, [event?.id, communityTag]);
  const [salesRefreshTick, setSalesRefreshTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [resending, setResending] = useState<string | null>(null);
  const [drawerAttendee, setDrawerAttendee] = useState<any | null>(null);
  const [toast, setToast] = useState("");
  // Client-side filter over the sub-list on screen (name, @handle, email).
  // The email left the row in the redesign; searching still finds it.
  const [query, setQuery] = useState("");
  // Filter, sort and group (option A, approved 10 Dec): over the attendance
  // lists only (Registered, Pending, Rejected, Cancelled), client-side, since
  // the event read already carries every attendee with their form answers.
  const tf = useEventT("eventsUi.manageUi.peopleFilters");
  // By buyer is the default (T-514): hosts run the door by who paid. The list
  // falls back to no grouping when nobody holds more than one ticket.
  const pf = usePeopleFilters({ group: "buyer" });
  // The buyers whose tickets are shown under their row. Closed by default.
  const [openBuyers, setOpenBuyers] = useState<Set<string>>(() => new Set());
  // Door check-in (T-516): ticks made here show at once, before the event refetch.
  const [doorOverrides, setDoorOverrides] = useState<Map<string, CheckIn | null>>(() => new Map());
  const [doorBusy, setDoorBusy] = useState<Set<string>>(() => new Set());
  const tdoor = useEventT("eventsUi.manageUi.door");
  const canCheckIn = useCanCheckIn();
  const toggleBuyer = (k: string) => setOpenBuyers((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  function showToast(msg: string) { setToast(msg); setTimeout(() => setToast(""), 2500); }

  // The event-detail page used to do this serially:
  //   1. parent fetches /events/<id>  → renders OverviewView
  //   2. this section mounts          → fires invitations/stats + sales
  // wave-2 was bottlenecked behind wave-1 even though every wave-2
  // endpoint only needs the eventId/slug from the URL (NOT the
  // resolved event row). Splitting the fetches into two effects:
  //
  //   a) wave-2a — always-on. Fires on mount with the URL slug, in
  //      PARALLEL with the parent's event GET. invitations + stats
  //      don't depend on requiresApproval / isPaid so they can race
  //      wave-1.
  //   b) wave-2b — conditional (requiresApproval ⇒ /pending-attendees,
  //      isPaid ⇒ /sales). Waits for `event` to resolve since those
  //      flags come off it.
  //
  // Net shape: max(wave1, wave2a) + wave2b-if-needed, instead of
  // wave1 + (wave2a ‖ wave2b). For free events that's ~half the wait.
  // For paid+approval events it still helps because wave2a races
  // wave1 and the heavy /sales fires immediately after wave1.
  //
  // `loading` flips false ONLY when the always-on fetches return —
  // the conditional ones manage their own state inline.
  const lookupId = eventIdOrSlug || event?.id || event?.slug;
  useEffect(() => {
    if (!lookupId || !communityTag) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        // Single fetch — the per-status counts + per-inviter aggregates
        // (was a parallel /invitations/stats call) are derived from
        // this list below. The BE service includes the inviter user
        // via `users` relation on event_invitations, so we have
        // everything needed client-side. Saves one round-trip per
        // mount.
        const invRes = await client.fetch("invitations.list", { communityTag, eventId: lookupId },
          { headers: authHeaders() },
        );
        if (cancelled) return;
        if (invRes.ok) {
          const data = await invRes.json();
          setInvitations(data.invitations || []);
        }
      } catch { /* */ }
      finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [lookupId, communityTag, refreshKey]);

  // wave-2b — depends on resolved event flags. Fires the moment the
  // parent's event GET lands; never blocks wave-2a.
  useEffect(() => {
    if (!event?.id || !communityTag) return;
    if (!requiresApproval && !isPaid) return;
    let cancelled = false;
    (async () => {
      try {
        const fetches: Promise<Response>[] = [];
        if (requiresApproval) {
          fetches.push(client.fetch("guests.pending", { communityTag, eventId: event.id }, { headers: authHeaders() }));
        }
        if (isPaid) {
          fetches.push(client.fetch("sales.list", { communityTag, eventId: event.id }, { query: { timeRange: "1y" } }));
        }
        const responses = await Promise.all(fetches);
        if (cancelled) return;

        let idx = 0;
        if (requiresApproval) {
          if (responses[idx]?.ok) setPendingAttendees(await responses[idx].json());
          idx++;
        }
        if (isPaid) {
          if (responses[idx]?.ok) {
            const salesData = await responses[idx].json();
            // Map is keyed under TWO surfaces so we can look up a sale
            // for both authed and guest attendees:
            //   - "uid:<buyerUserId>" — set when the buyer is an authed
            //     user. Lookup site below uses `a.user?.id`.
            //   - "em:<lowercased email>" — set unconditionally on every
            //     paid sale (every sale has an email — guest sales have
            //     ONLY this, no buyerUserId). Lookup falls back to
            //     `a.email` for guest attendees.
            // Pre-fix the filter required `s.buyer?.id`, which dropped
            // every guest sale on the floor — those attendees rendered
            // as "Comp" and the KPI cards undercounted. Real incident
            // 2026-06-07: ana@barrosmakers.com paid €24 to PBN's
            // Startup Founders' Night but showed up as Comp.
            const map = new Map<string, SaleRow>();
            const byId = new Map<string, SaleRow>();
            const refunded: SaleRow[] = [];
            for (const s of (salesData.sales || [])) {
              if (s.eventId !== event.id) continue;
              const buyerEmail: string | null = s.buyer?.email ?? s.buyerEmail ?? null;
              if (!s.buyer?.id && !buyerEmail) continue;
              const row: SaleRow = {
                id: s.id,
                createdAt: s.createdAt,
                eventId: s.eventId ?? null,
                productSnapshot: null,
                buyer: {
                  id: s.buyer?.id ?? "",
                  name: s.buyer?.name ?? null,
                  usertag: s.buyer?.usertag ?? null,
                },
                buyerEmail,
                grossAmount: s.grossAmount,
                ownerNetPayout: s.ownerNetPayout,
                platformFee: s.platformFee,
                stripeFees: s.stripeFees ?? 0,
                stripeTaxFee: s.stripeTaxFee ?? 0,
                refundStatus: s.refundStatus ?? "NONE",
                payoutStatus: s.payoutStatus ?? "ESCROW",
                currency: s.currency || currency,
                eligibleForPayoutAt: s.eligibleForPayoutAt ?? null,
                scheduledPayoutAt: s.scheduledPayoutAt ?? null,
                paidOutAt: s.paidOutAt ?? null,
                transaction: s.transaction ?? { id: "", status: null, totalAmount: null, currency: null },
                refund: s.refund ?? null,
                creditNote: s.creditNote ?? null,
              };
              if (s.refundStatus === "FULL" || s.refundStatus === "PARTIAL") {
                refunded.push(row);
                // Don't slot refunded rows into the live salesByBuyer map —
                // it backs revenue/fees KPIs and the per-row Refund button
                // surface, both of which intentionally exclude refunded
                // sales.
                continue;
              }
              if (s.refundStatus !== "NONE") continue;
              byId.set(row.id, row);
              if (s.buyer?.id) map.set(`uid:${s.buyer.id}`, row);
              if (buyerEmail) map.set(`em:${buyerEmail.toLowerCase()}`, row);
            }
            setSalesByBuyer(map);
            setSalesById(byId);
            setSalesLoaded(true);
            // Sort newest refund first so PBN-style "what happened most
            // recently" scanning is one glance.
            refunded.sort((a, b) => {
              const ta = a.refund?.createdAt ? new Date(a.refund.createdAt).getTime() : new Date(a.createdAt).getTime();
              const tb = b.refund?.createdAt ? new Date(b.refund.createdAt).getTime() : new Date(b.createdAt).getTime();
              return tb - ta;
            });
            setRefundedSales(refunded);
          }
          idx++;
        }
      } catch { /* */ }
    })();
    return () => { cancelled = true; };
  }, [event?.id, communityTag, requiresApproval, isPaid, currency, salesRefreshTick]);

  // Separate from the lists above: an older backend has no such route, and then
  // every request is one that was paid when it was made.
  useEffect(() => {
    if (!event?.id || !communityTag || !requiresApproval || !isPaid) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await client.fetch("guests.cardRequests", { communityTag, eventId: event.id }, { headers: authHeaders() });
        if (!res.ok) return;
        const list = await res.json();
        if (!cancelled && Array.isArray(list)) setCardRequests(new Map(list.map((r: CardRequest) => [r.attendanceId, r])));
      } catch { /* the rows read as before */ }
    })();
    return () => { cancelled = true; };
  }, [event?.id, communityTag, requiresApproval, isPaid]);

  async function handleAttendeeAction(attendanceId: string, action: "approve" | "reject") {
    setLoadingAction(attendanceId);
    try {
      const res = await client.fetch("guests.decide", { communityTag, eventId: event.id, attendanceId, action }, {
        method: "POST",
        headers: authHeaders(),
      });
      const answer = await res.json().catch(() => null);
      // One card pays for the whole order, so its places are decided together.
      const requestId = cardRequests.get(attendanceId)?.requestId;
      const inOrder = (id: string) => id === attendanceId || (!!requestId && cardRequests.get(id)?.requestId === requestId);
      if (res.ok && answer?.status === "PAYMENT_DUE") {
        setCardRequests(prev => new Map([...prev].map(([id, r]) =>
          [id, inOrder(id) ? { ...r, status: "PAYMENT_DUE" as const, paymentDueAt: answer.paymentDueAt ?? null } : r])));
        showToast(tx("toastPaymentDue"));
      } else if (res.ok) {
        setPendingAttendees(prev => prev.filter(a => !inOrder(a.id)));
        showToast(action === "approve" ? tx("toastApproved") : tx("toastRejected"));
      } else {
        showToast(tx(answer?.code === "CARD_REQUEST_CHARGING" ? "toastCardCharging" : "toastActionFailed"));
      }
    } catch { showToast(tx("toastActionFailed")); }
    finally { setLoadingAction(null); }
  }

  /** Name a guest the host added without one (add-vs-gift.md phase 5). */
  async function renameGuest(a: any, name: string): Promise<boolean> {
    try {
      const res = await client.fetch("guests.rename", { communityTag, eventId: event.id, attendanceId: a.id }, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ name }),
      });
      if (!res.ok) { showToast(tx("toastNameFailed")); return false; }
      setNameOverrides((prev) => ({ ...prev, [a.id]: name }));
      setDrawerAttendee((d: any) => (d && d.id === a.id ? { ...d, name } : d));
      showToast(tx("toastNameSaved"));
      return true;
    } catch { showToast(tx("toastNameFailed")); return false; }
  }

  /** Take back a place a host added or gifted by mistake (add-vs-gift.md phase 5). */
  async function removeGivenPlace(a: any): Promise<boolean> {
    try {
      const res = await client.fetch("guests.remove", { communityTag, eventId: event.id, attendanceId: a.id }, {
        method: "POST",
        headers: authHeaders(),
      });
      if (!res.ok) {
        // The server says why (a paid place is a refund, from the Ledger).
        const data = await res.json().catch(() => ({}));
        showToast(data?.error || tx("toastRemoveFailed"));
        return false;
      }
      setRemovedIds((prev) => new Set(prev).add(a.id));
      showToast(tx("toastRemoved"));
      return true;
    } catch { showToast(tx("toastRemoveFailed")); return false; }
  }

  async function handleResend(invitationId: string) {
    setResending(invitationId);
    try {
      const res = await client.fetch("invitations.resend", { communityTag, eventId: event.id, invitationId }, {
        method: "POST",
        headers: authHeaders(),
      });
      if (res.ok) showToast(tx("toastInvitationResent"));
      else showToast(tx("toastResendFailed"));
    } catch { showToast(tx("toastResendFailed")); }
    finally { setResending(null); }
  }

  /**
   * Resolve the paid-sale row for an attendee — works for both authed
   * users (looked up by `a.user.id`) and guests (looked up by lower-
   * cased email). The salesByBuyer map stores each sale under both
   * "uid:..." and "em:..." prefixes so this is two cheap lookups.
   * Returns undefined for free / comp / invited attendees with no sale.
   */
  function findSaleForAttendee(a: any): SaleRow | undefined {
    // A Luma place is paid on Luma, even by somebody who also bought here.
    if (fromLuma.has(a.id)) return undefined;
    // Exact: the sale that paid for THIS place. The only way to match a
    // companion place (no account, no email) and the only unambiguous one for a
    // buyer who holds several places.
    if (a.saleId) {
      const bySale = salesById.get(a.saleId);
      if (bySale) return bySale;
    }
    const uid: string | undefined = a.user?.id;
    if (uid) {
      const byUid = salesByBuyer.get(`uid:${uid}`);
      if (byUid) return byUid;
    }
    const email: string | undefined = a.email || a.user?.email;
    if (email) {
      const byEmail = salesByBuyer.get(`em:${email.toLowerCase()}`);
      if (byEmail) return byEmail;
    }
    return undefined;
  }

  /** The attendee list as Excel or CSV (T-397, attendeeExport.ts). */
  // What Export writes: everyone, or, once a filter is on, the list as filtered
  // and searched on screen (set below, after the filters run).
  let exportSource: any[] = attendees;
  function exportAttendees(format: ExportFormat) {
    const table = attendeeExportTable({
      attendees: exportSource,
      eventName: event?.name || event?.title || "",
      eventCurrency: currency,
      isPaid,
      hostNameById,
      saleFor: (a) => findSaleForAttendee(a),
      withCheckIn: doorPhase(event) !== "before",
      buyerOf: (a) => {
        const list = placesByBuyer.get(buyerOfPlace(a).key);
        const i = list ? list.indexOf(a) : -1;
        return list && i >= 0 ? { name: buyerNameOf(a), index: i + 1, count: list.length } : null;
      },
    });
    downloadTable(table, format, `${event?.slug || event?.id}-attendees`);
  }


  // Render the skeleton while EITHER:
  //  • wave-2a (invitations + stats) is still in flight, OR
  //  • the parent's event GET hasn't resolved yet
  //
  // With the parallelization above wave-2a can finish before `event`
  // arrives. Without the `!event` guard we'd briefly render an empty
  // "No attendees yet" state (since attendees come from `event.attendees`)
  // before the real list pops in, which reads as a content flash.
  if (!event || (loading && invitations.length === 0)) return <AttendeesSectionSkeleton />;

  // Per-status counts + per-inviter aggregates derived from the
  // invitations list (was a separate /invitations/stats round-trip
  // before v0.2.28). Same semantics as the BE aggregation.
  const totalInvited = invitations.length;
  const accepted = invitations.filter(i => i.status === "ACCEPTED").length;
  const pending = invitations.filter(i => i.status === "PENDING").length;
  const expired = invitations.filter(i => i.status === "EXPIRED").length;
  const pendingInvitations = invitations.filter(i => i.status === "PENDING");

  // byInviter — group invitations by invitedBy + count totalSent +
  // accepted. Mirrors the BE getInvitationStats logic but client-side.
  // Map preserves insertion order; we sort by totalSent desc to match
  // BE behaviour.
  const inviterMap = new Map<string, { userId: string; name: string; profileImage: string | null; totalSent: number; accepted: number }>();
  for (const inv of invitations) {
    if (!inv.invitedBy || !inv.users) continue;
    const existing = inviterMap.get(inv.invitedBy);
    if (existing) {
      existing.totalSent++;
      if (inv.status === "ACCEPTED") existing.accepted++;
    } else {
      inviterMap.set(inv.invitedBy, {
        userId: inv.users.id,
        name: inv.users.name || tx("unknown"),
        profileImage: inv.users.profileImage ?? null,
        totalSent: 1,
        accepted: inv.status === "ACCEPTED" ? 1 : 0,
      });
    }
  }
  const byInviter = Array.from(inviterMap.values()).sort((a, b) => b.totalSent - a.totalSent);
  const attendeeCount = approved.length;
  const acceptanceRate = totalInvited > 0 ? Math.round((accepted / totalInvited) * 100) : 0;

  // Sales-aggregate KPIs (only meaningful on paid events). Computed from
  // salesById, which holds EVERY live (refundStatus = NONE) sale once. It used
  // to be derived from salesByBuyer, which keeps one sale per buyer, so a buyer
  // with two sales counted as one.
  const salesRows = Array.from(salesById.values());
  const totalRevenue = salesRows.reduce((sum, s) => sum + s.grossAmount, 0);
  const totalFees = salesRows.reduce((sum, s) => sum + s.platformFee + (s.stripeFees ?? 0) + (s.stripeTaxFee ?? 0), 0);
  const totalNet = salesRows.reduce((sum, s) => sum + s.ownerNetPayout, 0);
  const paidCount = salesRows.length;
  const fmtMoney = (cents: number) => {
    try {
      return new Intl.NumberFormat("en-GB", { style: "currency", currency: (currency || "EUR").toUpperCase() }).format(cents / 100);
    } catch { return `${(cents / 100).toFixed(2)} ${currency}`; }
  };

  // Sales-ui config — only needed for the refund modal. Mounted at
  // the section root so RefundSaleModal can call the host-refund
  // endpoint with the admin app's auth headers.
  const salesUiConfig = {
    apiBaseUrl: `${API}/api`,
    getAuthHeaders: () => authHeaders(),
    locale: dateLocale,
    // The same client decides where sales live: the app's community ledger,
    // or a partner site's per-event sales on the v1 contract.
    salesUrl: (tag: string) => client.url("sales.list", { communityTag: tag, eventId: event.id }),
  };

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: "approved", label: tx("tabRegistered"), count: approved.length },
    ...(requiresApproval ? [
      { key: "pending" as Tab, label: tx("tabPending"), count: pendingAttendees.length },
    ] : []),
    ...(requiresApproval ? [
      { key: "rejected" as Tab, label: tx("tabRejected"), count: rejected.length },
    ] : []),
    // Cancelled: spans self-cancellations + admin removals + (historical)
    // 48h payment timeouts produced by the now-deprecated Pay-now cron.
    // Always shown when there's at least one row so hosts can see the
    // historical exits regardless of event type.
    ...(cancelled.length > 0 ? [
      { key: "cancelled" as Tab, label: tx("tabCancelled"), count: cancelled.length },
    ] : []),
    // Refunded: only shown when at least one refunded sale exists for
    // this event. Powers "who got their money back" auditing for hosts
    // without leaking the section onto free events.
    ...(refundedSales.length > 0 ? [
      { key: "refunded" as Tab, label: tx("tabRefunded"), count: refundedSales.length },
    ] : []),
    { key: "invitations" as Tab, label: tx("tabInvitations"), count: pendingInvitations.length },
  ];

  /*
   * Search: one query over whichever sub-list is on screen, matching name,
   * @handle and email. A leading "@" is dropped so "@ana" finds the handle
   * the row shows as "@ana".
   */
  const q = query.trim().toLowerCase().replace(/^@/, "");
  const hit = (...fields: Array<string | null | undefined>) =>
    !q || fields.some((f) => !!f && f.toLowerCase().includes(q));
  const attendeeHit = (a: any) =>
    hit(a.name, a.user?.name, a.usertag, a.user?.usertag, a.email, a.user?.email);

  const lists: Record<Tab, { total: number; shown: any[] }> = {
    approved: { total: approved.length, shown: approved.filter(attendeeHit) },
    pending: { total: pendingAttendees.length, shown: pendingAttendees.filter(attendeeHit) },
    rejected: { total: rejected.length, shown: rejected.filter(attendeeHit) },
    cancelled: { total: cancelled.length, shown: cancelled.filter(attendeeHit) },
    refunded: {
      total: refundedSales.length,
      shown: refundedSales.filter((s) => hit(s.buyer?.name, s.buyer?.usertag, s.buyerEmail)),
    },
    invitations: {
      total: pendingInvitations.length,
      shown: pendingInvitations.filter((i) => hit(i.invitedUser?.name, i.invitedUser?.usertag, i.email)),
    },
  };
  const current = lists[tab];

  /*
   * FILTER, SORT, GROUP. Each attendee becomes a Person once, so the engine
   * never reads the row's own shape. How they got their place, from what the
   * row already says: a host's gift, a host's add, a place someone else bought
   * for them (a companion), or their own sign-up.
   */
  const filterable = tab === "approved" || tab === "pending" || tab === "rejected" || tab === "cancelled";
  const howOf = (a: any): string => (a.giftedBy ? "gift" : a.addedBy ? "added" : a.companion ? "companion" : "self");
  const toPerson = (a: any): Person<any> => {
    const sale = findSaleForAttendee(a);
    const tierId: string | null = a.tier?.id ?? a.tierId ?? null;
    return {
      key: String(a.id),
      name: String(a.name || a.user?.name || a.email || ""),
      option: tierId ? { id: tierId, name: String(a.tier?.name ?? "") } : null,
      how: howOf(a),
      paid: sale ? { minor: sale.grossAmount, currency: sale.currency } : null,
      at: a.registeredAt ?? a.createdAt ?? null,
      answers: a.formAnswers && Array.isArray(a.formAnswers.fields) ? a.formAnswers : null,
      buyer: a.companion ? { key: buyerOfPlace(a).key, name: buyerNameOf(a) } : null,
      item: a,
    };
  };
  const words = { yes: tf("yes"), no: tf("no") };
  const people: Person<any>[] = filterable ? current.shown.map(toPerson) : [];
  const allPeople: Person<any>[] = filterable ? attendees.map(toPerson) : [];
  const tierOrder: Array<{ id: string; name: string }> = (event?.tiers || [])
    .filter((t: any) => t?.id)
    .map((t: any) => ({ id: String(t.id), name: String(t.name ?? "") }));
  // A ticket an attendee holds that the event no longer lists still gets a row.
  for (const p of allPeople) if (p.option && !tierOrder.some((o) => o.id === p.option!.id)) tierOrder.push(p.option);
  const howKeys = ["self", "added", "gift", "companion"].filter((k) => allPeople.some((p) => p.how === k));
  const howLabel: Record<string, string> = { self: tf("howSelf"), added: tf("howAdded"), gift: tf("howGift"), companion: tf("howCompanion") };
  const filterCfg: PeopleFilterConfig = {
    t: tf,
    noun: "attendees",
    optionWord: "ticket",
    // One ticket is nothing to choose between.
    options: tierOrder.length > 1 ? tierOrder : [],
    how: howKeys.length > 1 ? howKeys.map((k) => ({ key: k, label: howLabel[k] })) : undefined,
    dateWord: "registered",
    showPaid: isPaid,
    zeroAmount: `${SYMBOLS[currency] || currency} 0.00`, // zero is an amount, never "free"
    sorts: (["newest", "oldest", "name", ...(isPaid ? ["paid"] : [])] as SortKey[]),
    groups: ([
      "none",
      // By buyer only where it changes something, and on the confirmed list,
      // the one the door runs on.
      ...(tab === "approved" && someoneHoldsSeveral ? ["buyer"] : []),
      ...(tierOrder.length > 1 ? ["option"] : []),
      ...(howKeys.length > 1 ? ["how"] : []),
    ] as GroupKey[]),
  };
  // A group-by that this list no longer offers (its second ticket was removed) reads as none.
  const groupBy: GroupKey = filterCfg.groups.includes(pf.group) ? pf.group : "none";
  const questions = filterable ? questionsOf(people, words) : [];
  const filtersOn = filterable && activeCount(pf.filters) > 0;
  const filtered = filterable ? sortPeople(applyFilters(people, pf.filters, Date.now(), words), pf.sort) : [];
  const groups = filterable && groupBy !== "none"
    ? groupPeople(filtered, groupBy, groupBy === "option" ? tierOrder.map((o) => o.id) : groupBy === "how" ? howKeys : [])
    : null;
  // The answer column: the first question being filtered on (one column fits).
  const answerCol = filterable ? answerColumns(pf.filters)[0] ?? null : null;
  const answerFor = (a: any): string => (answerCol ? answerValues(toPerson(a), answerCol.question, words).join(", ") : "");
  const fmtAmount = (minor: number, cur: string) => `${SYMBOLS[cur] || cur} ${(minor / 100).toFixed(2)}`;
  // Export follows what is on screen, but only for the Registered list it already exports.
  if (filtersOn && tab === "approved") exportSource = filtered.map((p) => p.item);

  /*
   * The shared option-B empty card, standing on its own (no list card around
   * it, or it draws a box in a box). No button inside: the tab's actions live
   * in the header, where they also sit once the list has people in it.
   */
  const empties: Record<Tab, { icon: React.ReactNode; title: string; body?: string }> = {
    approved: {
      icon: <PeopleIcon />,
      title: tx("emptyRegisteredTitle"),
      // Only when people can still arrive: an ended or unpublished event will
      // not fill up on its own.
      body: isPublished && !isPast ? tx("emptyRegisteredBody") : undefined,
    },
    pending: { icon: <PeopleIcon />, title: tx("noPending") },
    rejected: { icon: <PeopleIcon />, title: tx("noRejected") },
    cancelled: { icon: <PeopleIcon />, title: tx("noCancelled") },
    refunded: { icon: <LedgerIcon />, title: tx("noRefunded") },
    invitations: { icon: <InviteIcon />, title: tx("noPendingInvitations") },
  };

  // The four lists that are attendances share columns, so they share a header.
  const hasColumns = tab === "approved" || tab === "pending" || tab === "rejected" || tab === "cancelled";

  /*
   * Door check-in (T-516, board 13). The Check-in column and "N checked in"
   * appear from the event day on; before that the tab is exactly as it was.
   * On the day, Check in is the first button and takes the brand colour, and
   * Invite steps back to a plain button.
   */
  const phase = doorPhase(event);
  const doorOn = tab === "approved" && phase !== "before";
  const checkInOf = (a: any): CheckIn | null => (doorOverrides.has(a.id) ? doorOverrides.get(a.id)! : (a.checkIn ?? null));
  const checkedInCount = approved.filter((a: any) => checkInOf(a)).length;
  async function doorSet(ids: string[], into: boolean) {
    if (!canCheckIn || ids.length === 0) return;
    const before = new Map(ids.map((id) => [id, checkInOf({ id, checkIn: approved.find((x: any) => x.id === id)?.checkIn })]));
    setDoorOverrides((prev) => {
      const next = new Map(prev);
      for (const id of ids) next.set(id, into ? { at: new Date().toISOString(), by: null, source: "LIST", late: phase === "after" } : null);
      return next;
    });
    setDoorBusy((prev) => new Set([...prev, ...ids]));
    try {
      const api = checkInApi({ client, communityTag, eventId: event.id });
      if (into) await api.checkIn(ids); else await api.undo(ids);
      onCheckInChanged?.();
    } catch {
      setDoorOverrides((prev) => {
        const next = new Map(prev);
        for (const [id, v] of before) next.set(id, v);
        return next;
      });
      showToast(tdoor("failed"));
    } finally {
      setDoorBusy((prev) => { const next = new Set(prev); for (const id of ids) next.delete(id); return next; });
    }
  }
  /** The table's Check-in cell for one ticket or a buyer's tickets. */
  function doorCell(places: any[]): React.ReactNode {
    const ins = places.filter((a) => checkInOf(a));
    const left = places.filter((a) => !checkInOf(a)).map((a) => String(a.id));
    const busy = places.some((a) => doorBusy.has(String(a.id)));
    if (left.length === 0) {
      const ci = checkInOf(places[0])!;
      const when = places.length === 1 ? timeOf(ci.at, event?.timezone) : null;
      return (
        <span className="inline-flex items-center gap-2 text-[13.5px]" style={{ color: TEXT }} data-testid="door-cell" data-state="in">
          <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full" style={{ background: TEXT, color: PAGE_BG }}><Check size={13} strokeWidth={3} aria-hidden="true" /></span>
          <span className="leading-tight">
            {places.length > 1 ? tdoor("allIn", { total: places.length }) : tdoor("inLabel")}
            {when && <span className="block text-[12.5px]" style={{ color: tone(58) }}>{when}{ci.late ? ` · ${tdoor("lateTickNoName")}` : ""}</span>}
          </span>
        </span>
      );
    }
    if (ins.length > 0) {
      return (
        <span className="inline-flex items-center gap-2 text-[13.5px]" style={{ color: TEXT }} data-testid="door-cell" data-state="part">
          <span className="h-[22px] w-[22px] shrink-0 rounded-full" style={{ border: `1.5px solid ${TEXT}`, background: `linear-gradient(90deg, ${TEXT} 50%, transparent 50%)` }} aria-hidden="true" />
          <span className="leading-tight">
            {tdoor("partIn", { in: ins.length, total: places.length })}
            <span className="block text-[12.5px]" style={{ color: tone(58) }}>{tdoor("partToCome", { count: left.length })}</span>
          </span>
        </span>
      );
    }
    if (!canCheckIn) return <span className="text-[13px]" style={{ color: tone(50) }} data-testid="door-cell" data-state="none">{phase === "after" ? tdoor("missed") : ""}</span>;
    const p = pill("outline");
    return (
      <button
        type="button"
        data-testid="door-cell"
        data-state="none"
        data-variant="outline"
        disabled={busy}
        onClick={(e) => { e.stopPropagation(); void doorSet(left, true); }}
        className={`${p.className} h-11 px-3.5 font-semibold`}
        style={p.style}
      >
        <Check size={15} strokeWidth={2.4} aria-hidden="true" />{phase === "after" ? tdoor("markCame") : tdoor("checkIn")}
      </button>
    );
  }

  // Every button below also says which of these it wears (data-variant), a
  // stable hook for a host stylesheet that cannot match the utility classes.
  const outline = pill("outline");
  const outlineSmUp = pill("outline", { phone: false });
  const primary = pill("primary");
  const canExport = attendeeCount > 0;
  const showGift = !isPast && !!onGiftClick && canGuests;
  // Add and Invite: the people side only (see canGuests).
  const showAddInvite = !isPast && canGuests;
  const openAdd = onAddClick || (() => config.navigate(`/${communityTag}/events/${eventId}?view=add-attendees`));
  const openInvite = onInviteClick || (() => config.navigate(`/${communityTag}/events/${eventId}?view=invite-guests`));

  /*
   * Header actions. Desktop: Export, Add people, Send a gift, Invite (primary
   * last). On a phone four pills do not fit one line, so Invite leads, Add
   * people follows, and Export / Send a gift move into a "more" menu. One set
   * of buttons, shown or hidden by breakpoint, never two copies.
   */
  const doorDay = phase === "day";
  const showDoorButton = !!onCheckInClick && canCheckIn;
  const doorButton = showDoorButton ? (
    <button
      type="button"
      onClick={onCheckInClick}
      data-testid="attendees-check-in"
      data-variant={doorDay ? "primary" : "outline"}
      className={`${(doorDay ? primary : outline).className} ${doorDay ? "order-first" : ""}`}
      style={(doorDay ? primary : outline).style}
    >
      <UserCheck size={16} strokeWidth={1.9} aria-hidden="true" />{tdoor("checkIn")}
    </button>
  ) : null;
  const headerActions = (
    <>
      {doorDay && doorButton}
      {canExport && (
        // ExportMenu takes classes but no style, so this span wears the
        // outline pill (border, page colour, radius) around its trigger.
        <span className="hidden border sm:inline-flex" style={outline.style} data-variant="outline">
          <ExportMenu
            onExport={exportAttendees}
            data-testid="attendees-export"
            className="inline-flex h-[42px] items-center gap-2 px-4 text-[13.5px] font-medium cursor-pointer rounded-[var(--button-radius,999px)] hover:bg-[rgba(128,128,128,0.06)]"
            label={
              <>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /><path d="M12 15V3" /></svg>
                {tx("export")}
              </>
            }
          />
        </span>
      )}
      {showAddInvite && (
        // From sm up a pill of its own; on a phone it lives in More, so the
        // header keeps one row of three: Invite, Check in, More.
        <button type="button" onClick={openAdd} disabled={!isPublished} className={outlineSmUp.className} style={outlineSmUp.style} data-variant="outline">
          {tx("add")}
        </button>
      )}
      {!doorDay && doorButton}
      {showGift && (
        <button type="button" onClick={onGiftClick} disabled={!isPublished} className={outlineSmUp.className} style={outlineSmUp.style} data-variant="outline">
          {tx("gift")}
        </button>
      )}
      {showAddInvite && (
        // On the event day Check in is the main action; Invite steps back
        // (and, on a phone, into the more menu).
        doorDay && showDoorButton ? (
          <button type="button" onClick={openInvite} disabled={!isPublished} className={outlineSmUp.className} style={outlineSmUp.style} data-variant="outline">
            {tx("invite")}
          </button>
        ) : (
          <button type="button" onClick={openInvite} disabled={!isPublished} className={`${primary.className} order-first sm:order-none`} style={primary.style} data-variant="primary">
            {tx("invite")}
          </button>
        )
      )}
      {(canExport || showGift || showAddInvite) && (
        <MoreMenu
          label={tx("moreActions")}
          buttonLabel={tx("more")}
          items={[
            ...(showAddInvite ? [{ key: "add", label: tx("add"), icon: <UserPlus size={19} strokeWidth={1.8} aria-hidden="true" />, onSelect: () => openAdd(), disabled: !isPublished }] : []),
            ...(showGift ? [{ key: "gift", label: tx("gift"), icon: <Gift size={19} strokeWidth={1.8} aria-hidden="true" />, onSelect: () => onGiftClick!(), disabled: !isPublished }] : []),
            ...(doorDay && showDoorButton && showAddInvite ? [{ key: "invite", label: tx("invite"), icon: <Send size={19} strokeWidth={1.8} aria-hidden="true" />, onSelect: () => openInvite(), disabled: !isPublished }] : []),
            ...(canExport ? [
              { key: "xlsx", label: tx("exportXlsx"), icon: <FileSpreadsheet size={19} strokeWidth={1.8} aria-hidden="true" />, onSelect: () => exportAttendees("xlsx") },
              { key: "csv", label: tx("exportCsv"), icon: <FileText size={19} strokeWidth={1.8} aria-hidden="true" />, onSelect: () => exportAttendees("csv") },
            ] : []),
          ]}
        />
      )}
    </>
  );

  return (
    <SalesUiConfigProvider config={salesUiConfig}>
    <div>
      {toast && (
        <div className="fixed top-4 right-4 z-[120] px-4 py-2.5 bg-zinc-900 text-white text-[13px] font-medium rounded-lg shadow-lg">
          {toast}
        </div>
      )}

      {/* Paid-event sales KPI cards live on the Overview tab
          (<EventRevenueKPIs>). The salesRows aggregates above still back the
          per-row Refund button and the sale lookup for each row. */}

      {/* Optional slot for the host app above the Attendees header
          (cobuntu-admin renders inline content here). Wrapped only when
          given, so consumers that pass nothing get no phantom gap. */}
      {belowRevenueSlot && <div className="mb-6">{belowRevenueSlot}</div>}

      {/* On a phone the header's buttons share one row in equal parts (Invite,
          Check in, More), however many of them this host may use. The shared
          header wraps its actions in a content-wide flex row, so it is reached
          from here rather than changed for every manage tab. */}
      <div className="max-sm:[&_[data-testid=manage-section-header]>div:last-child]:grid max-sm:[&_[data-testid=manage-section-header]>div:last-child]:w-full max-sm:[&_[data-testid=manage-section-header]>div:last-child]:auto-cols-fr max-sm:[&_[data-testid=manage-section-header]>div:last-child]:grid-flow-col">
      <ManageSectionHeader
        title={tx("title")}
        count={attendeeCount}
        subtitle={
          <>
            {/* The tabs below say the same on a phone, where room is short. */}
            <span className="hidden sm:inline">{tx("subtitle")}</span>
            {/* "15 tickets · 12 buyers", when some buyer holds more than one. */}
            {tab === "approved" && someoneHoldsSeveral && (
              <span className="ml-2 tabular-nums" data-testid="tickets-buyers" style={{ color: tone(55) }}>
                {tx("ticketsAndBuyers", { tickets: approved.length, buyers: buyerCount })}
              </span>
            )}
            {/* "4 checked in", from the event day on (T-516). */}
            {tab === "approved" && phase !== "before" && approved.length > 0 && (
              <span className="ml-2 font-semibold tabular-nums" data-testid="checked-in-count" style={{ color: TEXT }}>
                {"· "}{tdoor("checkedInCount", { count: checkedInCount })}
              </span>
            )}
            {/* How many are waiting on the host: a dot and a word, not a pill. */}
            {requiresApproval && pendingAttendees.length > 0 && (
              <span className="ml-2 inline-flex align-middle">
                <StatusDot tone="amber" label={tx("pendingCount", { count: pendingAttendees.length })} />
              </span>
            )}
          </>
        }
        actions={headerActions}
      />
      </div>

      {/* Invitation stats, above the lists. No max-height on the By Host
          list: the page is the only scroller on this tab (a test guards it). */}
      {totalInvited > 0 && (
        <div className="mb-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
          <ManageCard className="p-4 sm:p-5">
            <p className="text-[12.5px] font-medium mb-2" style={{ color: tone(55) }}>{tx("invitationsSent")}</p>
            <p className="text-4xl sm:text-5xl font-semibold tabular-nums leading-none mb-4" style={{ color: TEXT }}>{totalInvited}</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] mb-4" style={{ color: tone(62) }}>
              <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />{tx("acceptedCount", { count: accepted })}</span>
              <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-blue-500" />{tx("pendingInvCount", { count: pending })}</span>
              <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full" style={{ background: tone(30) }} />{tx("expiredCount", { count: expired })}</span>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-medium" style={{ color: tone(62) }}>{tx("acceptanceRate")}</span>
                <span className="text-[11px] font-semibold tabular-nums" style={{ color: TEXT }}>{acceptanceRate}%</span>
              </div>
              <div className="h-2 w-full rounded-full overflow-hidden" style={{ background: tone(7) }}>
                <div className="h-full bg-emerald-500 transition-all" style={{ width: `${acceptanceRate}%` }} />
              </div>
            </div>
          </ManageCard>

          <ManageCard className="p-1">
            <div className="flex items-center justify-between px-4 pt-3 pb-2">
              <span className="text-[12.5px] font-medium" style={{ color: tone(55) }}>{tx("byHost")}</span>
              <span className="text-[11px] tabular-nums" style={{ color: tone(55) }}>{tx("acceptedSent")}</span>
            </div>
            {byInviter.length > 0 ? (
              <div>
                {byInviter.map((inv, i) => (
                  <div key={inv.userId} className="flex items-center justify-between px-4 py-2.5" style={i > 0 ? { borderTop: `1px solid ${HAIRLINE_SOFT}` } : undefined}>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar user={{ name: inv.name, profileImage: inv.profileImage || undefined, id: inv.userId }} className="w-7 h-7" />
                      <span className="text-[13px] font-medium truncate" style={{ color: TEXT }}>{inv.name}</span>
                    </div>
                    <div className="flex items-center gap-1 text-[13px] tabular-nums shrink-0">
                      <span className="font-semibold" style={{ color: TEXT }}>{inv.accepted}</span>
                      <span style={{ color: tone(50) }}>/ {inv.totalSent}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="px-4 py-6 text-center text-[12px]" style={{ color: tone(50) }}>{tx("noHostBreakdown")}</div>
            )}
          </ManageCard>
        </div>
      )}

      {/* Sub-lists + search. The segmented control scrolls sideways on a
          phone when it has more pills than fit (sideways only: the page stays
          the one vertical scroller).

          The row WRAPS: lg is the screen's width, not this column's. Beside
          the app's sidebar, in Portuguese, the search, Filtrar and "Ordenar:
          Mais recentes primeiro" did not fit next to the lists, nothing could
          give, and the whole tab grew wider than the page (header buttons and
          table cut off on the right). Now the search and buttons drop to the
          next line instead. */}
      <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
        <div className="-mx-1 min-w-0 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div
            role="group"
            aria-label={tx("listsAria")}
            // Full width on a phone, the lists sharing it equally; from sm up
            // as wide as its pills.
            className="flex w-full gap-0.5 whitespace-nowrap p-[2px] sm:inline-flex sm:w-auto"
            style={{ background: tone(5), borderRadius: PILL_RADIUS }}
          >
            {tabs.map((t) => {
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTab(t.key)}
                  className="inline-flex h-10 flex-1 shrink-0 items-center justify-center gap-1.5 px-3.5 text-[14px] cursor-pointer transition-colors sm:flex-none sm:text-[13px]"
                  style={active
                    ? { background: PAGE_BG, color: TEXT, fontWeight: 600, borderRadius: PILL_RADIUS, boxShadow: "0 1px 2px rgba(10,10,10,0.08)" }
                    : { color: tone(62), fontWeight: 500, borderRadius: PILL_RADIUS }}
                >
                  {t.label}
                  {t.count > 0 && (
                    <span className="tabular-nums" style={{ color: tone(active ? 50 : 42), fontWeight: 500 }}>{t.count}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* On a phone the search and one Filter button share a row; Sort and
            Group live inside the Filter sheet there (PeopleFilterToolbar). */}
        <div className="flex min-w-0 max-w-full items-center gap-2 sm:flex-wrap lg:justify-end">
        {(current.total > 0 || q) && (
          <label
            data-emui="search"
            className={`flex h-11 min-w-0 flex-1 items-center gap-2 border px-3.5 sm:flex-none ${filterable ? "sm:w-[240px]" : "sm:w-[280px]"}`}
            style={{ background: PAGE_BG, borderColor: tone(14), borderRadius: PILL_RADIUS, color: tone(50) }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tx("searchPlaceholder")}
              aria-label={tx("searchAria")}
              // 16px on a phone: smaller text makes iOS zoom the page on focus.
              className="min-w-0 flex-1 border-0 bg-transparent text-[16px] outline-none sm:text-[13.5px]"
              style={{ color: TEXT }}
            />
          </label>
        )}
        {filterable && current.total > 0 && (
          <PeopleFilterToolbar
            cfg={filterCfg}
            people={people}
            questions={questions}
            filters={pf.filters}
            onFilters={pf.setFilters}
            sort={pf.sort}
            onSort={pf.setSort}
            group={groupBy}
            onGroup={pf.setGroup}
            words={words}
          />
        )}
        </div>
      </div>

      {filtersOn && current.total > 0 && (
        <>
          <ActiveFilterChips cfg={filterCfg} filters={pf.filters} onFilters={pf.setFilters} shown={filtered.length} total={current.total} />
          <ShownCount cfg={filterCfg} filters={pf.filters} shown={filtered.length} total={current.total} />
        </>
      )}

      {/* The list. Every sub-list grows to its full height on purpose: a
          fixed-height box with its own scrollbar inside a page that also
          scrolls gave two scrollers on one screen, and the page must be the
          only one. Do not add max-h / overflow-y back (a test guards it). */}
      {current.total === 0 ? (
        <SharedEmptyState icon={empties[tab].icon} title={empties[tab].title} body={empties[tab].body} />
      ) : current.shown.length === 0 ? (
        <ManageCard>
          <p className="px-5 py-10 text-center text-[13px]" style={{ color: tone(58) }}>{tx("noMatches")}</p>
        </ManageCard>
      ) : filtersOn && filtered.length === 0 ? (
        <ManageCard>
          <NoFilterMatches cfg={filterCfg} onClear={() => pf.setFilters(NO_FILTERS)} />
        </ManageCard>
      ) : (
        <ManageCard data-testid="attendee-list">
          {hasColumns && (
            <ColumnHeader className={doorOn ? (answerCol ? HEADER_GRID_ANSWER_DOOR : HEADER_GRID_DOOR) : (answerCol ? HEADER_GRID_ANSWER : HEADER_GRID)}>
              <span className="col-span-2">{tx("colAttendee")}</span>
              <span>{tx("colTicket")}</span>
              <span>{tx("colPaid")}</span>
              {answerCol && <span className="truncate">{answerCol.label}</span>}
              <span>{tx("colStatus")}</span>
              {doorOn && <span>{tdoor("columnHeader")}</span>}
              <span />
            </ColumnHeader>
          )}

          {/* The attendance lists, filtered, sorted and (if asked) grouped. */}
          {filterable && (groups && groupBy === "buyer"
            ? groups.map((g, gi) => renderBuyerGroup(g, gi > 0))
            : groups
            ? groups.map((g, gi) => {
                const name = g.key === ""
                  ? (groupBy === "option" ? tf("noTicket") : tf("howSelf"))
                  : groupBy === "option" ? (tierOrder.find((o) => o.id === g.key)?.name || tf("noTicket")) : (howLabel[g.key] ?? g.key);
                const open = !pf.folded.has(g.key);
                return (
                  <div key={`g-${g.key}`} data-testid="attendee-group">
                    <GroupHeader cfg={filterCfg} by={groupBy} name={name} count={g.people.length}
                      total={g.total ? fmtAmount(g.total.minor, g.total.currency) : null}
                      open={open} onToggle={() => pf.toggleFold(g.key)} first={gi === 0} />
                    {/* Every row under a group heading is divided from what is above it. */}
                    {open && g.people.map((p) => renderAttendeeRow(p.item, true))}
                  </div>
                );
              })
            : filtered.map((p, i) => renderAttendeeRow(p.item, i > 0)))}

          {tab === "refunded" && (current.shown as SaleRow[]).map((sale, i) => (
            <RefundedRow key={sale.id} sale={sale} divided={i > 0} />
          ))}

          {tab === "invitations" && (current.shown as Invitation[]).map((inv, i) => (
            <InvitationRow key={inv.id} inv={inv} divided={i > 0}
              resending={resending === inv.id}
              isPast={isPast}
              onResend={canGuests ? () => handleResend(inv.id) : undefined} />
          ))}
        </ManageCard>
      )}

      <AttendeeDetailDrawer
        attendee={drawerAttendee}
        onClose={() => setDrawerAttendee(null)}
        canPromoteToHost={
          drawerAttendee && canPromoteAttendeeToHost
            ? canPromoteAttendeeToHost(drawerAttendee)
            : false
        }
        onPromoteToHost={onPromoteAttendeeFromDrawer}
        onRename={canGuests ? renameGuest : undefined}
        onRemove={canGuests ? removeGivenPlace : undefined}
        // Only a place a host gave, still active, with no money behind it.
        canRemove={canGuests && !!drawerAttendee
          && !!(drawerAttendee.addedBy || drawerAttendee.giftedBy)
          && (drawerAttendee.status || "APPROVED") === "APPROVED"
          && !findSaleForAttendee(drawerAttendee)}
        payment={drawerAttendee ? paymentFor(drawerAttendee) : undefined}
        orderTickets={drawerAttendee ? orderTicketsFor(drawerAttendee) : undefined}
        orderRefund={drawerAttendee ? orderRefundFor(drawerAttendee) : undefined}
        checkIn={drawerAttendee ? checkInFor(drawerAttendee) : undefined}
      />

      {/* Phase H of host-refunds-and-sales-visibility (2026-05-25):
          per-attendee refund modal. Lives at the section root so
          ApprovedRow can trigger it via setRefundSale. On success
          we bump salesRefreshTick to refetch the sales map. */}
      <RefundSaleModal
        sale={refundSale}
        communityTag={communityTag}
        open={refundSale !== null}
        onClose={() => setRefundSale(null)}
        onRefunded={() => {
          setRefundSale(null);
          setSalesRefreshTick((t) => t + 1);
          showToast(tx("toastRefundIssued"));
        }}
      />
      <RefundOrderModal
        open={refundOrder !== null}
        onClose={() => setRefundOrder(null)}
        onRefunded={(count) => {
          setSalesRefreshTick((t) => t + 1);
          showToast(tx("toastOrderRefunded", { count }));
        }}
        communityTag={communityTag}
        eventId={event.id}
        buyerName={refundOrder?.buyerName ?? null}
        lines={refundOrder?.lines ?? []}
        total={refundOrder?.total ?? ""}
        saleIds={refundOrder?.saleIds ?? []}
        bypass={refundOrder?.bypass ?? false}
      />

    </div>
    </SalesUiConfigProvider>
  );

  // ─── Deprecated 2026-06-14 (Reserve-Before-Decide cutover) ──────────
  // PaymentExpiryBadge / LastReminderStamp / PaymentPendingRow /
  // ResendConfirmDialog used to render the 48h Pay-now-link surfaces.
  // Under the new escrow flow there is no Pay-now window: the buyer's
  // card is charged at reservation time and the host's decision either
  // releases the funds or auto-refunds the buyer net of Stripe's fee.
  // All four components + their handlers were deleted in this PR.

  /** One attendance row for the list on screen, with the answer being filtered on, if any. */
  function renderAttendeeRow(a: any, divided: boolean) {
    const answer = answerCol ? answerFor(a) : undefined;
    const sale = findSaleForAttendee(a);
    if (tab === "pending") return (
      <PendingRow key={a.id} a={a} divided={divided} sale={sale} answer={answer}
        loading={loadingAction === a.id}
        isPast={isPast}
        canAct={canGuests}
        onApprove={() => handleAttendeeAction(a.id, "approve")}
        onReject={() => handleAttendeeAction(a.id, "reject")}
        onOpen={() => setDrawerAttendee(a)} />
    );
    if (tab === "rejected") return <RejectedRow key={a.id} a={a} divided={divided} sale={sale} answer={answer} onOpen={() => setDrawerAttendee(a)} />;
    if (tab === "cancelled") return <CancelledRow key={a.id} a={a} divided={divided} sale={sale} answer={answer} onOpen={() => setDrawerAttendee(a)} />;
    return (
      <ApprovedRow key={a.id} a={a} divided={divided} sale={sale} answer={answer}
        isPaid={isPaid}
        onOpen={() => setDrawerAttendee(a)} />
    );
  }

  /** The name of whoever paid for this place: their own place's name, else how the companion names them. */
  function buyerNameOf(a: any): string {
    const { own } = buyerOfPlace(a);
    return own ? String(own.name || own.user?.name || own.email || "") : (purchaserLabel(a) || "");
  }

  /*
   * A buyer with several tickets (T-514): one row saying how many and which,
   * with what they paid in all; it opens to each ticket's own row, and each of
   * those opens the drawer. A buyer with one ticket is just that ticket's row.
   */
  function renderBuyerGroup(g: Group<any>, divided: boolean) {
    // The buyer's own ticket first, then the ones they bought for others.
    const places = g.people.map((p) => p.item).sort((x, y) => Number(!!x.companion) - Number(!!y.companion));
    if (places.length === 1) return renderAttendeeRow(places[0], divided);
    const own = places.find((a) => String(a.id) === g.key) ?? null;
    const name = own ? (own.name || own.user?.name || tx("unknown")) : (g.people[0]!.buyer?.name || tx("unknown"));
    const open = openBuyers.has(g.key);
    const mix = tierMixOf(places);
    const onLumaOnly = places.every((a) => fromLuma.has(a.id));
    return (
      <div key={`b-${g.key}`} data-testid="buyer-group">
        <ListRow
          avatar={avatarFor(own ?? { name })}
          name={name}
          guestLabel={own?.type === "guest" ? tx("guest") : undefined}
          sub={own ? handleOf(own) : []}
          ticket={
            <>
              {tx("buyerTickets", { count: places.length })}
              {mix && <span className="hidden truncate text-[12px] md:block" style={{ color: tone(58) }}>{mix}</span>}
            </>
          }
          paid={g.total ? fmtAmount(g.total.minor, g.total.currency) : onLumaOnly ? tx("paidOnLuma") : null}
          status={<StatusDot tone="green" label={tx("confirmed")} />}
          door={doorOn ? doorCell(places) : undefined}
          answer={answerCol ? answerFor(own ?? places[0]) : undefined}
          onOpen={() => toggleBuyer(g.key)}
          expanded={open}
          divided={divided}
        />
        {open && (
          // Indented under the buyer; the columns stay aligned because only
          // the name column gives up the room.
          <div data-testid="buyer-tickets" className="md:pl-12" style={{ background: tone(2.5) }}>
            {places.map((a) => renderAttendeeRow(a, true))}
          </div>
        )}
      </div>
    );
  }

  /** "1 Wine included · 1 Without wine": how many of each ticket. */
  function tierMixOf(places: any[]): string {
    const counts = new Map<string, number>();
    for (const a of places) {
      const t = a.tier?.name;
      if (t) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    // In the event's own ticket order, so every buyer's mix reads the same way.
    const rank = (name: string) => {
      const i = tierOrder.findIndex((o) => o.name === name);
      return i < 0 ? tierOrder.length : i;
    };
    return Array.from(counts).sort(([a], [b]) => rank(a) - rank(b)).map(([t, n]) => `${n} ${t}`).join(" · ");
  }

  /*
   * Every ticket this place's buyer holds, for the drawer's Tickets section:
   * each with its own Refund, since each ticket is its own sale. Only when
   * there are two or more; one ticket keeps the Payment section.
   */
  /*
   * The drawer's Check-in (T-516, board 10): every ticket the buyer holds,
   * Came (when, by whom) or Missed / Not yet, with Undo or Mark came.
   */
  function checkInFor(a: any): AttendeeCheckIn | undefined {
    if (phase === "before" || (a.status && a.status !== "APPROVED")) return undefined;
    const list = placesByBuyer.get(buyerOfPlace(a).key);
    const places = list && list.length > 1 ? list : [a];
    const buyer = buyerNameOf(a);
    return {
      title: tdoor("columnHeader"),
      rows: places.map((p) => {
        const ci = checkInOf(p);
        const id = String(p.id);
        const who = places.length > 1
          ? (p.companion && !p.name ? tx("guestOf", { buyer }) : tx("ticketFor", { name: p.name || p.user?.name || buyer }))
          : null;
        let detail: string | null = null;
        if (ci) {
          const by = ci.by ? hostNameById.get(ci.by) : undefined;
          if (ci.source === "LUMA") detail = tdoor("viaLuma");
          else if (ci.late) detail = by ? tdoor("lateTick", { name: by }) : tdoor("lateTickNoName");
          else detail = tdoor("inAt", { time: timeOf(ci.at, event?.timezone) }) + (by ? ` · ${by}` : "");
        }
        return {
          id,
          who,
          in: !!ci,
          state: ci ? tdoor("came") : phase === "after" ? tdoor("missed") : tdoor("notYet"),
          detail,
          action: canCheckIn
            ? {
                label: ci ? tdoor("undo") : phase === "after" ? tdoor("markCame") : tdoor("checkIn"),
                onClick: () => { void doorSet([id], !ci); },
                busy: doorBusy.has(id),
              }
            : undefined,
        };
      }),
    };
  }

  function orderTicketsFor(a: any): AttendeeOrderTicket[] | undefined {
    const list = placesByBuyer.get(buyerOfPlace(a).key);
    if (!list || list.length < 2) return undefined;
    const buyer = buyerNameOf(a);
    return list.map((p) => ({
      id: String(p.id),
      ticket: p.tier?.name || null,
      who: p.companion
        ? (p.name ? tx("ticketFor", { name: p.name }) : tx("guestOf", { buyer }))
        : tx("ticketFor", { name: p.name || p.user?.name || buyer }),
      current: p.id === a.id,
      payment: paymentFor(p),
    }));
  }

  /*
   * Refund both under the drawer's Tickets (board 05 D/E): one refund for the
   * whole order, one email to the buyer. Only for a role that refunds, and
   * only when every ticket is one order's (orderRefundOf has the rules).
   */
  function orderRefundFor(a: any): AttendeeOrderRefund | undefined {
    if (!canRefund) return undefined;
    const list = placesByBuyer.get(buyerOfPlace(a).key);
    if (!list || list.length < 2) return undefined;
    const policy = event?.refundPolicy as { mode?: string } | null | undefined;
    const tickets = list.map((p) => {
      const sale = findSaleForAttendee(p);
      return { place: p, sale, state: refundStateOf(sale, policy) };
    });
    const plan = orderRefundOf(tickets);
    if (!plan) return undefined;
    const n = list.length;
    if (plan.kind === "blocked") {
      return { title: "", action: "", note: n === 2 ? td("refundBothNone") : td("refundAllNone") };
    }
    const total = money(tickets[0].sale!, plan.totalCents);
    return {
      title: n === 2 ? td("refundBoth") : td("refundAll", { count: n }),
      note: tickets.some((t) => t.state === "refund-extended") ? td("refundExtended") : td("refundInWindow"),
      action: n === 2 ? td("refundBothAction", { amount: total }) : td("refundAllAction", { amount: total }),
      onRefund: () => setRefundOrder({
        saleIds: plan.saleIds,
        bypass: plan.bypass,
        total,
        buyerName: buyerNameOf(a) || null,
        lines: tickets.map((t) => ({ label: t.place.tier?.name || td("ticket"), amount: money(t.sale!) })),
      }),
    };
  }

  /** Who bought a companion place: their email, or the member they are in this list. */
  function purchaserLabel(a: any): string | null {
    if (a.purchaserEmail) return a.purchaserEmail;
    if (!a.purchaserUserId) return null;
    const buyer = attendees.find((x: any) => x.user?.id === a.purchaserUserId);
    if (!buyer) return null;
    const tag = buyer.usertag || buyer.user?.usertag;
    return tag ? `@${tag}` : (buyer.name || null);
  }

  /** "@ana", or nothing. The handle is the row's second line; the email is not. */
  function handleOf(a: any): string[] {
    const tag = a.user?.usertag || a.usertag;
    return tag ? [`@${tag}`] : [];
  }

  /*
   * "Registered 12 Nov 2026": when the person got their place. The server
   * sends registeredAt to hosts only, so a public viewer (or an older
   * backend) gets nothing here and the row reads as before.
   */
  function registeredOf(a: any): string[] {
    const date = formatShortDate(a.registeredAt);
    return date ? [tx("registeredOn", { date })] : [];
  }

  /*
   * What a place cost, as the row and the drawer both say it. "Complimentary"
   * means a paid event with NO payment behind this place; a companion place is
   * paid by whoever bought it, so lacking a match is not the same as being
   * comped. It also needs the sales list loaded (see salesLoaded).
   */
  function paidLabelFor(a: any, sale: SaleRow | undefined): string | null {
    // Luma took this money: what was paid there, or nothing for a reader who
    // may not see it. Never "Complimentary".
    const luma = fromLuma.get(a.id);
    if (luma) {
      return luma.amountMinor != null ? `${SYMBOLS[luma.currency ?? "EUR"] || luma.currency} ${(luma.amountMinor / 100).toFixed(2)}` : null;
    }
    return sale
      ? money(sale)
      : !isPaid
        ? `${SYMBOLS[currency] || currency} 0.00`
        : !a.companion && salesLoaded ? tx("complimentary") : null;
  }

  /*
   * The drawer's Payment section. Refund lives there, not on the row: the row
   * keeps the amount, the drawer says what can be done about it (see
   * refundStateOf for the matrix). onRefund only for a role that refunds.
   */
  function paymentFor(a: any): AttendeePayment {
    const sale = findSaleForAttendee(a);
    return {
      paid: paidLabelFor(a, sale),
      paidOn: sale?.createdAt ?? null,
      refund: refundStateOf(sale, event?.refundPolicy as { mode?: string } | null | undefined),
      refundAmount: sale ? money(sale) : undefined,
      onRefund: canRefund && sale ? () => setRefundSale(sale) : undefined,
    };
  }

  function money(sale: SaleRow, cents: number = sale.grossAmount): string {
    return `${SYMBOLS[sale.currency] || sale.currency} ${(cents / 100).toFixed(2)}`;
  }

  function avatarFor(a: any) {
    return <UserAvatar user={a.user || { name: a.name }} className="w-9 h-9" />;
  }

  function ApprovedRow({ a, sale, onOpen, divided, answer }: {
    a: any;
    sale?: SaleRow;
    /** The answer to the question being filtered on; undefined = no answer column. */
    answer?: string;
    isPaid: boolean;
    onOpen: () => void;
    divided: boolean;
  }) {
    // Second line: the handle, plus what tells this place apart when there is
    // no handle. The email is no longer on the row (it is in the drawer, and
    // search still finds it).
    const sub = handleOf(a);
    // A companion place (an extra ticket bought for somebody else) has no
    // account and no email of its own: say who bought it, or the row has
    // nothing to identify it by.
    if (a.companion) {
      const buyer = purchaserLabel(a);
      if (buyer) sub.push(tx("boughtBy", { buyer }));
    }
    // How a host-made place arrived (add-vs-gift.md): added, or a gift (opened or not).
    const howArrived = arrivalLabel(a);
    if (howArrived) sub.push(howArrived);
    sub.push(...registeredOf(a));
    const luma = fromLuma.get(a.id);
    if (luma) sub.push(tx(isPaid ? "boughtOnLuma" : "signedUpOnLuma"));
    // The amount, nothing to press: Refund is in the drawer's Payment section.
    const paid = paidLabelFor(a, sale);
    // Luma let them in at 0 on a priced ticket: say so on every viewport, so
    // the host decides before the night whether it was a comp.
    const unpaidOnLuma = luma?.listPriceMinor
      ? tx("lumaUnpaid", { price: `${SYMBOLS[luma.currency ?? "EUR"] || luma.currency} ${(luma.listPriceMinor / 100).toFixed(2)}` })
      : null;

    return (
      <ListRow
        avatar={avatarFor(a)}
        name={a.name || a.user?.name || tx("unknown")}
        guestLabel={a.type === "guest" ? tx("guest") : undefined}
        sub={sub}
        lines={unpaidOnLuma ? (
          <p className="truncate text-[12px] mt-0.5 text-amber-700" data-testid="luma-unpaid">{unpaidOnLuma}</p>
        ) : undefined}
        ticket={a.tier?.name}
        paid={paid}
        status={<StatusDot tone="green" label={tx("confirmed")} />}
        door={doorOn ? doorCell([a]) : undefined}
        answer={answer}
        onOpen={onOpen}
        divided={divided}
      />
    );
  }

  // The `isPast` flag mirrors the section-level flag. Approving a
  // PENDING attendance after the event has ended produces a junk-data
  // path (the would-be attendee can never actually attend), so we lock
  // Approve on past events. Reject stays open — it's the legitimate
  // cleanup path for the pending queue post-event.
  function PendingRow({ a, sale, loading, onApprove, onReject, onOpen, isPast, divided, canAct = true, answer }: { a: any; sale?: SaleRow; answer?: string; loading: boolean; onApprove: () => void; onReject: () => void; onOpen: () => void; isPast: boolean; divided: boolean; /** False: the viewer's role reads requests but does not decide them. */ canAct?: boolean }) {
    // Held money for paid+approval applicants. Under the Reserve-Before-
    // Decide flow the buyer pre-paid at reservation time; the funds sit in
    // Cobuntu's platform escrow with sale.payoutStatus='ESCROW' until the host
    // approves (release) or rejects (auto-refund net of Stripe's processing
    // fee per T&Cs §7.6). Showing the held amount tells the host exactly how
    // much money is on the line for this decision.
    const heldInEscrow = !!sale && sale.payoutStatus === "ESCROW" && sale.refundStatus === "NONE";
    const card = cardRequests.get(a.id);
    const cardAmount = card ? `${SYMBOLS[card.currency] || card.currency} ${(card.amount / 100).toFixed(2)}` : "";
    const due = card?.status === "PAYMENT_DUE";
    const charging = card?.status === "CHARGING";
    const approveBtn = pill("primary");
    const rejectBtn = pill("outline");
    return (
      <ListRow
        avatar={avatarFor(a)}
        name={a.name || a.user?.name || tx("unknown")}
        guestLabel={a.type === "guest" ? tx("guest") : undefined}
        sub={[...handleOf(a), ...registeredOf(a)]}
        ticket={a.tier?.name}
        lines={due ? (
          <p className="mt-0.5 text-[12px] text-amber-700" data-testid="card-payment-due">
            {card!.paymentDueAt
              ? tx("cardFailedUntil", { date: new Date(card!.paymentDueAt).toLocaleString(dateLocale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) })
              : tx("cardFailed")}
          </p>
        ) : undefined}
        paid={card ? tx(due ? "cardUnpaid" : "cardIfApproved", { amount: cardAmount }) : heldInEscrow ? tx("held", { amount: money(sale!) }) : null}
        paidTitle={card ? tx("cardTitle") : heldInEscrow ? tx("heldTitle") : undefined}
        status={<StatusDot tone="amber" label={tx(due ? "waitingForPayment" : charging ? "chargingCard" : "pending")} />}
        answer={answer}
        actions={!canAct || charging ? undefined :
          <>
            {!due && <button type="button" onClick={onApprove} disabled={loading || isPast}
              title={isPast ? tx("approveDisabledPast") : undefined}
              className={`${approveBtn.className} md:h-9 md:px-4 md:text-[12.5px]`} style={approveBtn.style} data-variant="primary">
              {tx("approve")}
            </button>}
            <button type="button" onClick={onReject} disabled={loading}
              className={`${rejectBtn.className} md:h-9 md:text-[12.5px]`} style={rejectBtn.style} data-variant="outline">
              {tx("reject")}
            </button>
          </>
        }
        onOpen={onOpen}
        divided={divided}
      />
    );
  }

  /**
   * The refund state of a sale tied to a non-active attendance (CANCELLED or
   * REJECTED row), as plain words in the Paid column. Nothing when there is
   * no sale or the sale wasn't refunded.
   *
   * No amount on purpose: the precise amount differs by which refund pathway
   * fired:
   *   - Post-conversion refund (Flow 29 today): buyer gets gross back,
   *     host eats the Stripe fee via seller_payout_debits.
   *   - Pre-conversion refund (new Flow 11.5 self-cancel + Flow 14
   *     host reject): buyer gets gross-minus-Stripe-fee, host is not
   *     charged (T&Cs §7.6).
   * Both look identical from a SaleRow snapshot. Hosts who want the exact
   * figure can open the attendee or the sales view; this is the at-a-glance
   * "money was returned" signal.
   */
  function refundWords(sale?: SaleRow): { text: string; title: string } | null {
    if (!sale) return null;
    if (sale.refundStatus === "FULL") return { text: tx("refunded"), title: tx("refundedTitle") };
    if (sale.refundStatus === "PARTIAL") return { text: tx("partialRefund"), title: tx("partialRefundTitle") };
    return null;
  }

  function RejectedRow({ a, sale, onOpen, divided, answer }: { a: any; sale?: SaleRow; onOpen: () => void; divided: boolean; answer?: string }) {
    const refund = refundWords(sale);
    return (
      <ListRow
        avatar={avatarFor(a)}
        name={a.name || a.user?.name || tx("unknown")}
        guestLabel={a.type === "guest" ? tx("guest") : undefined}
        sub={[...handleOf(a), ...registeredOf(a)]}
        ticket={a.tier?.name}
        paid={refund?.text ?? null}
        paidTitle={refund?.title}
        status={<StatusDot tone="red" label={tx("rejected")} />}
        answer={answer}
        onOpen={onOpen}
        divided={divided}
      />
    );
  }

  function CancelledRow({ a, sale, onOpen, divided, answer }: { a: any; sale?: SaleRow; onOpen: () => void; divided: boolean; answer?: string }) {
    // Why they left: self-cancel / admin removal / (historical) 48h payment
    // timeout, so hosts can scan exits at a glance without opening the
    // drawer. PAYMENT_TIMEOUT will be backfilled to NULL in the matching
    // backend cleanup PR; the label stays so historical rows still read.
    const reasonLabels: Record<string, string> = {
      USER_REQUEST: tx("reasonSelfCancelled"),
      ADMIN_REMOVAL: tx("reasonRemovedByHost"),
      PAYMENT_TIMEOUT: tx("reasonPaymentTimedOut"),
    };
    const reason = a.cancellationReason ? reasonLabels[a.cancellationReason] : null;
    const refund = refundWords(sale);
    return (
      <ListRow
        avatar={avatarFor(a)}
        name={a.name || a.user?.name || tx("unknown")}
        guestLabel={a.type === "guest" ? tx("guest") : undefined}
        sub={[...handleOf(a), ...(reason ? [reason] : []), ...registeredOf(a)]}
        ticket={a.tier?.name}
        paid={refund?.text ?? null}
        paidTitle={refund?.title}
        status={<StatusDot tone="grey" label={tx("cancelled")} />}
        answer={answer}
        onOpen={onOpen}
        divided={divided}
      />
    );
  }

  /**
   * One refunded sale. Buyer + refund amount + when + (optional) reason + a
   * "Credit note" link that opens the Stripe credit-note PDF in a new tab.
   *
   * Render decisions:
   *   - Identity: prefer the resolved buyer name; fall back to email
   *     for guest checkouts (sale.buyerEmail). Hosts still need to
   *     recognise the person even when there's no users row.
   *   - Amount: refund.amount when present, else the gross (full
   *     refund). Lifted from the sale's currency so EUR/USD events
   *     render correctly.
   *   - PDF link: prefers stripeHostedUrl (Stripe's permanent share
   *     URL — stripeInvoicePdf rotates after ~30 days and 404s on old
   *     credit notes; see feedback_stripe_rotating_pdf_urls).
   *   - Missing credit note: the cascade creates the credit-note
   *     async/fire-and-forget after the refund itself completes, so
   *     there's a window where refund exists but creditNote doesn't.
   *     In that case say "Credit note pending" instead of a broken link.
   *
   * Timing reads off refund.createdAt when available (the actual Stripe-side
   * refund timestamp) and falls back to the sale createdAt otherwise.
   */
  function RefundedRow({ sale, divided }: { sale: SaleRow; divided: boolean }) {
    const buyerName = sale.buyer?.name || sale.buyerEmail || tx("unknown");
    const refundAmount = sale.refund?.amount ?? sale.grossAmount;
    const refundedAt = sale.refund?.createdAt
      ? new Date(sale.refund.createdAt)
      : new Date(sale.createdAt);
    const refundedAtLabel = refundedAt.toLocaleDateString(dateLocale, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    const creditNoteUrl = sale.creditNote?.stripeHostedUrl || sale.creditNote?.stripeInvoicePdf || null;
    return (
      <ListRow
        avatar={
          <UserAvatar
            user={{
              id: sale.buyer?.id || undefined,
              name: sale.buyer?.name || undefined,
              usertag: sale.buyer?.usertag || undefined,
            }}
            className="w-9 h-9"
          />
        }
        name={buyerName}
        sub={sale.buyer?.usertag ? [`@${sale.buyer.usertag}`] : []}
        lines={
          <>
            {sale.refund?.reason && (
              <p className="truncate text-[12px] mt-0.5" style={{ color: tone(58) }}>{tx("reason", { reason: sale.refund.reason })}</p>
            )}
            {sale.refund?.bypassReason && (
              <p className="truncate text-[12px] mt-0.5 text-amber-700" title={tx("policyOverrideTitle")}>
                {tx("policyOverride", { reason: sale.refund.bypassReason })}
              </p>
            )}
          </>
        }
        // No ticket on a sale: the refund date takes that column.
        ticket={refundedAtLabel}
        paid={money(sale, refundAmount)}
        status={<StatusDot tone="grey" label={sale.refundStatus === "PARTIAL" ? tx("partialRefund") : tx("refunded")} />}
        actions={creditNoteUrl ? (
          <a
            href={creditNoteUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={tx("creditNoteTitle")}
            className="inline-flex min-h-[44px] items-center gap-1 text-[12px] font-medium underline-offset-2 hover:underline cursor-pointer md:min-h-0"
            style={{ color: TEXT }}
          >
            {tx("creditNote")}
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
              <path d="M7 17 17 7" />
              <path d="M7 7h10v10" />
            </svg>
          </a>
        ) : (
          <span title={tx("creditNotePendingTitle")} className="text-[12px] cursor-help" style={{ color: tone(50) }}>
            {tx("creditNotePending")}
          </span>
        )}
        divided={divided}
      />
    );
  }

  // `isPast`: gates Resend. Re-sending an invitation to a past event
  // delivers a link to an ended event — junk path. The row itself
  // stays visible (hosts may still want to see the invitation history).
  function InvitationRow({ inv, resending, isPast, onResend, divided }: { inv: Invitation; resending: boolean; isPast: boolean; /** Absent: the viewer's role does not resend. */ onResend?: () => void; divided: boolean }) {
    return (
      <ListRow
        avatar={inv.invitedUser?.profileImage ? (
          <img src={inv.invitedUser.profileImage} alt="" className="w-9 h-9 rounded-full object-cover" />
        ) : (
          <span className="flex w-9 h-9 items-center justify-center rounded-full" style={{ background: tone(6), color: tone(55) }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
          </span>
        )}
        // No account: the address IS the identity, so it is the name and
        // there is no second line repeating it.
        name={inv.invitedUser?.name || inv.email}
        sub={inv.invitedUser?.usertag ? [`@${inv.invitedUser.usertag}`] : []}
        status={<StatusDot tone="blue" label={tx("pending")} />}
        trailing={!onResend ? undefined :
          <button type="button" onClick={onResend} disabled={resending || isPast}
            aria-label={tx("resendInvitation")}
            title={isPast ? tx("resendDisabledPast") : tx("resendInvitation")}
            className="flex h-11 w-11 items-center justify-center cursor-pointer hover:bg-[rgba(128,128,128,0.08)] disabled:cursor-not-allowed disabled:opacity-40 md:h-9 md:w-9"
            style={{ color: tone(60), borderRadius: PILL_RADIUS }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="23 4 23 10 17 10" />
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
            </svg>
          </button>
        }
        divided={divided}
      />
    );
  }
}

/*
 * One grid, two layouts.
 *
 * Phone: avatar | name (and "Ticket · Paid" under it) | status, actions on a
 * row of their own. Desktop (md+): the table, ATTENDEE | TICKET | PAID |
 * STATUS | chevron, with row actions tucked under Paid and Status.
 *
 * The SAME cells move between the two by grid placement, rather than
 * rendering a phone copy and a desktop copy: two copies would put every
 * button and amount on the page twice for screen readers and tests.
 */
/*
 * Each cell is placed with ONE grid-area per breakpoint, never a start plus a
 * span. Tailwind's span utilities compile to the grid-row/grid-column
 * SHORTHANDS, so a desktop row-span reset the row a base row start had set:
 * on a desktop the name auto-placed into the 36px avatar column, the avatar
 * fell to a second row and the status followed it (live on 2026-11-28).
 * grid-area sets all four lines at once, so nothing can be half-reset.
 *
 * Phone (5 columns): avatar | name over "ticket · paid" | status | trailing.
 * Desktop (6): avatar | name | ticket | paid | status | chevron or trailing.
 */
const ROW_GRID =
  "grid grid-cols-[48px_minmax(0,auto)_minmax(0,1fr)_auto_auto] md:grid-cols-[36px_minmax(0,1fr)_140px_110px_130px_minmax(20px,auto)] md:gap-x-4";
const HEADER_GRID = "md:grid-cols-[36px_minmax(0,1fr)_140px_110px_130px_minmax(20px,auto)] md:gap-x-4";
/*
 * The same table with one more column, the answer to the question being
 * filtered on (so a host sees why each person matched). Desktop only: on a
 * phone the answer is a line under the name instead, since a column has no
 * room there. Literal classes for the same reason as above.
 */
const ROW_GRID_ANSWER =
  "grid grid-cols-[48px_minmax(0,auto)_minmax(0,1fr)_auto_auto] md:grid-cols-[36px_minmax(0,1fr)_140px_110px_170px_130px_minmax(20px,auto)] md:gap-x-4";
const HEADER_GRID_ANSWER = "md:grid-cols-[36px_minmax(0,1fr)_140px_110px_170px_130px_minmax(20px,auto)] md:gap-x-4";
/*
 * With the Check-in column (T-516, from the event day on): one more 170px
 * column after Status. Literal classes, as above.
 */
const ROW_GRID_DOOR =
  "grid grid-cols-[48px_minmax(0,auto)_minmax(0,1fr)_auto_auto] md:grid-cols-[36px_minmax(0,1fr)_140px_110px_130px_170px_minmax(20px,auto)] md:gap-x-4";
const HEADER_GRID_DOOR = "md:grid-cols-[36px_minmax(0,1fr)_140px_110px_130px_170px_minmax(20px,auto)] md:gap-x-4";
const ROW_GRID_ANSWER_DOOR =
  "grid grid-cols-[48px_minmax(0,auto)_minmax(0,1fr)_auto_auto] md:grid-cols-[36px_minmax(0,1fr)_140px_110px_170px_130px_170px_minmax(20px,auto)] md:gap-x-4";
const HEADER_GRID_ANSWER_DOOR = "md:grid-cols-[36px_minmax(0,1fr)_140px_110px_170px_130px_170px_minmax(20px,auto)] md:gap-x-4";

function ListRow({
  avatar, name, guestLabel, sub, lines, ticket, paid, paidTitle, status, door, actions, trailing, onOpen, divided, answer, expanded,
}: {
  avatar: React.ReactNode;
  name: string;
  /** "Guest", shown as muted " · Guest" after the name (not a pill). */
  guestLabel?: string;
  /** Desktop second line, joined with " · ". */
  sub?: string[];
  /** Extra lines under the name on every viewport (a refund's reason). */
  lines?: React.ReactNode;
  ticket?: React.ReactNode;
  paid?: React.ReactNode;
  paidTitle?: string;
  status: React.ReactNode;
  /**
   * The Check-in cell (T-516). undefined = no Check-in column. On a phone it
   * takes Status's place (the day is about who is in); on a desktop it is its
   * own column after Status.
   */
  door?: React.ReactNode;
  actions?: React.ReactNode;
  /** Replaces the chevron (an invitation's Resend). */
  trailing?: React.ReactNode;
  /** The whole row opens the attendee drawer. */
  onOpen?: () => void;
  divided?: boolean;
  /** The answer being filtered on. undefined = no answer column; "" = they gave none. */
  answer?: string;
  /** A row that opens rows under it (a buyer's tickets): whether they show. */
  expanded?: boolean;
}) {
  const clickable = !!onOpen;
  const withAnswer = answer !== undefined;
  const withDoor = door !== undefined;
  const grid = withDoor ? (withAnswer ? ROW_GRID_ANSWER_DOOR : ROW_GRID_DOOR) : (withAnswer ? ROW_GRID_ANSWER : ROW_GRID);
  // Where the last cell (chevron or trailing) sits on a desktop.
  const lastArea = withDoor
    ? (withAnswer ? "md:[grid-area:1/8/2/9]" : "md:[grid-area:1/7/2/8]")
    : (withAnswer ? "md:[grid-area:1/7/2/8]" : "md:[grid-area:1/6/2/7]");
  return (
    <div
      role={clickable ? "button" : undefined}
      tabIndex={clickable ? 0 : undefined}
      aria-expanded={expanded}
      onClick={onOpen}
      onKeyDown={clickable ? (e) => {
        // Only the row's own key presses: Enter on its Refund button must not
        // also open the drawer.
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen!(); }
      } : undefined}
      className={`group ${grid} min-h-[60px] items-center px-4 py-2.5 outline-none transition-colors md:px-5 md:py-3 ${clickable ? `cursor-pointer ${ROW_HOVER}` : ""}`}
      style={divided ? { borderTop: `1px solid ${HAIRLINE_SOFT}` } : undefined}
    >
      <div className="self-center [grid-area:1/1/3/2] md:[grid-area:1/1/2/2]">{avatar}</div>

      <div className="min-w-0 [grid-area:1/2/2/4] md:[grid-area:1/2/2/3]">
        <p className="truncate text-[14px] font-semibold" style={{ color: TEXT }}>
          {name}
          {guestLabel && <span className="font-medium" style={{ color: tone(52) }}>{" · "}{guestLabel}</span>}
        </p>
        {sub && sub.length > 0 && (
          <p className="hidden truncate text-[12.5px] md:block" style={{ color: tone(58) }}>{sub.join(" · ")}</p>
        )}
        {lines}
        {/* Phone: the answer as a line under the name. The desktop column
            below carries it for screen readers, so this copy is hidden from them. */}
        {withAnswer && answer && (
          <p className="mt-1 md:hidden" aria-hidden="true"><AnswerTag text={answer} /></p>
        )}
      </div>

      <div className="min-w-0 truncate text-[12.5px] [grid-area:2/2/3/3] md:[grid-area:1/3/2/4] md:text-[13.5px]" style={{ color: TEXT }}>
        {/* Muted on the phone's second line, plain in the desktop column. */}
        {ticket ? <span className="opacity-60 md:opacity-100">{ticket}</span> : null}
      </div>

      <div
        className="min-w-0 truncate text-[12.5px] [grid-area:2/3/3/4] md:[grid-area:1/4/2/5] md:text-[13.5px]"
        style={{ color: tone(60) }}
        title={paidTitle}
      >
        {ticket && paid ? <span aria-hidden="true" className="mx-1 md:hidden">·</span> : null}
        {paid}
      </div>

      {withAnswer && (
        <div className="hidden min-w-0 md:block md:[grid-area:1/5/2/6]" data-testid="answer-cell">
          <AnswerTag text={answer ?? ""} />
        </div>
      )}

      <div className={`self-center justify-self-end pl-3 [grid-area:1/4/3/5] md:justify-self-start md:pl-0 ${withDoor ? "hidden md:block" : ""} ${withAnswer ? "md:[grid-area:1/6/2/7]" : "md:[grid-area:1/5/2/6]"}`}>
        {status}
      </div>

      {withDoor && (
        <div className={`self-center justify-self-end pl-3 [grid-area:1/4/3/5] md:justify-self-start md:pl-0 ${withAnswer ? "md:[grid-area:1/7/2/8]" : "md:[grid-area:1/6/2/7]"}`} onClick={(e) => e.stopPropagation()}>
          {door}
        </div>
      )}

      {trailing ? (
        <div className={`self-center pl-1 [grid-area:1/5/3/6] md:pl-0 ${lastArea}`} onClick={(e) => e.stopPropagation()}>
          {trailing}
        </div>
      ) : clickable ? (
        <Chevron className={`hidden self-center md:block ${expanded ? "rotate-90" : ""} ${lastArea}`} />
      ) : null}

      {actions && (
        <div
          className={`mt-2 flex flex-wrap items-center gap-2 [grid-area:3/2/4/6] md:mt-1.5 ${withAnswer ? "md:[grid-area:2/4/3/7]" : "md:[grid-area:2/4/3/6]"}`}
          onClick={(e) => e.stopPropagation()}
        >
          {actions}
        </div>
      )}
    </div>
  );
}

/**
 * The phone's "More" button: Add people, Send a gift and Export live here
 * below `sm`, so the header keeps one row (Invite, Check in, More). It opens a
 * bottom sheet, like the Filter sheet beside it. Hidden from `sm` up, where
 * those actions are pills of their own.
 */
function MoreMenu({ label, buttonLabel, items }: {
  label: string;
  buttonLabel: string;
  items: Array<{ key: string; label: string; icon?: React.ReactNode; onSelect: () => void; disabled?: boolean }>;
}) {
  const [open, setOpen] = useState(false);

  // Hidden from `sm` up, so where it shows it is always docked.
  const sheet = useSheet({ open, onClose: () => setOpen(false), docked: "always" });

  return (
    <div className="relative min-w-0 sm:hidden">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        data-variant="outline"
        className="inline-flex h-11 w-full min-w-0 items-center justify-center gap-2 border px-3 text-[13.5px] font-medium cursor-pointer"
        style={{ background: PAGE_BG, color: TEXT, borderColor: tone(14), borderRadius: PILL_RADIUS }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
        <span className="truncate">{buttonLabel}</span>
      </button>
      {/* Mounted at the page root: the tab's fade-in wrapper keeps a `translate`, which would make this
          `fixed` layer cover only the tab's box and sit under the app's bottom bar. */}
      {sheet.mounted && portalTo(
        <>
          <div data-window-dim="" ref={sheet.scrimRef} className="fixed inset-0 z-[90] bg-black/35" onClick={sheet.dismiss} aria-hidden="true" />
          <div
            data-window=""
            ref={sheet.panelRef}
            role="menu"
            aria-label={label}
            className="fixed inset-x-0 bottom-0 z-[91] rounded-t-[22px] px-4 pb-[max(20px,env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_30px_rgba(10,10,10,.12)]"
            style={{ background: PAGE_BG }}
          >
            <span aria-hidden="true" className="mx-auto mb-3 block h-[5px] w-10 rounded-full" style={{ background: tone(18) }} />
            <p className="px-1 pb-1 text-[17px] font-semibold" style={{ color: TEXT }}>{buttonLabel}</p>
            {items.map((it, i) => (
              <button
                key={it.key}
                type="button"
                role="menuitem"
                disabled={it.disabled}
                onClick={() => { setOpen(false); it.onSelect(); }}
                className="flex min-h-[56px] w-full items-center gap-3.5 px-1 text-left text-[16px] cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                style={{ color: TEXT, borderTop: i > 0 ? `1px solid ${HAIRLINE_SOFT}` : undefined }}
              >
                {it.icon && <span className="flex w-5 shrink-0 justify-center" style={{ color: tone(70) }}>{it.icon}</span>}
                {it.label}
              </button>
            ))}
          </div>
        </>,
      )}
    </div>
  );
}

/**
 * Placeholder shown while the wave-2 fetches (/invitations, /pending-
 * attendees, /sales) are in flight. Mirrors the resolved layout: the header
 * with its buttons, the segmented control, and four rows in the list card.
 * Structure only, so it swaps for the real thing without a re-layout.
 */
function AttendeesSectionSkeleton() {
  const tx = useEventT("eventsUi.manageUi.attendeesSection");
  const block = { background: "rgba(128,128,128,0.1)" };
  return (
    <div aria-busy="true" aria-label={tx("loadingAria")}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2">
          <div className="h-5 w-36 rounded animate-pulse" style={block} />
          <div className="h-3 w-56 rounded animate-pulse" style={block} />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-11 w-24 rounded-full animate-pulse" style={block} />
          <div className="h-11 w-20 rounded-full animate-pulse" style={block} />
        </div>
      </div>
      <div className="mb-3 h-11 w-64 rounded-full animate-pulse" style={block} />
      <ManageCard>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 px-5 py-3" style={i > 0 ? { borderTop: `1px solid ${HAIRLINE_SOFT}` } : undefined}>
            <div className="w-9 h-9 rounded-full animate-pulse" style={block} />
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="h-3.5 w-40 rounded animate-pulse" style={block} />
              <div className="h-2.5 w-24 rounded animate-pulse" style={block} />
            </div>
            <div className="h-3 w-20 rounded animate-pulse" style={block} />
          </div>
        ))}
      </ManageCard>
    </div>
  );
}

import { useState, useEffect, useRef } from "react";
import { useScrollLock } from "@cobuntu/management-ui-shared";
import { getEventManagementConfig, getEventManageClient } from "../config";
import { getEventT } from "../create-wizard/i18n";
import { portalTo } from "../ui/portal-to";
import { hasStarted } from "../shared/eventDay";

/**
 * Where the API lives, asked of the HOST at call time.
 *
 * This was `process.env.NEXT_PUBLIC_API_URL`, read once at module scope and so
 * baked into whatever bundle imported it. That is not a detail: the two hosts
 * authenticate in genuinely different ways, and the base is half of the pair.
 *
 *   - Admin sends an absolute `api.cobuntu.com` URL and carries a real
 *     `Authorization: Bearer`, read from a token JavaScript can see.
 *   - The community app sends a RELATIVE url, because its session cookie is
 *     httpOnly and host-scoped: the browser attaches it to a same-origin
 *     request, and the app's own handler forwards it as a Bearer server-side.
 *     Its `authHeaders()` therefore returns `{}` — correctly, there is nothing
 *     for it to read.
 *
 * Baking the base pinned the ADMIN's half of that pair into both, so on the
 * community app every call here went cross-origin to `api.cobuntu.com`, where
 * the cookie cannot follow and no Bearer was ever added. The result was a
 * guaranteed 401 "Unauthorized: No token provided" on the event manage surface
 * — the image save, the invite modal, add-attendees, hosts, price editing —
 * across three client communities for a month, reported only when a host tried
 * to change an event photo and saw the toast.
 *
 * `apiBaseUrl` is already in the config both hosts pass, alongside the
 * `authHeaders` this file reads from the same place. Read them from the same
 * place and the pair can no longer be split.
 *
 * A function, not a const: the config is assigned when the provider renders, so
 * anything captured at import time is captured too early.
 */
export function apiBase(): string {
  return getEventManagementConfig().apiBaseUrl;
}

export function authHeaders(): Record<string, string> {
  return getEventManagementConfig().authHeaders();
}

export function jsonHeaders(): Record<string, string> {
  return { "Content-Type": "application/json", ...authHeaders() };
}

export async function updateEvent(communityTag: string, eventId: string, body: Record<string, unknown>) {
  const res = await getEventManageClient().fetch("event.update", { communityTag, eventId }, {
    method: "PUT",
    headers: jsonHeaders(),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || getEventT("eventsUi.manageUi.config")("failedToUpdate"));
  }
  return res.json();
}

/**
 * The locale the manage pages write dates and times in.
 *
 * These used to be hard-wired to "en-US", so a Portuguese host read "Friday,
 * December 11, 12:30 PM" on an otherwise Portuguese page (Impact Hub Porto,
 * Nov 2026). The host app's messages carry the locale under
 * `eventsUi.manageUi.dateLocale.locale` ("pt-BR", "pt-PT", ...), the same key
 * the attendee pages already read. English keeps "en-US", so English output is
 * unchanged. Anything that is not a locale Intl knows falls back to "en-US".
 */
export function eventDateLocale(): string {
  const value = getEventT("eventsUi.manageUi.dateLocale")("locale");
  try {
    if (value && Intl.DateTimeFormat.supportedLocalesOf([value]).length > 0) return value;
  } catch { /* not a locale tag */ }
  return "en-US";
}

/** `timeZone`: read the day there instead of on the host's clock (dayZone, for an event with no hour). */
export function formatEventDate(dateStr: string | null, timeZone?: string) {
  if (!dateStr) return "";
  return new Date(dateStr).toLocaleDateString(eventDateLocale(), { weekday: "long", day: "numeric", month: "long", timeZone });
}

/**
 * A day with its year, in the host's language: "12 Nov 2026", "12 nov 2026".
 * The same day-month-year look as a product's buyer rows. Built from parts
 * because pt-PT's own short form is all digits ("12/11/2026"). A locale whose
 * short month is itself a number (Japanese "11月") keeps its native form.
 * Empty for a missing or unreadable date.
 */
export function formatShortDate(dateStr: string | null | undefined) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "";
  const locale = eventDateLocale();
  const month = new Intl.DateTimeFormat(locale, { month: "short" }).format(d).replace(/\.$/, "");
  if (/\d/.test(month)) {
    return d.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
  }
  const day = new Intl.DateTimeFormat(locale, { day: "numeric" }).format(d);
  const year = new Intl.DateTimeFormat(locale, { year: "numeric" }).format(d);
  return `${day} ${month} ${year}`;
}

/** The locale's own clock: "12:30 PM" in English, "12:30" in Portuguese. */
export function formatEventTime(dateStr: string | null) {
  if (!dateStr) return "";
  return new Date(dateStr).toLocaleTimeString(eventDateLocale(), { hour: "numeric", minute: "2-digit" });
}

export function getTimezoneAbbr(tz: string) {
  try {
    const parts = new Intl.DateTimeFormat("en", { timeZone: tz, timeZoneName: "short" }).formatToParts(new Date());
    return parts.find(p => p.type === "timeZoneName")?.value || "";
  } catch { return ""; }
}

/**
 * The event's listing row in THIS community (the manage page's `communityTag`).
 *
 * A Premium member's event can be carried by several communities (Premium
 * multi-community), so `communities[0]` is just whichever row came first: on
 * community B's manage page it could report A's status, and the page would call
 * the event live in B while B had it paused. Matched on the row's
 * `community.communityTag`; when no tag is given or no row matches (an older
 * payload, a page outside any carrier), the first row, as before.
 */
export function storefrontListing(event: any, communityTag?: string): any {
  const rows: any[] = event?.communities ?? [];
  const tag = communityTag?.toLowerCase();
  const here = tag
    ? rows.find((r) => (r?.community?.communityTag ?? r?.community?.tagLower)?.toLowerCase() === tag)
    : undefined;
  // Never fall back to another community's name-only row (fair trade, T-506):
  // it says nothing about this listing.
  return here ?? rows.find((r) => !r?.otherCommunity) ?? rows[0];
}

/**
 * People holding a place on the event: a PENDING or APPROVED attendance, the
 * server's own count (countPlacesHeld). A live event nobody holds a place on
 * can still be re-dated and deleted (Dec 2026); one somebody signed up for is
 * frozen. Without the attendee list it falls back to the count of every row,
 * so the page stays as strict as before rather than offering what the server
 * would refuse.
 */
export function placesHeld(event: any): number {
  if (Array.isArray(event?.attendees)) {
    return event.attendees.filter((a: any) => a?.status === "PENDING" || a?.status === "APPROVED").length;
  }
  return event?._count?.attendees || 0;
}

export function getEventStatus(event: any, communityTag?: string) {
  const now = new Date();
  const startDate = event?.startDate ? new Date(event.startDate) : null;
  const endDate = event?.endDate ? new Date(event.endDate) : null;
  const isPast = endDate ? endDate < now : false;
  const isPublishedInAnyListing = (event?.communities || []).some((c: any) => c.status === "ACTIVE" && !c.isHidden);
  const isLive = isPublishedInAnyListing && startDate && endDate ? hasStarted(event, now) && endDate >= now : false;
  const isPaid = event?.price > 0;
  // 2026-06-18: fixed the headline count to count only currently-
  // attending people (APPROVED). The BE host-view _count.attendees
  // includes ALL statuses (APPROVED + PENDING + CANCELLED + REJECTED)
  // because the host view doesn't auto-filter for back-compat. The
  // headline "21 attendees" surfaced 12 APPROVED + 9 CANCELLED on PBN
  // W35 and read as wrong — cancelled buyers aren't attending. PENDING
  // is excluded too: not yet confirmed. The Attendees tab still shows
  // all buckets in its sub-tabs (Pending / Approved / Cancelled).
  const attendeeCount = Array.isArray(event?.attendees)
    ? event.attendees.filter((a: any) => a?.status === "APPROVED").length
    : event?._count?.attendees || 0;
  const isPublished = (() => {
    const listing = storefrontListing(event, communityTag);
    return !!(listing && !listing.isHidden && listing.status === "ACTIVE");
  })();

  const missingRequirements: string[] = [];
  if (!event?.name?.trim()) missingRequirements.push("add a title");
  /*
   * DATES AND A LOCATION ARE NOT REQUIRED TO PUBLISH.
   *
   * This list mirrors the server's publish gate so the CTA can be gated
   * upfront rather than letting a host press Publish and collect a 400. The
   * server stopped requiring a start date, an end date, a future start and a
   * location on 2026-10-23, so these go with it -- a mirror that is stricter
   * than what it mirrors is just a bug with a confident error message.
   *
   * "Venue to be announced" is a real listing: tickets often go on sale before
   * the venue is confirmed, and sometimes before the date is fixed.
   *
   * Start-before-end is NOT checked here. It belongs to saving a date, and the
   * server enforces it there (updateSingleEvent), so a host hears about it
   * while editing the field rather than later at a step that has nothing to do
   * with it.
   */
  if (startDate && endDate && endDate <= startDate) {
    // Kept only as the same backstop the server keeps: it cannot fire when a
    // date is missing, so it re-imposes nothing, and a window that ends before
    // it starts should not reach the Publish button looking ready.
    missingRequirements.push("fix the end date, which is before the start");
  }

  // 2026-06-15 (feat/publish-tier-requirement): an event with tiers
  // cannot be published if none of them have publishedAt set. The BE
  // EventListingService.updateEventListingVisibility (line ~718)
  // already rejects this with a ValidationError, but pre-fix the
  // admin UI showed "Ready to publish" anyway — buyers saw the
  // listing as published while the BE refused to surface the tier
  // prices. Mirror the BE check here so the UI gates the Publish
  // CTA upfront. RSVP-only events (no tiers at all) are not
  // affected — they're free + always publishable.
  //
  // Dated events only (T-320): the server exempts a "Date to be announced"
  // event from the tier requirement, because it sells nothing until dated.
  const tiers: any[] = Array.isArray(event?.tiers) ? event.tiers : [];
  const activeTiers = tiers.filter((t: any) => !t.archivedAt);
  if (startDate && activeTiers.length > 0 && !activeTiers.some((t: any) => t.publishedAt)) {
    missingRequirements.push("publish at least one ticket tier");
  }

  return { startDate, endDate, isPast, isLive, isPaid, attendeeCount, isPublished, missingRequirements };
}

/*
 * The missingRequirements entries above are IDENTIFIERS as well as English:
 * EventCard maps them to the edit modal that fixes each, and tests pin them.
 * So they stay English in the data, and this turns one into the host's
 * language at the moment it is displayed. Unknown entries pass through.
 */
const REQUIREMENT_KEYS: Record<string, string> = {
  "add a title": "addTitle",
  "fix the end date, which is before the start": "fixEndDate",
  "publish at least one ticket tier": "publishTier",
  "set a valid start date": "setStartDate",
  "set a valid end date": "setEndDate",
  "add a location": "addLocation",
};

export function missingRequirementLabel(req: string): string {
  const key = REQUIREMENT_KEYS[req];
  if (!key) return req;
  const t = getEventT("eventsUi.manageUi.publishRequirements");
  switch (key) {
    case "addTitle": return t("addTitle");
    case "fixEndDate": return t("fixEndDate");
    case "publishTier": return t("publishTier");
    case "setStartDate": return t("setStartDate");
    case "setEndDate": return t("setEndDate");
    default: return t("addLocation");
  }
}

export const CURRENCIES = [
  { code: "EUR", name: "Euro", symbol: "€" },
  { code: "USD", name: "US Dollar", symbol: "$" },
  { code: "GBP", name: "British Pound", symbol: "£" },
  { code: "BRL", name: "Brazilian Real", symbol: "R$" },
  { code: "CHF", name: "Swiss Franc", symbol: "CHF" },
  { code: "CAD", name: "Canadian Dollar", symbol: "$" },
  { code: "AUD", name: "Australian Dollar", symbol: "$" },
];

// Reusable modal wrapper, portaled out of overflow containers (see ui/portal-to).
/*
 * The backdrop closes the modal only for a click that STARTED on the backdrop.
 *
 * A browser fires `click` on the nearest common ancestor of the mousedown and
 * mouseup targets. Press inside the modal and release outside it -- selecting
 * the text of a question label and overshooting, or the modal shrinking under
 * the cursor as a sub-step swaps -- and that ancestor is the backdrop, so the
 * old `onClick={onClose}` fired and threw away whatever was being typed. A
 * host lost every question she wrote this way (Impact Hub Porto, 2026-11-06):
 * the form builder saves a question only when it is confirmed, so the modal
 * vanishing mid-edit left only the two default fields on the server.
 */
/*
 * A modal taller than the screen scrolls the BACKDROP. The page behind is
 * locked (useScrollLock), so without this whatever falls off the screen cannot
 * be reached at all: on a phone the "Tell your attendees?" step hid both of its
 * save buttons and the host's change was never saved. The backdrop scrolls
 * rather than the panel so the date, time and timezone popovers that open past
 * the panel's edge are not clipped. `m-auto` centres a short panel and, unlike
 * `items-center`, leaves the top of a tall one reachable.
 */
export function ModalShell({ children, onClose, width = "w-[420px]" }: { children: React.ReactNode; onClose: () => void; width?: string }) {
  const downOnBackdrop = useRef(false);
  // T-450: the page behind does not scroll while this is open (iOS included).
  useScrollLock(true);
  return portalTo(
    <div data-window-dim=""
      data-testid="modal-backdrop"
      className="fixed inset-0 bg-black/40 flex overflow-y-auto overscroll-contain p-4 z-[120]"
      onMouseDown={(e) => { downOnBackdrop.current = e.target === e.currentTarget; }}
      onClick={(e) => {
        const startedHere = downOnBackdrop.current;
        downOnBackdrop.current = false;
        if (startedHere && e.target === e.currentTarget) onClose();
      }}
    >
      <div data-window="" className={`m-auto bg-white rounded-xl shadow-xl ${width} p-6 text-zinc-900`} onClick={e => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

// Pencil icon for hover states
export function PencilIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-zinc-500"><path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
  );
}

// ─── Stripe status hook ──────────────────────────

const stripeCache = new Map<string, { connected: boolean; chargesEnabled: boolean }>();

export function useStripeStatus(communityTag: string) {
  const [status, setStatus] = useState<{ connected: boolean; chargesEnabled: boolean; loading: boolean }>({
    connected: false, chargesEnabled: false, loading: true,
  });

  useEffect(() => {
    if (!communityTag) { setStatus({ connected: false, chargesEnabled: false, loading: false }); return; }
    const cached = stripeCache.get(communityTag);
    if (cached) { setStatus({ ...cached, loading: false }); return; }

    (async () => {
      try {
        // /stripe/connected (NOT /stripe/status) — gated on ACCESS_ADMIN_APP
        // so non-financial admins can read the boolean to gate paid-tier
        // edit flows. Hook is consumed by EditEventDrawer + PriceEditModal.
        // A partner site answers through its config (stripeStatus); the
        // community route is Cobuntu's own.
        const given = getEventManagementConfig().stripeStatus;
        if (given) {
          const data = await given(communityTag);
          const result = { connected: !!data?.connected, chargesEnabled: !!data?.chargesEnabled };
          stripeCache.set(communityTag, result);
          setStatus({ ...result, loading: false });
          return;
        }
        const res = await getEventManageClient().fetch("community.stripeConnected", { communityTag });
        if (res.ok) {
          const data = await res.json();
          const result = { connected: !!data.connected, chargesEnabled: !!data.chargesEnabled };
          stripeCache.set(communityTag, result);
          setStatus({ ...result, loading: false });
        } else {
          setStatus({ connected: false, chargesEnabled: false, loading: false });
        }
      } catch {
        setStatus({ connected: false, chargesEnabled: false, loading: false });
      }
    })();
  }, [communityTag]);

  return status;
}

// ─── Stripe warning component ────────────────────

export function StripeRequiredWarning({ communityTag, onClose }: { communityTag: string; onClose: () => void }) {
  // T-450: the page behind does not scroll while this is open (iOS included).
  useScrollLock(true);
  return portalTo(
    <div data-window-dim="" className="fixed inset-0 bg-black/40 flex items-center justify-center z-[120] text-zinc-900" onClick={onClose}>
      <div data-window="" className="bg-white rounded-xl shadow-xl w-[calc(100vw-2rem)] md:w-[420px] p-6" onClick={e => e.stopPropagation()}>
        <div className="w-12 h-12 rounded-xl bg-zinc-100 flex items-center justify-center mb-4">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-zinc-500"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>
        </div>
        <h3 className="text-[15px] font-semibold text-zinc-900 mb-2">Connect Stripe</h3>
        <p className="text-[13px] text-zinc-500 mb-1">
          This community doesn&apos;t have a payment account configured yet.
        </p>
        <p className="text-[13px] text-zinc-500 mb-5">
          We use Stripe to process payments. Connect or set up a Stripe account to start accepting payments. It usually takes less than 5 minutes.
        </p>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-[13px] text-zinc-500 rounded-lg hover:bg-zinc-100 cursor-pointer">Cancel</button>
          <a href={`/${communityTag}/connect-stripe`} className="px-4 py-2 text-[13px] font-medium bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 no-underline cursor-pointer">
            Connect Stripe
          </a>
        </div>
      </div>
    </div>
  );
}

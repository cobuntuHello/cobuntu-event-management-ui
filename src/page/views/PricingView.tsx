"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { BadgePercent, Banknote, CalendarClock, ChevronDown, ChevronRight, ClipboardList, Heart, Lock, Plus, Tag, Ticket, Users } from "lucide-react";
import { type SignupForm } from "../../components/PriceEditModal/helpers";
import { DiscountCodesSection, PricingSectionHeading } from "@cobuntu/management-ui-shared";
import { PriceEditModal } from "../../components/PriceEditModal";
import { EventCapacitySection } from "../../components/PriceEditModal/EventCapacitySection";
import { ModalShell } from "../../ui/modal-shell";
import { ModalHeading, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../../ui/modal-heading";
import {
  getSymbol,
  toDisplay,
  loadDonationFromEvent,
  buildDonationBody,
  describeSaveError,
} from "../../components/PriceEditModal/helpers";
import { DonationsSection } from "../../components/PriceEditModal/DonationsSection";
import { EventCurrencyWindow, currencyDisplayName } from "../../components/EventCurrencyWindow";
import { ItemCurrencyContext } from "../../components/PriceEditModal/itemCurrency";
import type { DonationDraft } from "../../components/PriceEditModal/types";
import { useEventManagementConfig, useJsonHeaders, useEventManageClient } from "../../config";
import { useCan, useEndedOnly } from "../../lib/manageAccess";
import { SignupOpensWindow } from "../../signup/SignupOpensWindow";
import { PriceWindow } from "../../signup/PriceWindow";
import { UndatedSalesNote } from "../../signup/UndatedSalesNote";
import { SignupApiError, signupApi, type EventSignup, type SignupDraft } from "../../signup/api";
import { formatOpensAt } from "../../signup/format";
import { useEventT } from "../../create-wizard/i18n";
import { tierPrice, tierHasForm } from "../tierFacts";
import { ItemMemberPricesModal } from "../../components/ItemMemberPricesModal";
import {
  flatOffFreeWarning, flatOffOverPriceError, hasPaidTicket, itemMemberPricingSummary, loadItemMemberPricing, saveItemMemberPricing,
  tierMemberPricingSource, ITEM_MEMBER_PRICES_NS, type ItemMemberPrice,
} from "../../components/itemMemberPricing";
import type { CommunitySegment } from "../../components/PriceEditModal/member-pricing";

/**
 * PRICING TAB — the tier list, as the create wizard shows it.
 *
 * Why this view exists at all
 * ───────────────────────────
 * Tiers were reachable from Details through one small "price" control on the
 * event card, which opened PriceEditModal on its Level 1 list: a column of
 * compact rows. Meanwhile the create wizard had already moved to a much more
 * legible pattern — a full-width card per tier showing name, price and a fact
 * strip, with the whole card as the tap target into that tier's editor.
 *
 * So the same host met two different models for the same object depending on
 * whether the event existed yet, and the worse one was the one they returned
 * to for the rest of the event's life.
 *
 * This view is the wizard's pattern, on the manage page. Deliberately NOT a
 * near-copy: the card markup, the fact strip, the drill-in chevron and the
 * dashed "Add ticket type" affordance are the same structure and type scale as
 * EventForm's tier list, so moving between create and manage is not a context
 * switch.
 *
 * What is different, and has to be
 * ────────────────────────────────
 * The wizard runs PriceEditModal in `draftMode`: no fetches, no writes, and the
 * parent owns the drafts until the create payload posts. Here the event exists,
 * so the modal runs in its normal mode and each Save is a real write. That is
 * the whole reason this is not just "render the wizard component": the data
 * flow is inverted even though the pixels are not.
 *
 * `openTierLocalId` is what makes the card land on the tier's own editor
 * instead of the list. It already existed for the wizard, and saved tiers reuse
 * their backend id as `localId` (PriceEditModal:298), so passing `tier.id`
 * works unchanged outside draftMode.
 *
 * Facts come from `event.tiers`, which the manage page already has, rather than
 * from the per-tier form fetch the modal does on open. That keeps this view
 * free of its own loading state; the cost is that the form fact reports whether
 * a form is linked rather than how many questions it has, because the count is
 * not in this payload.
 *
 * Layout A (approved 10 Dec): the whole event first, then the tickets
 * ──────────────────────────────────────────────────────────────────
 * The wizards think in two levels: what applies to the WHOLE event (its
 * capacity, its sign-up form, its member prices, its donations) and the
 * tickets, each of which may override the capacity and the form. The tab now
 * reads the same way: a row of tiles "For the whole event", each opening its
 * own window, then one card listing the tickets, one row each (price, places,
 * form, status), with an "own" tag wherever a ticket overrides the event.
 * Same settings as before, nothing added: the event capacity was already
 * editable, but only inside the editor's list, which this tab skips.
 *
 * Each icon keeps one colour for one meaning, shared with the Overview tab:
 * people green, the form blue, member prices violet, donations rose,
 * tickets amber. Colour sits only in the icon well.
 *
 * An event that has ended reads as a record: a note says why, nothing opens.
 * The server refuses ticket changes on an ended listed event too (EVENT_ENDED).
 */

export interface PricingViewProps {
  event: any;
  communityTag: string;
  eventId: string;
  /** Refetch the event after a write, so cards reflect what was saved. */
  onUpdate: () => void;
  showToast: (msg: string) => void;
  /**
   * True when this is the host's OWN event (no owning community) with an
   * open submission (pending, live or paused) in `communityTag`. The host
   * app knows the listing status; the event payload here does not carry it.
   * Turns on the seller's member pricing (memberPricingScope "seller").
   * See docs/features/user-owned-member-pricing.md in the backend repo.
   */
  sellerMemberPricing?: boolean;
}

/** One colour per meaning, the same as on the Overview tab. */
export const PRICING_HUES = {
  people: "#16a34a",
  signup: "#0891b2",
  form: "#2563eb",
  memberPrices: "#7c3aed",
  donations: "#e11d48",
  ticket: "#d97706",
} as const;

/** The coloured icon well: a light tint of the hue behind the icon in that hue. */
function Well({ hue, size = 44, children }: { hue: string; size?: number; children: ReactNode }) {
  return (
    <span
      aria-hidden
      data-emui="icon-well"
      className="flex shrink-0 items-center justify-center [&>svg]:h-5 [&>svg]:w-5"
      style={{ width: size, height: size, borderRadius: size >= 44 ? 12 : 11, background: `color-mix(in srgb, ${hue} 11%, transparent)`, color: hue }}
    >
      {children}
    </span>
  );
}

const CARD = "rounded-[14px] bg-white border border-black/[.08]";

/*
 * LOCKED LOOK. A setting nobody here can change (an event that has ended, or a
 * community that only carries someone else's event) must not look like one
 * that opens: the card goes clear with a lighter edge and its contents fade
 * to grey, colour included. Inline styles, because the host app's card
 * backgrounds can outrank a utility class.
 */
const LOCKED_CARD: CSSProperties = { background: "transparent", borderColor: "color-mix(in srgb,var(--mg-ink,#151515) 6%,transparent)" };
const LOCKED_BODY: CSSProperties = { opacity: 0.55, filter: "grayscale(1)" };

/*
 * The host app sets every h2 in its heading font (a display face on some
 * communities, all capitals on FSC's). Section headings on this tab are body
 * text, as everywhere else on the manage page.
 */
const PRICING_CSS = ".emui-pricing h2{font-family:var(--body-font),ui-sans-serif,system-ui,sans-serif;text-transform:none;letter-spacing:normal}"
  /*
   * Phones: the "For the whole event" settings are ONE grouped list, a row each,
   * name on the left and value on the right (like a phone's Settings), instead
   * of four tall cards. The explaining line waits in the editor each row opens.
   * !important: the host app's managed-surface style gives every button and
   * card a border, radius and shadow, which would turn each row back into a card.
   */
  + "@media (max-width:639px){"
  + ".emui-pr-tiles{gap:0!important;border-radius:14px;background:var(--mg-paper,#fff);border:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent);overflow:hidden}"
  + ".emui-pr-tiles>.emui-pr-tile{border:0!important;border-radius:0!important;box-shadow:none!important;background:transparent!important;min-height:56px!important;padding:12px 14px!important;gap:12px!important}"
  + ".emui-pr-tiles>.emui-pr-tile+.emui-pr-tile{border-top:1px solid color-mix(in srgb,var(--mg-ink,#151515) 7%,transparent)!important}"
  + ".emui-pr-tile [data-emui=icon-well]{width:32px!important;height:32px!important;border-radius:9px!important}"
  + ".emui-pr-tile [data-emui=icon-well]>svg{width:17px!important;height:17px!important}"
  + ".emui-pr-txt{display:flex!important;align-items:center;justify-content:space-between;gap:12px}"
  + ".emui-pr-lbl{font-size:15px!important;color:var(--mg-ink,#27272a)!important;white-space:nowrap}"
  + ".emui-pr-val{margin-top:0!important;font-size:14.5px!important;font-weight:500!important;color:#71717a!important;text-align:right;min-width:0}"
  + ".emui-pr-sub{display:none!important}"
  + "}";

/**
 * A "For the whole event" tile: what applies to every ticket. Always shown,
 * even when unset, so a host finds the setting behind it. A button when it
 * opens something; a plain box when the page is read-only.
 */
function Tile({ hue, icon, label, value, sub, onOpen, disabled, testId }: {
  hue: string; icon: ReactNode; label: string; value: string; sub: string;
  onOpen?: () => void; disabled?: boolean; testId: string;
}) {
  const inner = (
    <>
      <Well hue={hue}>{icon}</Well>
      <span className="emui-pr-txt min-w-0 flex-1">
        <span className="emui-pr-lbl block text-[13px] text-zinc-500">{label}</span>
        <span className="emui-pr-val mt-0.5 block text-[16px] font-semibold text-zinc-900 truncate">{value}</span>
        <span className="emui-pr-sub mt-0.5 block text-[12.5px] text-zinc-400 truncate">{sub}</span>
      </span>
      {onOpen && !disabled && <ChevronRight className="h-[18px] w-[18px] shrink-0 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400" />}
    </>
  );
  const cls = `emui-pr-tile ${CARD} group flex w-full min-h-[88px] items-center gap-3.5 px-5 py-4 text-left`;
  if (!onOpen) {
    return (
      <div className={cls} style={LOCKED_CARD} data-testid={testId} data-locked="true" data-emui="card">
        <span className="flex min-w-0 flex-1 items-center gap-3.5" style={LOCKED_BODY}>{inner}</span>
      </div>
    );
  }
  return (
    <button type="button" onClick={onOpen} disabled={disabled} data-testid={testId} data-emui="card"
      className={`${cls} enabled:cursor-pointer enabled:hover:border-black/[.2] transition-colors duration-150 disabled:opacity-60`}>
      {inner}
    </button>
  );
}

/** The "own" tag: this ticket overrides what the whole event sets. */
function Own({ label }: { label: string }) {
  return <span className="ml-1.5 rounded-md bg-black/[.05] px-1.5 py-0.5 text-[11.5px] font-medium text-zinc-600 align-[1px]">{label}</span>;
}

/** One column on a ticket row: a small label over its value. */
function Col({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="min-w-0 sm:w-[132px] sm:shrink-0">
      <span className="block text-[12px] text-zinc-400">{label}</span>
      <span className="mt-0.5 block text-[14px] text-zinc-800 tabular-nums whitespace-nowrap">{children}</span>
    </span>
  );
}

/** Published or draft: a dot and a word, never a pill. */
function StatusDot({ published, label, waiting }: { published: boolean; label: string; waiting?: boolean }) {
  // waiting: published, but the event's sign-up has not opened (tickets soon).
  return (
    <span className="inline-flex items-center gap-2 text-[14px] text-zinc-700 whitespace-nowrap">
      <span aria-hidden className="h-[7px] w-[7px] rounded-full" style={{ background: waiting ? "#a1a1aa" : published ? "#16a34a" : "#d97706" }} />
      {label}
    </span>
  );
}

/** The questions a form asks (separators are not questions). */
function questionCount(form: SignupForm | null | undefined): number {
  return (form?.fields ?? []).filter((f) => f && f.type !== "SEPARATOR").length;
}

/** The editor opened on the event's own sign-up form (T-421). */
const EVENT_FORM = "__event_form__";

export function PricingView({
  event,
  communityTag,
  eventId,
  onUpdate,
  showToast,
  sellerMemberPricing,
}: PricingViewProps) {
  const client = useEventManageClient();
  /** Which tier's editor is open: a tier id, "__new__", EVENT_FORM, or null. */
  const [editingTier, setEditingTier] = useState<string | null>(null);

  /*
   * READ-ONLY GATE.
   *
   * A community leader whose community merely CARRIES someone else's event is
   * not its host, and must not be able to reprice their tickets. The cards
   * stay visible -- what an event costs is not a secret from the leader
   * listing it -- but every opener is blocked and the Add affordance is gone,
   * rather than opening an editor whose Save would be refused at the API.
   */
  const canEdit = useCan("pricing");
  // Read-only ONLY because the event is over: the tab says so and still reads
  // what the event had (its capacity and form), for the record.
  const endedOnly = useEndedOnly();
  const canRead = canEdit || endedOnly;
  // `t` names a tier inside the list below, so the translator is `tx`.
  const tx = useEventT("eventsUi.manageUi.pricingView");
  const tc = useEventT("eventsUi.manageUi.overviewCommon");
  const tcapTitle = useEventT("eventsUi.manageUi.eventForm");
  const tcap = useEventT("eventsUi.manageUi.eventCapacitySection");
  const openTier = (key: string) => {
    if (!canEdit) return;
    setEditingTier(key);
  };

  /*
   * DONATIONS — the "whole listing" sidecar, as the wizard shows it.
   *
   * The wizard's pricing step is tiers AND donations: DonationsField sits
   * directly under the tier list. This tab was shipped with the tier half
   * only, which made it a near-copy rather than the same step.
   *
   * On the manage page the same editor already existed, but inside
   * PriceEditModal's Level 1 list -- the surface these cards deliberately
   * skip. So it was still reachable (Details -> the small price control) and
   * absent from the tab that is now the natural home for it.
   *
   * Independent of tiers, and saved independently: its own PUT /donations,
   * which is exactly what the modal does. `donationDirty` keeps an untouched
   * visit from issuing a pointless write -- and more importantly from sending
   * a cleared config for a host who only came to look.
   */
  const { apiBaseUrl } = useEventManagementConfig();
  const jsonHeaders = useJsonHeaders();
  const [donation, setDonation] = useState<DonationDraft>(() => loadDonationFromEvent(event));
  const [donationDirty, setDonationDirty] = useState(false);
  const [savingDonation, setSavingDonation] = useState(false);
  // Donations open in a window of their own from their tile; Cancel puts
  // back what the event has, so closing never leaves a half-edited draft.
  const [donationsOpen, setDonationsOpen] = useState(false);
  // Tickets soon: the "Sign-up opens" tile and its window (board TsManagePricing).
  const ts = useEventT("eventsUi.manageUi.signupOpens");
  const signup = (event as { signup?: EventSignup } | null | undefined)?.signup;
  const signupOn = !!signup && client.supports("signup.update");
  const [signupOpen, setSignupOpen] = useState(false);
  const [signupSaving, setSignupSaving] = useState(false);
  const [signupError, setSignupError] = useState<string | null>(null);
  // Price to be announced (board PtManagePricing): the Price tile and window.
  const tp = useEventT("eventsUi.manageUi.priceTba");
  const priceTba = signup?.priceTba === true;
  const [priceOpen, setPriceOpen] = useState(false);
  const savePrice = async (nextTba: boolean) => {
    if (!canEdit || signupSaving) return;
    if (nextTba === priceTba) { setPriceOpen(false); return; }
    setSignupSaving(true);
    setSignupError(null);
    try {
      // Only `priceTba`: when sign-up opens stays exactly as it is.
      await signupApi({ client, communityTag, eventId: event?.id ?? eventId }).update({ priceTba: nextTba });
      setPriceOpen(false);
      showToast(nextTba ? tp("hidden") : tp("announced"));
      onUpdate();
    } catch (e) {
      setSignupError(e instanceof Error && e.message ? e.message : tc("failedToUpdate"));
    } finally {
      setSignupSaving(false);
    }
  };
  const saveSignup = async (next: SignupDraft) => {
    if (!canEdit || signupSaving) return;
    setSignupSaving(true);
    setSignupError(null);
    try {
      // The event's ID, never `eventId`: the page is often opened by its slug.
      await signupApi({ client, communityTag, eventId: event?.id ?? eventId }).update(next);
      setSignupOpen(false);
      showToast(signup?.opensLater && !next.opensLater ? ts("opened") : ts("saved"));
      onUpdate();
    } catch (e) {
      // "Now" on a paid event with no date: the date comes first.
      setSignupError(e instanceof SignupApiError && e.code === "EVENT_NOT_SCHEDULED" ? ts("needsDate") : e instanceof Error && e.message ? e.message : tc("failedToUpdate"));
    } finally {
      setSignupSaving(false);
    }
  };
  const cancelDonations = () => {
    setDonation(loadDonationFromEvent(event));
    setDonationDirty(false);
    setDonationsOpen(false);
  };

  const updateDonation = (patch: Partial<DonationDraft>) => {
    if (!canEdit) return;
    setDonationDirty(true);
    setDonation((d) => ({ ...d, ...patch }));
  };

  const saveDonation = async () => {
    if (!canEdit || !donationDirty || savingDonation) return;
    setSavingDonation(true);
    try {
      const res = await client.fetch("event.setDonations", { communityTag, eventId },
        {
          method: "PUT",
          headers: jsonHeaders(),
          body: JSON.stringify(buildDonationBody(donation, tierPrice(tiers[0]).currency)),
        },
      );
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        // Same ownership test PricingView already uses for `showMemberPricing`.
        throw new Error(describeSaveError(e, tx("failedToSaveDonations"), !event?.communityId));
      }
      setDonationDirty(false);
      setDonationsOpen(false);
      showToast(tx("donationsUpdated"));
      onUpdate();
    } catch (e: any) {
      showToast(e?.message || tx("failedToSaveDonations"));
    } finally {
      setSavingDonation(false);
    }
  };

  const tiers: any[] = Array.isArray(event?.tiers) ? event.tiers : [];
  // The Price tile and window name the price people will see ("in place of
  // €8"): the cheapest fixed-price ticket. Whole amounts drop the cents.
  const cheapestPrice = (() => {
    let best: { minor: number; cur: string } | null = null;
    for (const t of tiers) {
      if (t?.priceMode === "pwyw") continue;
      const { minor, currency: cur } = tierPrice(t);
      if (minor > 0 && (!best || minor < best.minor)) best = { minor, cur };
    }
    if (!best) return null;
    const major = toDisplay(best.minor, best.cur);
    return `${getSymbol(best.cur)}${Number.isInteger(major) ? major : major.toFixed(2)}`;
  })();

  /*
   * The event's own sign-up form (T-421): what it asks and which tickets have
   * their own. Read again whenever the editor closes, since that is where it
   * changes. null = not offered (an older core, or a reader who is not a
   * host): the cards then say only whether a form is linked, as before.
   */
  const { authHeaders } = useEventManagementConfig();
  const [shared, setShared] = useState<{ formData: SignupForm | null; ownFormTierIds: string[] } | null>(null);
  useEffect(() => {
    if (!canRead || editingTier !== null || !eventId) return;
    let cancelled = false;
    client.fetch("event.sharedForm", { communityTag, eventId }, { headers: authHeaders() })
      .then(async (r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data || typeof data !== "object" || !("formData" in data)) return;
        setShared({ formData: data.formData ?? null, ownFormTierIds: Array.isArray(data.ownFormTierIds) ? data.ownFormTierIds : [] });
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canRead, editingTier, eventId, communityTag, apiBaseUrl]);

  /*
   * THE EVENT CAPACITY (T-422): the places all tickets share. Its own endpoint
   * and its own window, like donations. null = not offered (an older core, or
   * a reader who is not a host): the tile is then left out. Read again when
   * the ticket editor closes, since a ticket's sales change what is taken.
   */
  const [eventCap, setEventCap] = useState<{ eventCapacity: number | null; taken: number; ticketsTotal: number | null } | null>(null);
  const [capOpen, setCapOpen] = useState(false);
  const [capDraft, setCapDraft] = useState("");
  const [savingCap, setSavingCap] = useState(false);
  const [capVersion, setCapVersion] = useState(0);
  useEffect(() => {
    if (!canRead || editingTier !== null || !(event?.id ?? eventId)) return;
    let cancelled = false;
    client.fetch("event.capacity", { communityTag, eventId: event?.id ?? eventId }, { headers: authHeaders() })
      .then(async (r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d || typeof d !== "object" || !("eventCapacity" in d)) return;
        setEventCap({ eventCapacity: d.eventCapacity ?? null, taken: Number(d.taken ?? 0) || 0, ticketsTotal: d.ticketsTotal ?? null });
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canRead, editingTier, event?.id, eventId, communityTag, apiBaseUrl, capVersion]);

  const openCapacity = () => {
    if (!canEdit || !eventCap) return;
    setCapDraft(eventCap.eventCapacity == null ? "" : String(eventCap.eventCapacity));
    setCapOpen(true);
  };
  const saveCapacity = async () => {
    if (!canEdit || savingCap) return;
    const trimmed = capDraft.trim();
    const n = Number(trimmed);
    if (trimmed !== "" && (!Number.isInteger(n) || n < 1)) { showToast(tx("capacityInvalid")); return; }
    setSavingCap(true);
    try {
      const res = await client.fetch("event.setCapacity", { communityTag, eventId: event?.id ?? eventId }, {
        method: "PUT",
        headers: jsonHeaders(),
        body: JSON.stringify({ eventCapacity: trimmed === "" ? null : n }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(describeSaveError(e, tx("capacityFailed"), !event?.communityId));
      }
      setCapOpen(false);
      setCapVersion((v) => v + 1);
      showToast(tx("capacityUpdated"));
      onUpdate();
    } catch (e: any) {
      showToast(e?.message || tx("capacityFailed"));
    } finally {
      setSavingCap(false);
    }
  };

  /*
   * THE EVENT'S MEMBER PRICES (T-448): one set for the whole event that every
   * paid ticket on ITEM inherits. Same gate as the ticket editor's member
   * pricing (a community-owned event, or the host's own event submitted here).
   * Its own window and its own endpoint, like donations; read again whenever
   * the ticket editor closes, since a ticket's choice there changes the window.
   */
  const memberPricingOn = canEdit && (!!event?.communityId || !!sellerMemberPricing);
  const memberPricingScope = event?.communityId ? "community" : "seller";
  const tim = useEventT(ITEM_MEMBER_PRICES_NS);
  const itemEndpoint = {
    client,
    communityTag,
    // The event's ID, never `eventId`: the page is often opened by its slug.
    eventId: event?.id ?? eventId,
  };
  const [segments, setSegments] = useState<CommunitySegment[] | null>(null);
  const [itemPrices, setItemPrices] = useState<ItemMemberPrice[] | null>(null);
  const [itemPricesError, setItemPricesError] = useState<string | null>(null);
  const [itemPricesOpen, setItemPricesOpen] = useState(false);
  useEffect(() => {
    if (!memberPricingOn) return;
    let cancelled = false;
    client.fetch("memberPricing.segments", { communityTag, eventId: event?.id ?? eventId }, {
      headers: authHeaders(),
      query: memberPricingScope === "seller" ? undefined : { scope: "community" },
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => { if (!cancelled) setSegments(Array.isArray(d) ? d : []); })
      .catch(() => { if (!cancelled) setSegments([]); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberPricingOn, memberPricingScope, communityTag, apiBaseUrl]);
  useEffect(() => {
    if (!memberPricingOn || editingTier !== null) return;
    let cancelled = false;
    loadItemMemberPricing(itemEndpoint)
      .then((rows) => { if (!cancelled) { setItemPrices(rows); setItemPricesError(null); } })
      .catch((e: any) => { if (!cancelled) { setItemPrices([]); setItemPricesError(e?.message || tim("saveFailed")); } });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberPricingOn, editingTier, event?.id, communityTag, apiBaseUrl]);

  /*
   * ONE CURRENCY FOR THE EVENT (T-519). Set from the Tickets header, beside
   * "Add ticket type"; every ticket, the member prices and the donation prompt
   * move with it, in one request (PUT /events/:id/currency). Locked once a
   * ticket has sold: the server refuses then too (409 CURRENCY_LOCKED), which
   * also covers a sale the list does not count yet.
   */
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [savingCurrency, setSavingCurrency] = useState(false);
  // The manage read says `soldCount`; the /tiers read `salesCount`.
  const currencySold = tiers.some((t: any) => Number(t?.salesCount ?? t?.soldCount ?? 0) > 0);
  const saveCurrency = async (next: string) => {
    if (!canEdit || savingCurrency) return;
    if (next === tierPrice(tiers[0]).currency) { setCurrencyOpen(false); return; }
    setSavingCurrency(true);
    try {
      const res = await client.fetch("event.setCurrency", { communityTag, eventId: event?.id ?? eventId },
        { method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ currency: next }) },
      );
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(describeSaveError(e, tx("currencyFailed"), !event?.communityId));
      }
      setCurrencyOpen(false);
      showToast(tx("currencyUpdated"));
      onUpdate();
      // The member prices moved with it (re-encoded server-side): read them again.
      if (memberPricingOn) loadItemMemberPricing(itemEndpoint).then(setItemPrices).catch(() => undefined);
    } catch (e: any) {
      showToast(e?.message || tx("currencyFailed"));
    } finally {
      setSavingCurrency(false);
    }
  };

  const close = () => setEditingTier(null);
  const saved = () => {
    setEditingTier(null);
    onUpdate();
  };

  // Ticket facts the rows, the tiles and the member-prices window all read.
  const currency = tierPrice(tiers[0]).currency;
  const anyPaid = hasPaidTicket(tiers.map((t: any) => {
    const { minor, currency: c } = tierPrice(t);
    return { name: String(t?.name ?? "") || "-", price: minor > 0 ? String(toDisplay(minor, c)) : "0", currency: c, priceMode: t?.priceMode === "pwyw" ? "pwyw" as const : "fixed" as const };
  }));
  const capSet = eventCap?.eventCapacity != null;
  const ownFormIds = shared?.ownFormTierIds ?? [];
  const ownFormNames = tiers.filter((t: any) => ownFormIds.includes(t.id)).map((t: any) => String(t.name ?? "").trim()).filter(Boolean);

  // The tiles' words. Each one says what the WHOLE event has, and its second
  // line says who it covers.
  const capValue = !eventCap ? "" : capSet
    ? tx("placesCount", { count: eventCap.eventCapacity as number })
    : eventCap.ticketsTotal != null ? tx("placesCount", { count: eventCap.ticketsTotal }) : tx("unlimited");
  const capSub = !eventCap ? "" : capSet
    ? (eventCap.taken > 0 ? tx("capacityTaken", { count: eventCap.taken }) : tx("capacitySharedSub"))
    : eventCap.ticketsTotal != null ? tx("capacityTicketsSub") : tx("capacityNoneSub");
  const questions = questionCount(shared?.formData);
  const formSub = ownFormNames.length > 0
    ? tx("registrationFormOwn", { tickets: ownFormNames.join(", "), count: ownFormNames.length })
    : questions > 0 ? tx("formEveryTicket") : tx("formNothingAsked");
  const memberSummary = itemPrices && segments ? itemMemberPricingSummary(itemPrices, segments, currency, tim) : null;
  const donationWhen = !donation.enabled ? tx("donationsOff")
    : donation.moments && donation.moments.checkout && !donation.moments.afterEvent ? tx("donationsAtSignUp")
      : donation.moments && !donation.moments.checkout && donation.moments.afterEvent ? tx("donationsAfterEvent")
        : tx("donationsBoth");
  const sym = getSymbol(donation.currency || currency);
  const donationSub = !donation.enabled ? tx("donationsNotAsked")
    : donation.mode === "pwyw"
      ? (donation.minAmount ? tx("donationsFrom", { amount: `${sym}${donation.minAmount}` }) : tx("donationsAnyAmount"))
      : donation.amounts.filter((a) => a.trim() !== "").map((a) => `${sym}${a}`).join(", ");

  return (
    <div className="emui-pricing space-y-9">
      <style>{PRICING_CSS}</style>
      {endedOnly && (
        <div className="flex items-center gap-3 rounded-xl bg-black/[.04] px-[18px] py-3.5 text-[14px] text-zinc-700" data-testid="pricing-ended-note">
          <Lock className="h-[18px] w-[18px] shrink-0" aria-hidden />
          {tx("endedNote")}
        </div>
      )}

      {!endedOnly && event && (
        <UndatedSalesNote event={{ ...event, id: event.id ?? eventId }} communityTag={communityTag}
          takesDonations={loadDonationFromEvent(event).enabled} onUpdate={onUpdate} showToast={showToast} />
      )}

      {/* FOR THE WHOLE EVENT: what every ticket uses unless it has its own. */}
      <section>
        <p className="mb-3 text-[13px] font-semibold uppercase tracking-[.06em] text-zinc-400">{tx("wholeEvent")}</p>
        <div className="emui-pr-tiles grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {eventCap && (
            <Tile testId="pricing-tile-capacity" hue={PRICING_HUES.people} icon={<Users />} label={tx("capacity")}
              value={capValue} sub={capSub} onOpen={canEdit ? openCapacity : undefined} />
          )}
          {shared && (
            <Tile testId="event-form-row" hue={PRICING_HUES.form} icon={<ClipboardList />} label={tx("signUpForm")}
              value={tx("questionsCount", { count: questions })} sub={formSub}
              onOpen={canEdit ? () => openTier(EVENT_FORM) : undefined} />
          )}
          {memberPricingOn && segments !== null && segments.length > 0 && (
            <Tile testId="item-member-prices-row" hue={PRICING_HUES.memberPrices} icon={<BadgePercent />} label={tim("row")}
              value={!anyPaid || !memberSummary ? tx("memberPricesOff") : tx("memberPricesOn")}
              sub={!anyPaid ? tim("rowNeedsPaid") : itemPrices === null ? tim("rowLoading") : memberSummary ?? tx("memberPricesOffSub")}
              onOpen={() => setItemPricesOpen(true)} disabled={!anyPaid} />
          )}
          <Tile testId="pricing-tile-donations" hue={PRICING_HUES.donations} icon={<Heart />} label={tx("donations")}
            value={donationWhen} sub={donationSub} onOpen={canEdit ? () => setDonationsOpen(true) : undefined} />
          {signupOn && (
            <Tile testId="pricing-tile-price" hue={PRICING_HUES.signup} icon={<Tag />} label={tp("title")}
              value={priceTba ? tp("tileValueTba") : tp("tileValueShown")}
              sub={!priceTba ? tp("tileSubShown") : cheapestPrice ? tp("tileSubTba", { price: cheapestPrice }) : tp("tileSubTbaNoPrice")}
              onOpen={canEdit ? () => { setSignupError(null); setPriceOpen(true); } : undefined} />
          )}
          {signupOn && (
            <Tile testId="pricing-tile-signup" hue={PRICING_HUES.signup} icon={<CalendarClock />} label={ts("title")}
              value={!signup!.opensLater ? ts("rowValueNow") : signup!.opensAt ? formatOpensAt(signup!.opensAt, event?.timezone) : ts("rowValueLater")}
              sub={!signup!.opensLater ? ts("rowSubNow")
                : signup!.interestList ? ts("listCount", { count: signup!.interest?.total ?? 0 }) : ts("rowSubLaterNoList")}
              onOpen={canEdit ? () => { setSignupError(null); setSignupOpen(true); } : undefined} />
          )}
        </div>
      </section>

      {/* THE TICKETS: one row each, the whole row opens its editor. */}
      <section>
        <PricingSectionHeading
          title={tx("ticketsHeading")}
          description={[
            priceTba ? tp("ticketsIntro") : canEdit ? tx("ticketsIntro") : tx("ticketsIntroLocked"),
            tiers.length > 0 ? tx(currencySold ? "currencyLineLocked" : "currencyLine", { currency: currencyDisplayName(currency) }) : "",
          ].filter(Boolean).join(" ")}
          action={canEdit ? (
            <div className="flex items-center gap-2">
              {/* The event's currency (T-519). After the first sale it only says which. */}
              {tiers.length > 0 && (
                <button type="button" data-testid="pricing-currency-button"
                  onClick={currencySold ? undefined : () => setCurrencyOpen(true)}
                  disabled={currencySold}
                  aria-label={tx("currencyButtonAria", { currency: currencyDisplayName(currency) })}
                  title={currencySold ? tx("currencyLockedTitle") : undefined}
                  className={`inline-flex h-11 items-center gap-1.5 rounded-[10px] bg-black/[.04] px-3.5 text-[14px] font-medium transition-colors ${currencySold ? "text-zinc-400 cursor-default" : "text-zinc-900 cursor-pointer hover:bg-black/[.07]"}`}>
                  {currencySold ? <Lock className="h-4 w-4" aria-hidden /> : <Banknote className="h-4 w-4" aria-hidden />}
                  {currencyDisplayName(currency)}
                  {!currencySold && <ChevronDown className="h-4 w-4 text-zinc-500" aria-hidden />}
                </button>
              )}
              <button type="button" onClick={() => openTier("__new__")}
                className="inline-flex h-11 items-center gap-1.5 rounded-[10px] bg-black/[.04] px-3.5 text-[14px] font-medium text-zinc-900 cursor-pointer transition-colors hover:bg-black/[.07]">
                <Plus className="h-4 w-4" aria-hidden />
                {tx("addTicketType")}
              </button>
            </div>
          ) : undefined}
        />

        {tiers.length > 0 && (
          <div className={`${CARD} overflow-hidden`} style={canEdit ? undefined : LOCKED_CARD} data-testid="pricing-ticket-list" data-emui="card">
            {tiers.map((t: any, i: number) => {
              // Prices arrive in the SMALLEST UNIT. toDisplay is the same
              // conversion PriceEditModal applies when it loads these rows, so
              // the row and the editor cannot disagree -- and a raw read here
              // would have rendered 2500 as "2500.00" instead of "25.00".
              const { minor, currency: cur } = tierPrice(t);
              const major = toDisplay(minor, cur);
              // Pay what you want is neither free nor a fixed price: the
              // amount is a suggestion the buyer can change.
              const price = t?.priceMode === "pwyw"
                ? tx("payWhatYouWant")
                : `${getSymbol(cur)}${(minor > 0 ? major : 0).toFixed(2)}`; // zero is €0.00, never "Free"
              const cap = t?.capacity != null ? Number(t.capacity) : null;
              // T-448: a paid ticket that keeps its own member prices says so.
              const ownPrices = memberPricingOn && (minor > 0 || t?.priceMode === "pwyw")
                && tierMemberPricingSource({ memberPricingSource: t?.memberPricingSource }) === "OWN";
              // An inherited amount off LARGER than this ticket's price is an
              // error (the backend refuses it), in red; EQUAL makes the ticket
              // free for those members, which is allowed: a warning, in amber.
              const priced = {
                name: String(t?.name ?? ""),
                price: String(major),
                currency: cur,
                memberPricingSource: (t?.memberPricingSource === "OWN" ? "OWN" : "ITEM") as "OWN" | "ITEM",
              };
              const overNote = memberPricingOn && itemPrices && segments && minor > 0
                ? flatOffOverPriceError(itemPrices, segments, priced, tim)?.short ?? null
                : null;
              const freeNote = !overNote && memberPricingOn && itemPrices && segments && minor > 0
                ? flatOffFreeWarning(itemPrices, segments, priced, tim)?.short ?? null
                : null;
              // Same reader as AddAttendeesModal (see tierFacts), so the
              // two cannot disagree about whether a form is linked.
              const hasForm = tierHasForm(t);
              const ownForm = ownFormIds.includes(t.id);
              const published = !!t?.publishedAt;
              const desc = typeof t?.description === "string" ? t.description.trim() : "";
              const subLine = [ownPrices ? tim("ownMemberPrices") : "", desc].filter(Boolean).join(" · ");

              const body = (
                <>
                  <span className="flex min-w-0 flex-1 items-center gap-3.5">
                    <Well hue={PRICING_HUES.ticket} size={40}><Ticket /></Well>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold text-zinc-900">{t?.name || tx("unnamedTier")}</span>
                      {(subLine || overNote || freeNote) && (
                        <span className="mt-0.5 block truncate text-[13px] text-zinc-500">
                          {subLine}
                          {overNote && <>{subLine ? " · " : ""}<span style={{ color: "var(--mg-danger,#b42318)" }} data-testid="ticket-flat-off-over">{overNote}</span></>}
                          {freeNote && <>{subLine ? " · " : ""}<span style={{ color: "var(--mg-warn,#b45309)" }} data-testid="ticket-flat-off-free">{freeNote}</span></>}
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="grid grid-cols-2 gap-x-4 gap-y-3 pl-[54px] sm:flex sm:items-center sm:gap-0 sm:pl-0">
                    <Col label={tx("price")}>
                      {price}
                      {priceTba && <span className="block text-[12px] font-normal text-zinc-400" data-testid="ticket-price-hidden">{tp("notShownYet")}</span>}
                    </Col>
                    <Col label={tx("places")}>
                      {cap != null
                        ? <>{cap}{capSet && <Own label={tx("own")} />}</>
                        : capSet ? tx("sharesPlaces", { count: eventCap!.eventCapacity as number }) : tx("unlimited")}
                    </Col>
                    <Col label={tx("signUpForm")}>
                      {ownForm ? <>{tx("ownFormShort")}<Own label={tx("own")} /></>
                        : shared?.formData ? tx("eventsForm")
                          : hasForm ? tx("linked") : tx("notSet")}
                    </Col>
                    <span className="sm:w-[112px] sm:shrink-0 self-end sm:self-auto">
                      <StatusDot published={published} waiting={published && !!signup?.opensLater}
                        label={published && signup?.opensLater ? ts("notOnSale") : published ? tx("published") : tx("draft")} />
                    </span>
                  </span>
                  {canEdit && <ChevronRight className="hidden h-[18px] w-[18px] shrink-0 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400 sm:block" />}
                </>
              );
              const rowCls = `group flex w-full flex-col gap-3 px-5 py-4 text-left sm:flex-row sm:items-center sm:gap-4 ${i ? "border-t border-black/[.07]" : ""}`;
              return canEdit ? (
                <button key={t.id} type="button" onClick={() => openTier(t.id)} data-testid={`pricing-ticket-${t.id}`}
                  className={`${rowCls} cursor-pointer transition-colors duration-150 hover:bg-black/[.02]`}>
                  {body}
                </button>
              ) : (
                <div key={t.id} className={rowCls} data-testid={`pricing-ticket-${t.id}`} data-locked="true">
                  <span className="flex w-full min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:gap-4" style={LOCKED_BODY}>{body}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/*
        * Discount codes (backend docs/features/discount-codes.md, Phase 3).
        * The card loads its own codes and renders nothing where codes are off
        * for this community. For the event's hosts only (canEdit).
        */}
      {canEdit && (
        <DiscountCodesSection
          // The event's ID, never `eventId`: the manage page is often opened by
          // its slug ("food-for-thought-1"), which the discount-code routes do
          // not resolve, so the list answered 404 and the card hid itself on
          // every event (found live, 2026-11-16).
          // `url`: the client's route for the codes (the partner contract on a partner site).
          endpoint={{
            apiBaseUrl, communityTag, item: { kind: "event", id: event?.id ?? eventId }, headers: () => jsonHeaders(),
            url: client.url("discountCodes.list", { communityTag, eventId: event?.id ?? eventId }),
          }}
          itemName={event?.name ?? ""}
          // Each tier's currency: an amount off is in the currency of the tiers it covers.
          tiers={tiers.map((t: any) => ({ id: t.id, name: t.name, currency: tierPrice(t).currency }))}
          currency={tiers.length > 0 ? tierPrice(tiers[0]).currency : "EUR"}
          // A saved code's share link (?code=, T-368): the same public page the
          // Share modal links to.
          itemUrl={`https://${communityTag}.cobuntu.com/events/${encodeURIComponent(event?.slug || event?.id || eventId)}`}
        />
      )}

      {/* The event capacity, in its own window: Save holds the change until
          pressed, so closing leaves the event as it was. */}
      {signupOpen && signup && (
        <SignupOpensWindow
          value={{ opensLater: signup.opensLater, opensAt: signup.opensAt, interestList: signup.interestList, ...(priceTba ? { priceTba: true } : {}) }}
          opening={signup.opensLater ? { listCount: signup.notifyList ? signup.interest?.total ?? 0 : 0 } : null}
          saving={signupSaving}
          error={signupError}
          onSave={saveSignup}
          onClose={() => setSignupOpen(false)}
        />
      )}

      {priceOpen && signup && (
        <PriceWindow
          priceTba={priceTba}
          shownPrice={cheapestPrice}
          signupSetting={!signup.opensLater ? ts("rowValueNow") : signup.opensAt ? formatOpensAt(signup.opensAt, event?.timezone) : ts("manual")}
          saving={signupSaving}
          error={signupError}
          onSave={savePrice}
          onClose={() => setPriceOpen(false)}
        />
      )}

      {capOpen && eventCap && (
        <ModalShell onClose={() => setCapOpen(false)}>
          <ModalHeading onClose={() => setCapOpen(false)} icon={<Users />} title={tcapTitle("capacityRowTitle")} subtitle={tcap("help")} className="mb-4" />
          <div className="mb-5" data-testid="pricing-capacity-window">
            <EventCapacitySection
              value={capDraft}
              onChange={setCapDraft}
              taken={eventCap.taken}
              ticketCapacities={tiers.map((t: any) => (t?.capacity != null ? Number(t.capacity) : null))}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCapOpen(false)} className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}>{tc("cancel")}</button>
            <button type="button" onClick={saveCapacity} disabled={savingCap} className={MODAL_BUTTON_PRIMARY} style={MODAL_BUTTON_PRIMARY_STYLE}>
              {savingCap ? tc("savingDots") : tc("save")}
            </button>
          </div>
        </ModalShell>
      )}

      {/* Donations, in their own window. Saved through their own endpoint,
          never with the tickets; Save appears only once something changed, so
          a host who only came to look never sends a cleared config. */}
      {donationsOpen && canEdit && (
        <ModalShell onClose={cancelDonations}>
          <ModalHeading onClose={cancelDonations} icon={<Heart />} title={tx("donations")} subtitle={tx("donationsWindowSub")} className="mb-4" />
          <div className="mb-5 max-h-[60vh] overflow-y-auto">
            <DonationsSection donation={donation} onUpdate={updateDonation} defaultCurrency={currency} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={cancelDonations} className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}>{tc("cancel")}</button>
            {donationDirty && (
              <button type="button" onClick={saveDonation} disabled={savingDonation} className={MODAL_BUTTON_PRIMARY} style={MODAL_BUTTON_PRIMARY_STYLE}>
                {savingDonation ? tx("saving") : tx("saveDonations")}
              </button>
            )}
          </div>
        </ModalShell>
      )}

      {currencyOpen && (
        <EventCurrencyWindow
          value={currency}
          saving={savingCurrency}
          onSave={(next) => { void saveCurrency(next); }}
          onClose={() => setCurrencyOpen(false)}
        />
      )}

      {/* T-519: the ticket shows the event's currency instead of a control of its own. */}
      {editingTier && (
        <ItemCurrencyContext.Provider value={true}>
        <PriceEditModal
          event={event}
          communityTag={communityTag}
          onClose={close}
          onSaved={saved}
          showToast={showToast}
          /* Straight to the tier's editor, skipping the modal's own list —
             the list is this page now. "__new__" appends a blank tier and
             opens it, which is what the wizard's Add does. */
          openTierLocalId={editingTier === "__new__" || editingTier === EVENT_FORM ? undefined : editingTier}
          openNewTier={editingTier === "__new__"}
          openEventForm={editingTier === EVENT_FORM}
          /* Member pricing: a community-owned event (the leaders' prices),
             or the host's own event with an open submission here (their
             discount for this community's members, see sellerMemberPricing).
             Same gate as DetailsView; this view is shared by both host apps. */
          showMemberPricing={!!event?.communityId || !!sellerMemberPricing}
          memberPricingScope={event?.communityId ? "community" : "seller"}
          // T-448: each ticket uses the event's member prices or its own.
          itemMemberPricing={memberPricingOn && itemPrices ? { rows: itemPrices, onOpen: () => setItemPricesOpen(true) } : null}
        />
        </ItemCurrencyContext.Provider>
      )}

      {/* After the ticket editor, so it stacks above it when opened from a ticket. */}
      {itemPricesOpen && memberPricingOn && (
        <ItemMemberPricesModal
          segments={segments ?? []}
          value={itemPrices ?? []}
          currency={tierPrice(tiers[0]).currency}
          scope={memberPricingScope}
          loading={itemPrices === null || segments === null}
          loadError={itemPricesError}
          tiers={tiers.map((t: any) => {
            const { minor, currency } = tierPrice(t);
            return {
              key: t.id,
              name: String(t?.name ?? ""),
              price: minor > 0 ? String(toDisplay(minor, currency)) : "",
              currency,
              priceMode: t?.priceMode === "pwyw" ? "pwyw" as const : "fixed" as const,
              memberPricingSource: t?.memberPricingSource === "OWN" ? "OWN" as const : "ITEM" as const,
            };
          }).filter((t) => t.price !== "" || t.priceMode === "pwyw")}
          onSave={async (next) => {
            const { sentForReview } = await saveItemMemberPricing(itemEndpoint, itemPrices ?? [], next);
            setItemPrices(await loadItemMemberPricing(itemEndpoint).catch(() => next));
            setItemPricesOpen(false);
            showToast(sentForReview ? tim("savedSentForReview") : tim("saved"));
            onUpdate();
          }}
          onClose={() => setItemPricesOpen(false)}
          // From the page: open that ticket. From inside its editor: back to it.
          onEditTier={(id) => { setItemPricesOpen(false); if (editingTier === null) openTier(id); }}
        />
      )}
    </div>
  );
}

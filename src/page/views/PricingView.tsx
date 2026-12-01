"use client";

import { useEffect, useState } from "react";
import { BadgePercent, ChevronRight, ClipboardList } from "lucide-react";
import { formSummary, type SignupForm } from "../../components/PriceEditModal/helpers";
import { DiscountCodesSection, PricingSectionHeading } from "@cobuntu/management-ui-shared";
import { PriceEditModal } from "../../components/PriceEditModal";
import { theme, muted } from "../../shared/theme";
import {
  getSymbol,
  toDisplay,
  loadDonationFromEvent,
  buildDonationBody,
  describeSaveError,
} from "../../components/PriceEditModal/helpers";
import { DonationsHeading, DonationsSection } from "../../components/PriceEditModal/DonationsSection";
import type { DonationDraft } from "../../components/PriceEditModal/types";
import { useEventManagementConfig, useJsonHeaders } from "../../config";
import { useCan } from "../../lib/manageAccess";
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

/** One fact-strip cell. Always rendered, even when unset, so a host
 *  discovers the setting exists behind the card rather than only
 *  meeting it once it has a value. Mirrors EventForm. */
function Fact({ k, v, color }: { k: string; v: string; color?: string }) {
  return (
    <div className="flex-1 min-w-[110px] px-4 py-2.5 border-r border-zinc-100 last:border-r-0">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">{k}</p>
      <p className="text-[13px] font-medium mt-0.5 tabular-nums" style={color ? { color } : { color: "#27272a" }}>
        {v}
      </p>
    </div>
  );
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
  // `t` names a tier inside the list below, so the translator is `tx`.
  const tx = useEventT("eventsUi.manageUi.pricingView");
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

  const updateDonation = (patch: Partial<DonationDraft>) => {
    if (!canEdit) return;
    setDonationDirty(true);
    setDonation((d) => ({ ...d, ...patch }));
  };

  const saveDonation = async () => {
    if (!canEdit || !donationDirty || savingDonation) return;
    setSavingDonation(true);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/communities/${communityTag}/events/${eventId}/donations`,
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
      showToast(tx("donationsUpdated"));
      onUpdate();
    } catch (e: any) {
      showToast(e?.message || tx("failedToSaveDonations"));
    } finally {
      setSavingDonation(false);
    }
  };

  const tiers: any[] = Array.isArray(event?.tiers) ? event.tiers : [];

  /*
   * The event's own sign-up form (T-421): what it asks and which tickets have
   * their own. Read again whenever the editor closes, since that is where it
   * changes. null = not offered (an older core, or a reader who is not a
   * host): the cards then say only whether a form is linked, as before.
   */
  const { authHeaders } = useEventManagementConfig();
  const [shared, setShared] = useState<{ formData: SignupForm | null; ownFormTierIds: string[] } | null>(null);
  useEffect(() => {
    if (!canEdit || editingTier !== null || !eventId) return;
    let cancelled = false;
    fetch(`${apiBaseUrl}/api/communities/${communityTag}/events/${eventId}/shared-form`, { headers: authHeaders() })
      .then(async (r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data || typeof data !== "object" || !("formData" in data)) return;
        setShared({ formData: data.formData ?? null, ownFormTierIds: Array.isArray(data.ownFormTierIds) ? data.ownFormTierIds : [] });
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, editingTier, eventId, communityTag, apiBaseUrl]);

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
    apiBaseUrl,
    communityTag,
    // The event's ID, never `eventId`: the page is often opened by its slug.
    eventId: event?.id ?? eventId,
    headers: () => jsonHeaders(),
  };
  const [segments, setSegments] = useState<CommunitySegment[] | null>(null);
  const [itemPrices, setItemPrices] = useState<ItemMemberPrice[] | null>(null);
  const [itemPricesError, setItemPricesError] = useState<string | null>(null);
  const [itemPricesOpen, setItemPricesOpen] = useState(false);
  useEffect(() => {
    if (!memberPricingOn) return;
    let cancelled = false;
    const path = memberPricingScope === "seller" ? "member-pricing/segments" : "member-pricing/segments?scope=community";
    fetch(`${apiBaseUrl}/api/communities/${communityTag}/${path}`, { headers: authHeaders() })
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

  const close = () => setEditingTier(null);
  const saved = () => {
    setEditingTier(null);
    onUpdate();
  };

  return (
    <div className="space-y-6">
      {/* No card around these sections.
          The tier cards are the objects on this page; wrapping them in another
          bordered surface nested a card inside a card and made the real ones
          read as list rows rather than as the things you open. The section is
          just a heading and its content now. */}
      <div>
        {/* The one heading style every Pricing section shares (approved redesign, 2026-11-16). */}
        <PricingSectionHeading title={tx("heading")} description={tx("intro")} />

        {tiers.length > 0 && (
          <div className="space-y-2 mb-3">
            {tiers.map((t: any) => {
              // Prices arrive in the SMALLEST UNIT. toDisplay is the same
              // conversion PriceEditModal applies when it loads these rows, so
              // the card and the editor cannot disagree -- and a raw read here
              // would have rendered 2500 as "2500.00" instead of "25.00".
              const { minor, currency: cur } = tierPrice(t);
              const major = toDisplay(minor, cur);
              // Pay what you want is neither free nor a fixed price: the
              // amount is a suggestion the buyer can change.
              const price = t?.priceMode === "pwyw"
                ? tx("payWhatYouWant")
                : minor > 0 ? `${getSymbol(cur)}${major.toFixed(2)}` : tx("free");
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
              const published = !!t?.publishedAt;

              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => openTier(t.id)}
                  className="group w-full text-left rounded-xl bg-zinc-50 border border-zinc-100 hover:bg-zinc-100 hover:border-zinc-200 transition-all duration-150 cursor-pointer overflow-hidden"
                >
                  <div className="flex items-center gap-3 px-4 py-3">
                    <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-zinc-200 text-zinc-600">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <rect x="1" y="4" width="22" height="16" rx="2" />
                        <line x1="1" y1="10" x2="23" y2="10" />
                      </svg>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[14px] font-semibold text-zinc-800 truncate">
                        {t?.name || tx("unnamedTier")}
                      </p>
                      <p className="text-[12px] text-zinc-400 mt-0.5 truncate">
                        {ownPrices ? `${price} · ${tim("ownMemberPrices")}` : price}
                        {overNote && <> · <span style={{ color: "#b42318" }} data-testid="ticket-flat-off-over">{overNote}</span></>}
                        {freeNote && <> · <span style={{ color: "#b45309" }} data-testid="ticket-flat-off-free">{freeNote}</span></>}
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400" />
                  </div>
                  <div className="flex flex-wrap border-t border-zinc-100">
                    <Fact k={tx("capacity")} v={cap != null ? tx("spots", { count: cap }) : tx("unlimited")} />
                    <Fact k={tx("signUpForm")} v={
                      shared && shared.ownFormTierIds.includes(t.id) ? tx("ownForm")
                        : shared?.formData ? tx("eventsForm")
                          : hasForm ? tx("linked") : tx("notSet")
                    } />
                    <Fact
                      k={tx("status")}
                      v={published ? tx("published") : tx("draft")}
                      color={published ? "#15803d" : "#a16207"}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {canEdit && (
        <>
        {/* Same dashed affordance and brand-tinted hover as the wizard. Inline
            handlers rather than Tailwind variants because the brand colour is a
            CSS custom property set per community, which arbitrary variants
            cannot read at build time. */}
        <button
          type="button"
          onClick={() => openTier("__new__")}
          onMouseEnter={(e) => {
            const b = "var(--brand-color, #b8336a)";
            e.currentTarget.style.color = b;
            e.currentTarget.style.borderColor = "color-mix(in srgb, var(--brand-color, #b8336a) 35%, transparent)";
            e.currentTarget.style.background = "color-mix(in srgb, var(--brand-color, #b8336a) 6%, transparent)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = "";
            e.currentTarget.style.borderColor = "";
            e.currentTarget.style.background = "";
          }}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-[13px] font-medium text-zinc-500 border border-dashed border-zinc-200 rounded-xl cursor-pointer transition-all duration-150"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          {tx("addTicketType")}
        </button>

        {/* The event's own sign-up form (T-421), for the whole event. */}
        {shared && (() => {
          const own = tiers.filter((t: any) => shared.ownFormTierIds.includes(t.id)).map((t: any) => String(t.name ?? "").trim()).filter(Boolean);
          return (
            <button
              type="button"
              onClick={() => openTier(EVENT_FORM)}
              className="mt-3 group w-full flex items-center gap-3 rounded-xl bg-zinc-50 border border-zinc-100 px-4 py-3 text-left cursor-pointer hover:bg-zinc-100 hover:border-zinc-200 transition-all duration-150"
              data-testid="event-form-row"
            >
              <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-zinc-200 text-zinc-600 shrink-0"><ClipboardList className="h-4 w-4" /></span>
              <span className="flex-1 min-w-0">
                <span className="block text-[14px] font-semibold text-zinc-800">{tx("registrationForm")}</span>
                <span className="block text-[12px] text-zinc-500 mt-0.5 truncate">
                  {formSummary(shared.formData) || tx("registrationFormEmpty")}
                  {own.length > 0 ? ` · ${tx("registrationFormOwn", { tickets: own.join(", "), count: own.length })}` : ""}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400" />
            </button>
          );
        })()}

        {/* The event's member prices (T-448), for every paid ticket now and later. */}
        {memberPricingOn && segments !== null && segments.length > 0 && (() => {
          const anyPaid = hasPaidTicket(tiers.map((t: any) => {
            const { minor, currency } = tierPrice(t);
            return { name: String(t?.name ?? "") || "-", price: minor > 0 ? String(toDisplay(minor, currency)) : "0", currency, priceMode: t?.priceMode === "pwyw" ? "pwyw" as const : "fixed" as const };
          }));
          const summary = itemPrices ? itemMemberPricingSummary(itemPrices, segments, tierPrice(tiers[0]).currency, tim) : null;
          return (
            <button
              type="button"
              onClick={() => anyPaid && setItemPricesOpen(true)}
              disabled={!anyPaid}
              className="mt-3 group w-full flex items-center gap-3 rounded-xl bg-zinc-50 border border-zinc-100 px-4 py-3 text-left enabled:cursor-pointer enabled:hover:bg-zinc-100 enabled:hover:border-zinc-200 transition-all duration-150 disabled:opacity-60"
              data-testid="item-member-prices-row"
            >
              <span className="flex items-center justify-center w-8 h-8 rounded-lg shrink-0" style={{ background: "#fef3c7", color: "#b45309" }}><BadgePercent className="h-4 w-4" /></span>
              <span className="flex-1 min-w-0">
                <span className="block text-[14px] font-semibold text-zinc-800">{tim("row")}</span>
                <span className="block text-[12px] text-zinc-500 mt-0.5 truncate">
                  {!anyPaid ? tim("rowNeedsPaid") : itemPrices === null ? tim("rowLoading") : summary ?? tim("rowOff")}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400" />
            </button>
          );
        })()}
        </>
        )}
      </div>

      <div>
        {/* "Donations" once: the heading carries the title and the explainer,
            the row below is a plain settings row between two hairlines. */}
        <DonationsHeading />
        <div className="border-y py-4" style={{ borderColor: "color-mix(in srgb, var(--text-color, #18181b) 10%, transparent)" }}>
        <DonationsSection
          donation={donation}
          onUpdate={updateDonation}
          defaultCurrency={tierPrice(tiers[0]).currency}
        />
        {/* Its own Save, because donations persist through their own endpoint
            and not with the tiers. Appears only once something changed: a
            permanently-enabled Save invites a write that would send a cleared
            config for a host who came only to look. */}
        {canEdit && donationDirty && (
          <div className="flex justify-end pt-3">
            <button
              type="button"
              onClick={saveDonation}
              disabled={savingDonation}
              className="px-4 py-2 text-[13px] font-medium rounded-lg cursor-pointer disabled:opacity-40"
              style={{ background: theme.brand, color: theme.onBrand }}
            >
              {savingDonation ? tx("saving") : tx("saveDonations")}
            </button>
          </div>
        )}
        </div>
      </div>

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
          endpoint={{ apiBaseUrl, communityTag, item: { kind: "event", id: event?.id ?? eventId }, headers: () => jsonHeaders() }}
          itemName={event?.name ?? ""}
          // Each tier's currency: an amount off is in the currency of the tiers it covers.
          tiers={tiers.map((t: any) => ({ id: t.id, name: t.name, currency: tierPrice(t).currency }))}
          currency={tiers.length > 0 ? tierPrice(tiers[0]).currency : "EUR"}
          // A saved code's share link (?code=, T-368): the same public page the
          // Share modal links to.
          itemUrl={`https://${communityTag}.cobuntu.com/events/${encodeURIComponent(event?.slug || event?.id || eventId)}`}
        />
      )}

      {editingTier && (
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

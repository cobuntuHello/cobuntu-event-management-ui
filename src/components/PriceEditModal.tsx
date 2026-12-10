"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BellRing, ClipboardList, Copy, Plus, Ticket, Wallet, X } from "lucide-react";
import { MemberPricingScopeContext, type MemberPricingScope } from "./MemberPricingSection";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { ModalShell } from "../ui/modal-shell";
import { ModalShell as SharedModalShell, useV2Window } from "@cobuntu/management-ui-shared";
import { useEventManagementConfig, useJsonHeaders } from "../config";
// `useStripeStatus` / `StripeRequiredWarning` deliberately not imported —
// see the gate-removal comment further down. stripe-status.tsx itself stays.
import {
  type DonationDraft,
  type DraftTier,
  type OriginalTierSnapshot,
  type VatOptions,
  type Tier,
} from "./PriceEditModal/types";
import {
  blankTier,
  buildDonationBody,
  buildTierBody,
  describeSaveError,
  findTiersWithMaterialChanges,
  fromSmallestUnit,
  loadDonationFromEvent,
  nonEmptyForm,
  tierFormMode,
  tierMemberPricingSource,
  toDisplay,
  validateDonation,
  validateTier,
  type SignupForm,
} from "./PriceEditModal/helpers";
import { EventFormRow, EventFormView, eventFormCoverage } from "./PriceEditModal/EventFormSection";
import { SortableTierRow } from "./PriceEditModal/TierRow";
import { Switch, StepFade } from "./PriceEditModal/_primitives";
import { type StepId } from "./PriceEditModal/steps";
import { useEventT } from "../create-wizard/i18n";
import { TierEditView } from "./PriceEditModal/TierEditView";
import { ItemMemberPricingContext } from "./PriceEditModal/TierMemberPricesSection";
import { flatOffOverPriceError, ownRowsFirstError, ITEM_MEMBER_PRICES_NS, type ItemMemberPrice } from "./itemMemberPricing";
import { DeleteTicketButton, DeleteTicketConfirm, DeleteTicketReason, deleteBlockReason } from "./PriceEditModal/DeleteTicket";
import { typedPriceFromStored, vatRateFor } from "./PriceEditModal/vat";
import { StepView } from "./PriceEditModal/StepView";
import { FooterSlotContext, PendingCommitContext, type PendingCommit } from "./PriceEditModal/footer-slot";
import { DonationsSection } from "./PriceEditModal/DonationsSection";
import { EventCapacitySection } from "./PriceEditModal/EventCapacitySection";
import {
  buildRowsFromOverrides,
  buildUpsertBody,
  findFirstValidationError,
  resetRowsBaseline,
  rowIsDirty,
  type CommunitySegment,
  type MemberPricingRow,
  type MemberPricingTierState,
} from "./PriceEditModal/member-pricing";
import { ModalHeading, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";

/**
 * Single source of truth for ticket-tier management on an event.
 *
 * Canonical for both `cobuntu-admin` (community-leader-facing) and
 * `cobuntu-community-app` (event-host-facing /manage). API base URL +
 * Authorization header come from `EventManagementConfigProvider`. The
 * tier registration form builder is hosted inline inside the modal
 * (see ./PriceEditModal/steps/FormStep.tsx) — no external navigation
 * callback is required from consumers.
 *
 * Tier rows render compact by default (name + price + delete) and
 * expand into the redesigned EditHub (4 SectionCards → step navigation).
 * Brand-new (unsaved) rows auto-expand.
 *
 * Donations are configured separately, NOT per tier. The Donations section
 * below the tier list saves a sidecar config to the event itself
 * (event.donationConfig). The old "Optional donation tier" model has been
 * removed — see services/finances/src/modules/checkout/donationConfigValidation.ts
 * for the new shape.
 *
 * Recurring (isRecurring/recurringInterval) is intentionally NOT exposed
 * here either — events checkout runs Stripe in mode: 'payment', so a
 * recurring event would silently no-op. Marketplace products handle
 * recurring; events do not.
 */

// Currency table, currency conversion helpers, blank-row builders, and
// the Tier / DraftTier / DonationDraft shapes live in
// ./PriceEditModal/types.ts + ./PriceEditModal/helpers.ts. Imported
// above. The standalone helper tests exercise them in isolation —
// see src/__tests__/PriceEditModal.helpers.test.ts.

export interface PriceEditModalProps {
  /** Required outside draftMode. In draftMode `event.id` is unused —
   *  pass null/omit; `event.donationConfig` may still be passed if the
   *  caller wants to seed the donation section. */
  event?: any;
  communityTag: string;
  onClose: () => void;
  onSaved: () => void;
  showToast: (msg: string) => void;
  /**
   * When true, the MemberPricingSection is rendered inside each tier
   * card's expanded body — letting community admins configure per-
   * segment discount overrides for this tier. Community-only feature;
   * admin app passes true (admin only edits community-owned events),
   * community-app `/manage` omits / passes false (user-owned events
   * don't get the section).
   *
   * Default: false. On the MANAGE page the section requires saved-tier ids to
   * call the backend — rows are hidden for unsaved drafts (no `id`). In
   * draftMode (create wizard) the rows are editable anyway and ride the create
   * payload; they're keyed by localId there. EventForm forwards its own
   * showMemberPricing here.
   */
  showMemberPricing?: boolean;
  /**
   * Whose member prices these are (2026-11-09). "community" (default): a
   * community-owned event, the leaders' segment list, unchanged. "seller": a
   * host's own event priced for `communityTag`, the community it is submitted
   * to; tiers come from GET /member-pricing/segments (its public tiers; a
   * member gets 403 on the leaders' list), the prices apply once the community
   * approves the listing, and a change to a live listing sends it back for
   * review, which the save toast reports.
   */
  memberPricingScope?: MemberPricingScope;
  /**
   * Draft mode — no fetches on mount, no backend writes on Save. Used
   * by create-event flows where the event doesn't exist yet, so the
   * parent owns the draft state and posts it as part of the
   * create-event payload. The modal stays purely presentational.
   *
   * In draftMode:
   *   - No GET /tiers (initialDraftTiers seeds drafts instead)
   *   - No GET /stripe/connected (gate happens at parent's submit time)
   *   - No GET /tiers/:id/form (no saved tier ids exist)
   *   - Community segments ARE fetched when showMemberPricing is on
   *     (segments predate the event), so member pricing is editable on a
   *     tier with no id; its rows are keyed by localId and folded into each
   *     draft's draftMemberPricing on Save (they ride the create payload,
   *     mirroring how the registration form does)
   *   - On Save: validate locally, then call onDraftCommit instead of
   *     POSTing
   *   - Notify-attendees prompt never fires (no enrolled attendees)
   */
  draftMode?: boolean;
  /** Initial drafts (from parent's form state). draftMode only. */
  initialDraftTiers?: DraftTier[];
  /** Initial donation (from parent's form state). draftMode only. */
  initialDraftDonation?: DonationDraft;
  /**
   * draftMode only: the event's places as the create wizard holds them (v2,
   * T-440). Present ("" = none) shows the Event capacity section while
   * creating and returns the value through onDraftCommit; absent keeps the
   * section hidden, as v1's wizard never sends it.
   */
  initialDraftEventCapacity?: string;
  /**
   * draftMode only: the event's sign-up form as the create wizard holds it
   * (T-421; null = no questions yet). Present turns the event form on while
   * creating: the "Registration form" row, and each ticket's "This ticket
   * asks" choice. Returned through onDraftCommit. Absent keeps every form
   * per ticket, as v1's wizard has it.
   */
  initialDraftSharedForm?: SignupForm | null;
  /** Called on Save in draftMode. Parent persists the result in its
   *  own form state. Modal then closes via onSaved. */
  onDraftCommit?: (payload: { tiers: DraftTier[]; donation: DonationDraft; eventCapacity?: string; sharedForm?: SignupForm | null }) => void;
  /**
   * Open straight on the event's sign-up form (T-421), from the form's
   * "Registration form" row. Backing out closes the modal, as with
   * `openTierLocalId`.
   */
  openEventForm?: boolean;
  /**
   * Open the modal straight on a tier's EDIT screen (Level 2), skipping the
   * list — the tier list now lives inline in the form. Pass the tapped tier's
   * localId (edit) or a freshly-appended blank tier's localId (add). When set,
   * backing out of Level 2 closes the modal instead of returning to the list.
   */
  openTierLocalId?: string;
  /**
   * Open the modal on a BRAND NEW tier's edit screen (Level 2), skipping the
   * list — the add-a-tier counterpart to `openTierLocalId`.
   *
   * The create wizard does this itself: it appends a blank tier to its own
   * draft state and hands the new localId to `openTierLocalId`. A manage page
   * cannot, because outside draftMode the drafts live in here and are seeded
   * from the server after mount, so there is no id for the caller to pass.
   * Without this the manage page's "Add" would have to open the Level 1 list,
   * which is the surface the inline card list replaced.
   *
   * Appends one blank tier and jumps to it, once, after loading settles. Save
   * POSTs it like any other new tier; backing out discards it, since an
   * untouched blank was never persisted.
   */
  openNewTier?: boolean;
  /**
   * With `openTierLocalId`: open that ticket's editor scrolled to its Member
   * pricing section instead of the top. The create wizard's "Member prices"
   * row uses it; the section sits below the price and billing setup, where
   * hosts never found it.
   */
  focusMemberPricing?: boolean;
  /**
   * The event's member prices (T-448), from the host that owns them: the
   * create wizard's staged rows, or the manage page's saved ones. With it each
   * paid ticket chooses "The event's member prices" (the default) or "Its
   * own", and shows what members pay under the event's. `onOpen` opens the
   * whole-event window from the ticket. Without it the editor offers only the
   * ticket's own prices, as before.
   */
  itemMemberPricing?: { rows: ItemMemberPrice[]; onOpen?: () => void } | null;
}

export function PriceEditModal({
  event,
  communityTag,
  onClose,
  onSaved,
  showToast,
  showMemberPricing,
  memberPricingScope = "community",
  draftMode,
  initialDraftTiers,
  initialDraftDonation,
  initialDraftEventCapacity,
  initialDraftSharedForm,
  onDraftCommit,
  openTierLocalId,
  openNewTier,
  focusMemberPricing,
  openEventForm,
  itemMemberPricing,
}: PriceEditModalProps) {
  // `t` names a tier draft throughout this file, so the translator is `tx`.
  const tx = useEventT("eventsUi.manageUi.priceEditModal");
  const tim = useEventT(ITEM_MEMBER_PRICES_NS);
  const { apiBaseUrl, authHeaders } = useEventManagementConfig();
  const jsonHeaders = useJsonHeaders();
  // Same ownership test PricingView already uses for `showMemberPricing`
  // (member pricing/segments are community-scoped). Drives which account the
  // STRIPE_NOT_CONNECTED message below points the host at.
  const isPersonalEvent = !event?.communityId;
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<DraftTier[]>([]);
  const [originalTiers, setOriginalTiers] = useState<Map<string, OriginalTierSnapshot>>(new Map());
  // Seller VAT options for this event (undefined = loading, null = none/failed).
  const [vatOptions, setVatOptions] = useState<VatOptions | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  /**
   * Why the modal keeps its own error state instead of relying on showToast:
   * consumers were passing stubs. EventForm passed a console.warn and
   * ProductForm passed `() => {}`, so a failed Save was invisible — the user
   * pressed Save, validation threw "Price required", the message went nowhere
   * and nothing on screen changed. Reported 2026-08-08 against the product
   * form; identical here. A modal has to be able to explain its own refusal
   * without depending on the host app wiring something up.
   */
  const [saveError, setSaveError] = useState<string | null>(null);
  const [publishToggling, setPublishToggling] = useState(false);
  // Notify-attendees confirmation states — mirrors EditEventDrawer so the
  // host gets the same prompt shape when they edit ticket pricing/name.
  // 'hidden' = no dialog; 'options' = prompt; loading/success/error are
  // intermediate states while the save runs.
  const [confirmState, setConfirmState] = useState<"hidden" | "options" | "loading" | "success" | "error">("hidden");
  const [confirmError, setConfirmError] = useState("");
  // Donation sidecar — loaded from event.donationConfig, saved separately.
  // donationDirty tracks whether the host changed anything so we skip the
  // PUT when nothing changed. In draftMode, parent owns the seed.
  const [donation, setDonation] = useState<DonationDraft>(() =>
    draftMode && initialDraftDonation ? initialDraftDonation : loadDonationFromEvent(event),
  );
  const [donationDirty, setDonationDirty] = useState(false);
  // Event capacity (T-422): the places all tickets share. null = not offered
  // here (create wizard, or the read failed): the card is hidden and nothing
  // is saved. `value` is as typed, "" = not set; `taken` is the floor.
  const [eventCap, setEventCap] = useState<{ value: string; taken: number } | null>(
    draftMode && initialDraftEventCapacity !== undefined ? { value: initialDraftEventCapacity, taken: 0 } : null,
  );
  const [eventCapDirty, setEventCapDirty] = useState(false);

  /*
   * The event's own sign-up form (T-421): every ticket asks it unless it has
   * its own. `eventFormOn` says whether that exists here: while creating, when
   * the wizard passes its value; on a saved event, once its endpoint answers.
   * A core without the endpoint 404s it, and the editor then stays per ticket
   * exactly as before (the "Registration form" row of each ticket).
   */
  const [eventForm, setEventForm] = useState<SignupForm | null>(draftMode ? nonEmptyForm(initialDraftSharedForm) : null);
  const [eventFormOn, setEventFormOn] = useState<boolean>(!!draftMode && initialDraftSharedForm !== undefined);
  const [eventFormView, setEventFormView] = useState(false);
  const sharedFormUrl = !draftMode && event?.id
    ? `${apiBaseUrl}/api/communities/${communityTag}/events/${event.id}/shared-form`
    : null;

  // Three-level navigation state. Each non-null value escalates the
  // modal body to a "takeover" view:
  //   activeTier=null, activeStep=null      → Level 1 (tier list)
  //   activeTier=localId, activeStep=null   → Level 2 (per-tier hub)
  //   activeTier=localId, activeStep=basics → Level 3 (focused step)
  // Lifted out of the per-card EditHub component so siblings, Add Tier,
  // and Donations actually disappear when the user steps into a tier
  // (matching the user's mental model of "click tier → enter its
  // details").
  const [activeTier, setActiveTier] = useState<string | null>(null);
  const [activeStep, setActiveStep] = useState<StepId | null>(null);

  // Opened directly on a tier from the form's inline list: jump to Level 2
  // (edit screen) once drafts have loaded, once. `openedDirect` also tells the
  // Level-2 back action to CLOSE the modal (the list lives in the form) rather
  // than pop to the in-modal list.
  const openedDirect = !!openTierLocalId || !!openNewTier || !!openEventForm;
  const jumpedRef = useRef(false);
  useEffect(() => {
    if (openTierLocalId && !loading && !jumpedRef.current) {
      jumpedRef.current = true;
      setActiveTier(openTierLocalId);
    }
  }, [openTierLocalId, loading]);

  // Same jump, for the event's own form.
  useEffect(() => {
    if (openEventForm && !loading && eventFormOn && !jumpedRef.current) {
      jumpedRef.current = true;
      setEventFormView(true);
    }
  }, [openEventForm, loading, eventFormOn]);

  // Same jump, for a tier that does not exist yet. Guarded by the SAME
  // jumpedRef as above so the two can never both fire, and so a re-render
  // cannot append a second blank tier. `drafts` is in the dep list because
  // the blank inherits the currency and position of what is already there,
  // which is only known once the load has populated it.
  useEffect(() => {
    if (!openNewTier || loading || jumpedRef.current) return;
    jumpedRef.current = true;
    const visibleCount = drafts.filter((x) => !x.deleted).length;
    const fresh = blankTier(drafts[0]?.currency || "EUR", visibleCount + 1);
    setDrafts((d) => [...d, fresh]);
    setActiveTier(fresh.localId);
  }, [openNewTier, loading, drafts]);

  // Footer "step actions" slot. A step that owns primary actions (the
  // form builder's "+ Question" etc.) portals its buttons into this DOM
  // node so the footer stays the modal's single action bar — no buttons
  // scattered through the body. Null until the footer mounts.
  const [footerSlot, setFooterSlot] = useState<HTMLElement | null>(null);

  // Member-pricing state — lifted out of MemberPricingSection so it
  // survives tier-card collapse / hub↔step navigation / any unmount.
  // Tied to the modal's lifetime, not the section's. Segments are
  // community-wide (fetched once); per-tier overrides live in the
  // map below keyed by tier id.
  const [memberPricingSegments, setMemberPricingSegments] = useState<CommunitySegment[]>([]);
  const [memberPricingByTier, setMemberPricingByTier] = useState<Map<string, MemberPricingTierState>>(new Map());

  /*
   * focusMemberPricing: once the ticket's edit screen is up AND its Member
   * pricing section has rendered (it needs the community's tiers and the
   * ticket's rows), scroll it to the top of the modal. Once per opening; the
   * effect re-runs as those arrive and stops as soon as the section is found.
   */
  const focusedMemberPricingRef = useRef(false);
  useEffect(() => {
    if (!focusMemberPricing || focusedMemberPricingRef.current) return;
    if (!activeTier || memberPricingSegments.length === 0) return;
    const timer = window.setTimeout(() => {
      const section = document.querySelector("[data-member-pricing-anchor]");
      if (section) {
        focusedMemberPricingRef.current = true;
        section.scrollIntoView({ block: "start", behavior: "smooth" });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [focusMemberPricing, activeTier, memberPricingSegments.length, memberPricingByTier]);

  // Key the per-tier member-pricing map by the tier's server id on the manage
  // page, but by its localId in draftMode — a draft tier has no server id yet,
  // so localId is the only stable handle to hang its rows on until create.
  const mpKey = useCallback(
    (d: DraftTier): string | undefined => (draftMode ? d.localId : d.id),
    [draftMode],
  );

  // Stable per-tier row-change handler. Each section receives a bound
  // version via getMemberPricingHandlers(tierId) below. Identity stable
  // across renders so React doesn't churn the section's props.
  const updateMemberPricingRow = useCallback(
    (tierId: string, idx: number, patch: Partial<MemberPricingRow>) => {
      setMemberPricingByTier((prev) => {
        const tierState = prev.get(tierId);
        if (!tierState || tierState.loading || tierState.error) return prev;
        const newRows = tierState.rows.map((r, i) => (i === idx ? { ...r, ...patch } : r));
        const next = new Map(prev);
        next.set(tierId, { loading: false, error: null, rows: newRows });
        return next;
      });
    },
    [],
  );

  // The event's member prices for the ticket editor (T-448), named with the
  // community's memberships this modal already reads. Null without a host value.
  const itemPricingRows = itemMemberPricing?.rows;
  const itemPricingOpen = itemMemberPricing?.onOpen;
  const itemPricingForTiers = useMemo(
    () => (itemPricingRows ? { rows: itemPricingRows, segments: memberPricingSegments, onOpen: itemPricingOpen } : null),
    [itemPricingRows, itemPricingOpen, memberPricingSegments],
  );

  function updateDonation(patch: Partial<DonationDraft>) {
    setDonationDirty(true);
    setDonation(d => ({ ...d, ...patch }));
  }

  useEffect(() => {
    // Draft mode: parent owns the source of truth. No fetches; seed
    // drafts from initialDraftTiers (or a single blank tier).
    if (draftMode) {
      setDrafts(
        initialDraftTiers && initialDraftTiers.length > 0
          ? initialDraftTiers
          : [blankTier()],
      );
      setLoading(false);
      return;
    }
    (async () => {
      try {
        const [tierRes, vatRes, capRes, sharedRes] = await Promise.all([
          fetch(`${apiBaseUrl}/api/communities/${communityTag}/events/${event.id}/tiers`, { headers: authHeaders() }),
          // Seller VAT (backend docs/features/seller-vat.md). A failure only
          // hides the VAT section; it never blocks editing tiers.
          fetch(`${apiBaseUrl}/api/communities/${communityTag}/events/${event.id}/vat-options`, { headers: authHeaders() })
            .catch(() => null),
          // Event capacity: a failure only hides its card, like VAT.
          fetch(`${apiBaseUrl}/api/communities/${communityTag}/events/${event.id}/capacity`, { headers: authHeaders() })
            .catch(() => null),
          // The event's own form (T-421). A failure (or an older core) keeps
          // every form per ticket, as before.
          fetch(`${apiBaseUrl}/api/communities/${communityTag}/events/${event.id}/shared-form`, { headers: authHeaders() })
            .catch(() => null),
        ]);
        const shared: { formData: SignupForm | null; ownFormTierIds?: string[] } | null =
          sharedRes && sharedRes.ok ? await sharedRes.json().catch(() => null) : null;
        if (shared && typeof shared === "object" && "formData" in shared) {
          setEventFormOn(true);
          setEventForm(nonEmptyForm(shared.formData));
        }
        const tiers: Tier[] = tierRes.ok ? await tierRes.json() : [];
        const vat: VatOptions | null = vatRes && vatRes.ok ? await vatRes.json().catch(() => null) : null;
        setVatOptions(vat);
        const cap: { eventCapacity: number | null; taken: number } | null =
          capRes && capRes.ok ? await capRes.json().catch(() => null) : null;
        setEventCap(cap ? { value: cap.eventCapacity == null ? "" : String(cap.eventCapacity), taken: cap.taken ?? 0 } : null);
        if (tiers.length === 0) {
          setDrafts([blankTier()]);
        } else {
          // Probe each tier's form in parallel — there's no batch endpoint, so
          // we fetch /tiers/:id/form individually. 200 with a body = linked,
          // 404 or empty = not linked.
          const formChecks = await Promise.all(
            tiers.map(t => fetch(`${apiBaseUrl}/api/communities/${communityTag}/tiers/${t.id}/form`, { headers: authHeaders() })
              .then(async r => r.ok ? await r.json().catch(() => null) : null)
              .catch(() => null)),
          );
          const snapshot = new Map<string, OriginalTierSnapshot>();
          setDrafts(tiers.map((t, i) => {
            const fields = formChecks[i]?.formData?.fields || formChecks[i]?.fields || [];
            const vatCategory = ((t.products as any).vatCategory ?? null) as DraftTier["vatCategory"];
            const vatPriceEntry = (((t.products as any).vatPriceEntry ?? "INCLUDED") as DraftTier["vatPriceEntry"]);
            // A price entered "before VAT" is shown back the same way.
            // Pay what you want with no suggestion is stored as 0: show it as
            // the blank "No suggestion" it was, not as a suggested 0.
            const priceDisplay = t.priceMode === "pwyw" && !t.products.price
              ? ""
              : typedPriceFromStored(t.products.price, t.products.currency);
            // T-448: a core that predates the field sends none; undefined then
            // reads as ITEM (or OWN with rows, see tierMemberPricingSource).
            const memberPricingSource = (t as any).memberPricingSource === "OWN" || (t as any).memberPricingSource === "ITEM"
              ? ((t as any).memberPricingSource as "OWN" | "ITEM")
              : undefined;
            snapshot.set(t.id, { name: t.name, price: priceDisplay, currency: t.products.currency, vatCategory, vatPriceEntry, memberPricingSource });
            return {
              localId: t.id,   // saved tiers reuse their backend id as the dnd key
              id: t.id,
              name: t.name,
              description: t.description || "",
              price: priceDisplay,
              currency: t.products.currency,
              capacity: t.capacity != null ? String(t.capacity) : "",
              hasForm: fields.length > 0,
              formFieldCount: fields.length,
              // T-421: a copy of the event's form, or a form of its own.
              // A ticket with no form at all asks the event's (none yet).
              formMode: formChecks[i]?.followsShared === true || fields.length === 0 ? "event" : "own",
              savedForm: fields.length > 0 ? { fields, stepLabels: formChecks[i]?.formData?.stepLabels || [] } : null,
              salesCount: typeof t.salesCount === "number" ? t.salesCount : 0,
              priceMode: t.priceMode === "pwyw" ? "pwyw" : "fixed",
              pwywMin: t.pwywMinAmount != null ? fromSmallestUnit(t.pwywMinAmount, t.products.currency) : "",
              installmentEnabled: t.products.installmentTotalPrice != null,
              installmentTotal: t.products.installmentTotalPrice != null ? fromSmallestUnit(t.products.installmentTotalPrice, t.products.currency) : "",
              installmentCount: t.products.installmentCount != null ? String(t.products.installmentCount) : "",
              installmentInterval: t.products.installmentIntervalMonths != null ? String(t.products.installmentIntervalMonths) : "1",
              expanded: false,
              // Publish + auto-schedule. Saved tiers preserve their existing
              // publishedAt timestamp so unrelated edits don't overwrite the
              // original publish moment. Draft tiers (publishedAt: null)
              // come through as the off-toggle state. Window bounds map
              // straight to the datetime-local-compatible ISO strings.
              publishedAt: t.publishedAt ?? null,
              autoScheduleEnabled: !!t.autoScheduleEnabled,
              salesStartAt: t.salesStartAt ?? "",
              salesEndAt: t.salesEndAt ?? "",
              opensAfterTierId: t.opensAfterTierId ?? null,
              vatCategory,
              vatPriceEntry,
              memberPricingSource,
            };
          }));
          setOriginalTiers(snapshot);
        }
      } catch { setDrafts([blankTier()]); }
      finally { setLoading(false); }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event?.id, communityTag, apiBaseUrl, draftMode]);

  // Fetch community segments once when the modal opens with
  // showMemberPricing on. Segments are community-wide; one fetch covers
  // every tier's section. Runs in draftMode too: community segments exist
  // BEFORE the event does, so the create wizard can offer member pricing on
  // a tier that has no id yet — the overrides ride the create payload (see
  // the draftMode branch of the seeding effect + the Save fold below).
  useEffect(() => {
    if (!showMemberPricing) return;
    let cancelled = false;
    (async () => {
      try {
        // A host can't read the leaders' list (COMMUNITY_MANAGE_TIERS), so a
        // seller's tiers come from the public-tiers route. See memberPricingScope.
        // A leader's come from the same route with scope=community: the
        // leaders' `segments` list needs COMMUNITY_MANAGE_TIERS, which a leader
        // who may create and price events (EVENTS_MANAGE / MARKETPLACE_MANAGE / LEARNING_MANAGE)
        // often lacks, so the section said "No segments configured yet" to
        // them (2026-11-12).
        const path = memberPricingScope === "seller"
          ? "member-pricing/segments"
          : "member-pricing/segments?scope=community";
        const res = await fetch(
          `${apiBaseUrl}/api/communities/${communityTag}/${path}`,
          { headers: authHeaders() },
        );
        if (cancelled || !res.ok) return;
        const segments: CommunitySegment[] = await res.json();
        setMemberPricingSegments(segments);
      } catch { /* silent — sections will show "No segments yet" */ }
    })();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showMemberPricing, memberPricingScope, communityTag, apiBaseUrl]);

  // Once segments are loaded, fetch overrides for each saved tier and
  // populate the per-tier state map. Lazy per-tier: only fires for
  // tiers that don't already have a slot. Subsequent renders (e.g.
  // new tier saved) re-trigger only the new tier's fetch.
  useEffect(() => {
    if (!showMemberPricing || memberPricingSegments.length === 0) return;
    // Draft mode: there are no server overrides to fetch (a draft tier has no
    // id). Seed each draft's rows synchronously from the member pricing it
    // already carries locally (draftMemberPricing — the exact server-shape
    // buildRowsFromOverrides accepts), keyed by localId. Skips any draft that
    // already has a slot so re-opening a tier keeps its edited rows.
    if (draftMode) {
      setMemberPricingByTier((prev) => {
        let changed = false;
        const next = new Map(prev);
        for (const d of drafts) {
          if (d.deleted || next.has(d.localId)) continue;
          next.set(d.localId, {
            loading: false,
            error: null,
            rows: buildRowsFromOverrides(memberPricingSegments, d.draftMemberPricing ?? [], d.currency),
          });
          changed = true;
        }
        return changed ? next : prev;
      });
      return;
    }
    const savedTierIds = drafts
      .filter((d) => d.id && !d.deleted)
      .map((d) => d.id!) as string[];
    for (const tierId of savedTierIds) {
      if (memberPricingByTier.has(tierId)) continue;
      // Mark loading immediately so the section shows the loading hint.
      setMemberPricingByTier((prev) => {
        const next = new Map(prev);
        next.set(tierId, { loading: true, error: null, rows: [] as never[] });
        return next;
      });
      const tier = drafts.find((d) => d.id === tierId);
      const currency = tier?.currency ?? "EUR";
      (async () => {
        try {
          const res = await fetch(
            `${apiBaseUrl}/api/communities/${communityTag}/tiers/${tierId}/member-pricing`,
            { headers: authHeaders() },
          );
          const overrides: any[] = res.ok ? await res.json() : [];
          const rows = buildRowsFromOverrides(memberPricingSegments, overrides, currency);
          setMemberPricingByTier((prev) => {
            const next = new Map(prev);
            next.set(tierId, { loading: false, error: null, rows });
            return next;
          });
        } catch (e: any) {
          setMemberPricingByTier((prev) => {
            const next = new Map(prev);
            next.set(tierId, { loading: false, error: e?.message || tx("failedToLoad"), rows: [] as never[] });
            return next;
          });
        }
      })();
    }
  // The drafts dep tracks the saved-tier id set; mapping to a join key
  // keeps the effect from firing on every keystroke that mutates other
  // draft fields.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showMemberPricing, memberPricingSegments, draftMode, drafts.map((d) => d.id ?? d.localId).join(",")]);

  function updateDraft(idx: number, patch: Partial<DraftTier>) {
    setDrafts(d => d.map((t, i) => i === idx ? { ...t, ...patch } : t));
  }

  /**
   * Per-tier publish toggle for the L2 (tier-hub) footer. Publishing is a
   * top-level rollout action, so the Switch hits the backend IMMEDIATELY
   * (no Save): a saved tier PUTs { publishedAt } — an ISO string to
   * publish, null to unpublish (the endpoint's explicit-clear contract).
   * The draft flips optimistically and reverts if the request fails. A
   * brand-new (unsaved) tier has no id to PUT against, so the toggle just
   * stages publishedAt on the draft; it persists on the tier's first save.
   */
  async function togglePublish(idx: number) {
    const tier = drafts[idx];
    if (!tier) return;
    const prevPublishedAt = tier.publishedAt;
    const nextPublishedAt = tier.publishedAt ? null : new Date().toISOString();
    updateDraft(idx, { publishedAt: nextPublishedAt });
    if (!tier.id) return; // unsaved → persists when the tier is first saved
    setPublishToggling(true);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/communities/${communityTag}/events/${event.id}/tiers/${tier.id}`,
        { method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ publishedAt: nextPublishedAt }) },
      );
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e.error || tx("failedToUpdatePublish"));
      }
      showToast(nextPublishedAt ? tx("tierPublished") : tx("tierUnpublished"));
    } catch (e: any) {
      updateDraft(idx, { publishedAt: prevPublishedAt }); // revert optimistic flip
      showToast(e.message || tx("failedToUpdatePublish"));
    } finally {
      setPublishToggling(false);
    }
  }
  function addTier() {
    setDrafts(d => {
      const visibleCount = d.filter(x => !x.deleted).length;
      return [...d, blankTier(d[0]?.currency || "EUR", visibleCount + 1)];
    });
  }
  function removeTier(idx: number) {
    setDrafts(d => {
      const t = d[idx];
      if (!t.id) return d.filter((_, i) => i !== idx); // unsaved → just drop
      return d.map((x, i) => i === idx ? { ...x, deleted: true } : x); // existing → mark for delete
    });
  }
  function toggleExpand(idx: number) {
    updateDraft(idx, { expanded: !drafts[idx].expanded });
  }

  function duplicateTier(idx: number) {
    setDrafts(d => {
      const src = d[idx];
      if (!src) return d;
      const copy: DraftTier = {
        ...src,
        localId: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `local-${Math.random().toString(36).slice(2)}`,
        id: undefined,         // new tier — Save will POST a fresh row
        name: tx("copyName", { name: src.name || tx("tierFallback") }),
        // Form will be cloned server-side on Save via copyFormFromTierId.
        // Mirror the source's hasForm/fieldCount so the user sees the form
        // pill on the copy immediately — saves a confused "is the form
        // coming?" moment. Backend creates the actual row.
        hasForm: src.hasForm,
        formFieldCount: src.formFieldCount,
        salesCount: 0,
        deleted: false,
        expanded: true,
        sourceTierId: src.id,
        sourceTierName: src.name,
      };
      const out = [...d];
      out.splice(idx + 1, 0, copy);
      return out;
    });
  }

  // ─── Drag-to-reorder (dnd-kit) ────────────────────────────────
  // PointerSensor with a small distance so a click on the drag handle still
  // works as a click (e.g. accidental presses don't immediately drag).
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  async function onDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;

    // Reorder drafts in place (only the visible ones — deleted/hidden
    // entries keep their relative slot).
    const visibleLocalIds = drafts.filter(d => !d.deleted).map(d => d.localId);
    const oldIndex = visibleLocalIds.indexOf(active.id as string);
    const newIndex = visibleLocalIds.indexOf(over.id as string);
    if (oldIndex < 0 || newIndex < 0) return;

    const previousDrafts = drafts;
    const reorderedVisible = [...visibleLocalIds];
    const [moved] = reorderedVisible.splice(oldIndex, 1);
    reorderedVisible.splice(newIndex, 0, moved);

    // Build the next drafts array preserving deleted rows in their original
    // positions and slotting the visible rows in the new order.
    const visibleQueue = reorderedVisible.map(lid => drafts.find(d => d.localId === lid)!);
    const next: DraftTier[] = [];
    for (const d of drafts) {
      if (d.deleted) next.push(d);
      else next.push(visibleQueue.shift()!);
    }
    setDrafts(next);

    // Persist immediately for already-saved tiers. Brand-new tiers are
    // ordered locally and will pick up their sortOrder when Save runs.
    const persistedTierIds = next.filter(d => !d.deleted && d.id).map(d => d.id!);
    if (persistedTierIds.length < 2) return;

    try {
      const res = await fetch(`${apiBaseUrl}/api/communities/${communityTag}/events/${event.id}/tiers/reorder`, {
        method: "PUT",
        headers: jsonHeaders(),
        body: JSON.stringify({ tierIds: persistedTierIds }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || tx("failedToSaveOrder"));
      }
    } catch (err: any) {
      showToast(err.message || tx("failedToSaveOrder"));
      setDrafts(previousDrafts);   // revert on error
    }
  }

  const visible = drafts.map((t, idx) => ({ ...t, _idx: idx })).filter(t => !t.deleted);
  // The event capacity as a number when set (T-422), for the ticket screen's
  // "also counts toward the event's N places" line.
  const eventCapNumber = eventCap && eventCap.value.trim() !== "" ? Number(eventCap.value) : null;
  const sharedRoom = eventCapNumber != null && Number.isFinite(eventCapNumber)
    ? { capacity: eventCapNumber, left: Math.max(0, eventCapNumber - (eventCap?.taken ?? 0)) }
    : null;

  // Member-pricing fetches are async per saved tier. If the host clicks
  // Save before any of them resolve, the save loop iterates an
  // incomplete map and silently omits per-tier overrides — the host's
  // intended config is dropped. We block Save until every saved tier
  // either has its rows loaded or has errored (errored slots are
  // skipped by the save loop, so they're safe to allow).
  //
  // Only matters when showMemberPricing is on; admin-only feature.
  // Brand-new (unsaved) tiers don't have a slot in the map and so
  // can't race — `id` filter below skips them.
  //
  // CRITICAL: gate on `memberPricingSegments.length > 0`. When a community has
  // NO segments the per-tier fetch effect returns early (nothing to fetch), so
  // `memberPricingByTier` never populates and a saved tier's state stays
  // undefined — which read as "still loading" forever, permanently DISABLING
  // Save (clicking it did nothing, no toast). With no segments there is nothing
  // to load or commit, so it must not be pending. (Every no-segment community
  // could not save event tiers.)
  const memberPricingPending = !!showMemberPricing && memberPricingSegments.length > 0 && drafts.some((d) => {
    if (!d.id || d.deleted) return false;
    const state = memberPricingByTier.get(d.id);
    return !state || state.loading;
  });

  // NO STRIPE GATE HERE — deliberately, and symmetrically with the products
  // package (cobuntu-product-management-ui) and EventForm.
  //
  // This used to replace the whole tier editor with a "Connect Stripe" warning
  // when the community had no connected account and any tier was paid. Wrong
  // on three counts:
  //
  //   1. Editing a price is not when money moves. The gate belongs where the
  //      event becomes BUYABLE — at listing — which is where the backend
  //      already put it (see EventListingService and the core repo's
  //      stripe-gate-moves-to-listing test). Blocking here stranded work a
  //      host had already done.
  //   2. It tested the COMMUNITY's account while the warning links to the
  //      current USER's payouts onboarding, so the offered fix could not
  //      resolve the block that raised it.
  //   3. The status endpoint is gated on ACCESS_ADMIN_APP and the hook maps
  //      ANY error to chargesEnabled:false, so a non-admin host's 403 read as
  //      "this community has no payment account" regardless of the truth.
  //
  // The community's account is not in the checkout path at all — the buyer
  // pays the platform and payouts are separate transfers — so it is needed
  // only to receive COMMISSION, which the server checks at listing time where
  // it can see the rate.

  // Uncommitted step work (an open question in the form builder) that Save
  // must commit before the tier writes. See PendingCommitContext.
  const pendingCommitsRef = useRef(new Set<PendingCommit>());
  const registerPendingCommit = useCallback((fn: PendingCommit) => {
    pendingCommitsRef.current.add(fn);
    return () => { pendingCommitsRef.current.delete(fn); };
  }, []);

  async function onSaveClicked() {
    for (const commit of Array.from(pendingCommitsRef.current)) {
      await commit();
    }
    // In draftMode there's no notify-attendees prompt (no enrolled
    // attendees exist on an unsaved event). Skip straight to save().
    if (!draftMode && findTiersWithMaterialChanges(drafts, originalTiers).length > 0) {
      setConfirmState("options");
      return;
    }
    await save(false);
  }

  async function handleConfirmNotify(notifyAttendees: boolean) {
    setConfirmState("loading");
    try {
      await save(notifyAttendees, { suppressFinalToast: true });
      setConfirmState("success");
      setTimeout(() => setConfirmState("hidden"), 1500);
    } catch (e: any) {
      setConfirmError(e?.message || tx("failedToSave"));
      setConfirmState("error");
      setTimeout(() => setConfirmState("hidden"), 2000);
    }
  }

  async function save(notifyAttendees: boolean = false, opts: { suppressFinalToast?: boolean } = {}) {
    setSaving(true);
    setSaveError(null);
    // Defer onSaved() until after we've cleared local state (setSaving,
    // any pending toast). The parent typically unmounts the modal in
    // response to onSaved, so calling it inline causes the toast call
    // + setSaving(false) to land on an unmounted component (warning +
    // the success toast never reaches the toast host because the modal
    // subtree it came from is gone). Hoisting onSaved to "after we're
    // done with our own setState" keeps the success toast visible.
    let onSavedPending = false;
    try {
      // Validate tiers — pure helper returns the first failure message,
      // or null when the draft is valid. Three-or-none installment rules
      // + pwyw min bounds live in helpers.ts so they're test-covered in
      // isolation (PriceEditModal.helpers.test.ts).
      for (const t of drafts.filter(x => !x.deleted)) {
        const err = validateTier(t);
        if (err) {
          // Open the tier that failed. Opened straight onto ANOTHER tier (the
          // wizard's "Add tier" does exactly that), the failing one is not on
          // screen, and "Price required for Standard" pointed at nothing the
          // host could see or reach (PBN, Bug 1, 2026-11-05: "Paid entry"
          // blanks the seeded Standard tier's price, then the host adds and
          // prices their own tier and Save refuses). Now the error sits next
          // to the field it is about.
          setActiveTier(t.localId);
          throw new Error(err);
        }
        // An inherited amount off LARGER than this ticket's price (T-448): the
        // backend refuses the event's row, so Save refuses first, on the ticket
        // it is about. Equal (members get it free) is allowed and only warned.
        if (itemPricingForTiers) {
          const over = flatOffOverPriceError(itemPricingForTiers.rows, itemPricingForTiers.segments, t, tim);
          if (over) {
            setActiveTier(t.localId);
            throw new Error(over.full);
          }
        }
      }

      const donationErr = validateDonation(donation);
      if (donationErr) throw new Error(donationErr);

      // The event capacity, checked before anything is written: a whole
      // number of at least 1 (or empty), never below the places taken.
      if (!draftMode && eventCap && eventCapDirty && eventCap.value.trim() !== "") {
        const n = Number(eventCap.value);
        if (!Number.isInteger(n) || n < 1) throw new Error(tx("eventCapacityInvalid"));
        if (n < eventCap.taken) throw new Error(tx("eventCapacityBelowTaken", { count: eventCap.taken }));
      }

      // Draft mode: hand the validated drafts to the parent and close.
      // No backend writes — the parent owns the source of truth and will
      // POST these as part of the create-event payload. Member pricing rides
      // that payload too (the backend accepts it inline on create), so before
      // committing we FOLD each draft's member-pricing rows into its
      // draftMemberPricing — exactly mirroring how draftForm rides create.
      if (draftMode) {
        const liveDrafts = drafts.filter((d) => !d.deleted);
        const foldedDrafts = liveDrafts.map((d) => {
          const state = memberPricingByTier.get(d.localId);
          // No slot (segments never loaded / community has none) or an errored
          // slot → nothing the user could have configured; leave the draft's
          // existing draftMemberPricing untouched.
          if (!state || state.loading || state.error) return d;
          // A ticket's own prices in the flat list (T-448) follow that list's
          // rules: an amount off no larger than the ticket's price.
          const ownErr = itemMemberPricing && tierMemberPricingSource(d) === "OWN" ? ownRowsFirstError(state.rows, d, tim) : null;
          if (ownErr) throw new Error(ownErr);
          // Same validation the manage path runs before its network writes.
          const valErr = findFirstValidationError(state.rows);
          if (valErr) throw new Error(valErr);
          // Keep enabled rows (a disabled row is "no override"). Each enabled
          // row is either freshly turned on (dirty) or seeded from a prior
          // draftMemberPricing (already set) — both belong in the payload.
          // Map through the SAME buildUpsertBody the manage path uses so the
          // cents conversion + mode rules have one source of truth.
          const memberPricing = state.rows
            .filter((r) => r.enabled)
            .map((r) => buildUpsertBody(r, d.currency));
          return { ...d, draftMemberPricing: memberPricing.length ? memberPricing : null };
        });
        if (eventCap && eventCap.value.trim() !== "" && !(Number(eventCap.value) >= 1)) {
          throw new Error(tx("eventCapacityInvalid"));
        }
        onDraftCommit?.({
          tiers: foldedDrafts,
          donation,
          ...(initialDraftEventCapacity !== undefined && eventCap ? { eventCapacity: eventCap.value } : {}),
          ...(initialDraftSharedForm !== undefined ? { sharedForm: eventForm } : {}),
        });
        if (!opts.suppressFinalToast) showToast(tx("pricingSaved"));
        onSavedPending = true;
      } else {

      // Apply: tier deletes, updates, creates. The notify-attendees flag is
      // only relevant on PUT updates of existing tiers (the only path the
      // backend honors it on); skip it for create/delete.
      for (const t of drafts) {
        if (t.deleted && t.id) {
          const res = await fetch(`${apiBaseUrl}/api/communities/${communityTag}/events/${event.id}/tiers/${t.id}`, { method: "DELETE", headers: authHeaders() });
          if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || tx("failedToDeleteTier", { name: t.name })); }
        } else if (t.id) {
          const orig = originalTiers.get(t.id);
          const vatChanged = (t.vatCategory ?? null) !== (orig?.vatCategory ?? null)
            || (t.vatPriceEntry ?? "INCLUDED") !== (orig?.vatPriceEntry ?? "INCLUDED");
          const body = buildTierBody(t, { notifyAttendees, vatRate: vatRateFor(vatOptions, t.vatCategory), vatChanged });
          const res = await fetch(`${apiBaseUrl}/api/communities/${communityTag}/events/${event.id}/tiers/${t.id}`, { method: "PUT", headers: jsonHeaders(), body: JSON.stringify(body) });
          if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(describeSaveError(e, tx("failedToUpdateTier", { name: t.name }), isPersonalEvent)); }
        } else if (!t.deleted) {
          const body = buildTierBody(t, { vatRate: vatRateFor(vatOptions, t.vatCategory), vatChanged: !!t.vatCategory });
          const res = await fetch(`${apiBaseUrl}/api/communities/${communityTag}/events/${event.id}/tiers`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify(body) });
          if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(describeSaveError(e, tx("failedToCreateTier", { name: t.name }), isPersonalEvent)); }
        }
      }

      // Commit member-pricing overrides from the modal-level state
      // map. The map outlives any tier-card unmount, so dirty rows
      // survive the user collapsing a tier between edit and Save.
      // Done AFTER tier writes so brand-new tiers — which can't have
      // overrides until their POST returns a tier id — aren't a
      // concern (we iterate by tierId; new tiers without an id don't
      // appear in the map).
      const memberPricingResets: Array<[string, MemberPricingRow[]]> = [];
      // Seller scope: the backend answers sentForReview when a change sent
      // the live listing back to the community's review queue.
      let sentForReview = false;
      for (const [tierId, tierState] of memberPricingByTier) {
        if (tierState.loading || tierState.error) continue;
        const tier = drafts.find((d) => d.id === tierId);
        const ownErr = tier && itemMemberPricing && tierMemberPricingSource(tier) === "OWN" ? ownRowsFirstError(tierState.rows, tier, tim) : null;
        if (ownErr) throw new Error(ownErr);
        const valErr = findFirstValidationError(tierState.rows);
        if (valErr) throw new Error(valErr);
        // A ticket on the event's member prices keeps its own rows untouched
        // (switching back restores them). Writing one would also flip it to
        // OWN server-side, undoing the choice the host just made. Only where
        // the choice is offered (itemMemberPricing): a host without it edits
        // the ticket's own rows directly, and writing them makes it OWN, as
        // the backend does for every client that only knows per-ticket prices.
        if (tier && itemMemberPricing && tierMemberPricingSource(tier) === "ITEM") continue;
        const dirtyRows = tierState.rows.filter(rowIsDirty);
        if (dirtyRows.length === 0) continue;

        const currency = tier?.currency ?? "EUR";
        for (const r of dirtyRows) {
          // Disabled an existing override → DELETE.
          if (r.initial?.enabled && !r.enabled && r.initial.id) {
            const res = await fetch(
              `${apiBaseUrl}/api/communities/${communityTag}/tiers/${tierId}/member-pricing/${r.initial.id}`,
              { method: "DELETE", headers: authHeaders() },
            );
            if (!res.ok) {
              const e = await res.json().catch(() => ({}));
              throw new Error(e.error || tx("failedToRemoveOverride", { segment: r.segmentName }));
            }
            if ((await res.json().catch(() => null))?.sentForReview) sentForReview = true;
            continue;
          }
          // Enabled (new or updated) → POST upsert. Backend dedupes by
          // (tierId, segmentId).
          if (r.enabled) {
            const body = buildUpsertBody(r, currency);
            const res = await fetch(
              `${apiBaseUrl}/api/communities/${communityTag}/tiers/${tierId}/member-pricing`,
              { method: "POST", headers: jsonHeaders(), body: JSON.stringify(body) },
            );
            if (!res.ok) {
              const e = await res.json().catch(() => ({}));
              throw new Error(e.error || tx("failedToSaveOverride", { segment: r.segmentName }));
            }
            if ((await res.json().catch(() => null))?.sentForReview) sentForReview = true;
          }
        }
        memberPricingResets.push([tierId, resetRowsBaseline(tierState.rows)]);
      }
      // Where each saved ticket's member prices come from (T-448), only when
      // the host changed it. After the row writes: writing an own row already
      // makes a ticket OWN, and ITEM must be the last word for one switched back.
      for (const t of drafts) {
        if (!t.id || t.deleted || t.memberPricingSource === undefined) continue;
        const was = originalTiers.get(t.id)?.memberPricingSource;
        if (was === t.memberPricingSource) continue;
        const res = await fetch(
          `${apiBaseUrl}/api/communities/${communityTag}/tiers/${t.id}/member-pricing-source`,
          { method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ source: t.memberPricingSource }) },
        );
        if (!res.ok) {
          const e = await res.json().catch(() => ({}));
          throw new Error(e.error || tx("failedToUpdateTier", { name: t.name }));
        }
        if ((await res.json().catch(() => null))?.sentForReview) sentForReview = true;
      }

      // Reset dirty baselines once all writes succeed so subsequent
      // Save clicks don't redundantly POST the same rows.
      if (memberPricingResets.length > 0) {
        setMemberPricingByTier((prev) => {
          const next = new Map(prev);
          for (const [tierId, rows] of memberPricingResets) {
            next.set(tierId, { loading: false, error: null, rows });
          }
          return next;
        });
      }

      // Persist donation sidecar config (separate API call — independent of tiers).
      // PUT receives null when disabled so the backend clears server state.
      if (donationDirty) {
        const donationBody = buildDonationBody(donation, drafts[0]?.currency || "EUR");
        const res = await fetch(`${apiBaseUrl}/api/communities/${communityTag}/events/${event.id}/donations`, {
          method: "PUT",
          headers: jsonHeaders(),
          body: JSON.stringify(donationBody),
        });
        if (!res.ok) {
          const e = await res.json().catch(() => ({}));
          throw new Error(describeSaveError(e, tx("failedToSaveDonations"), isPersonalEvent));
        }
      }

      // Event capacity (T-422): its own endpoint, like donations; only when changed.
      if (eventCap && eventCapDirty) {
        const res = await fetch(`${apiBaseUrl}/api/communities/${communityTag}/events/${event.id}/capacity`, {
          method: "PUT",
          headers: jsonHeaders(),
          body: JSON.stringify({ eventCapacity: eventCap.value.trim() === "" ? null : Number(eventCap.value) }),
        });
        if (!res.ok) {
          const e = await res.json().catch(() => ({}));
          throw new Error(describeSaveError(e, tx("failedToSaveEventCapacity"), isPersonalEvent));
        }
        setEventCapDirty(false);
      }

      if (!opts.suppressFinalToast) showToast(sentForReview ? tx("pricingUpdatedSentForReview") : tx("pricingUpdated"));
      onSavedPending = true;
      }
    } catch (e: any) {
      // When the caller is the confirm modal it wants the exception so it
      // can switch into its error state. The plain Save button path catches
      // it here and surfaces a toast — same behavior as before.
      const msg = e?.message || tx("failedToSave");
      // The confirm-modal caller wants the exception so it can switch into
      // its own error state; it renders the message itself, so setting ours
      // too would double-report.
      if (opts.suppressFinalToast) {
        throw e;
      }
      setSaveError(msg);
      showToast(msg);
    }
    finally { setSaving(false); }
    // onSaved() fires AFTER the finally cleanup so the parent's
    // unmount-the-modal reaction doesn't strand setSaving(false) on a
    // dead component. The toast already fired inside the try block
    // (before this point) so it reaches the toast host while the modal
    // is still mounted.
    if (onSavedPending) onSaved();
  }

  const isEmpty = drafts.every(t => t.deleted) || (drafts.length === 1 && !drafts[0].id && !drafts[0].price);

  // Active draft for Level 2 / 3 takeover views. Keyed by tier.localId
  // (NOT tier.id) so brand-new unsaved tiers (no backend id yet) work
  // the same way as saved ones.
  const activeDraft = activeTier
    ? drafts.find(d => d.localId === activeTier && !d.deleted)
    : null;
  // The map key for the active draft's member pricing (localId in draftMode,
  // server id on manage). undefined for an unsaved tier on the manage page —
  // which is what keeps the Members step's "Save tier first" placeholder there.
  const activeMpKey = activeDraft ? mpKey(activeDraft) : undefined;

  // Adapter for the active tier's index — passed to onUpdate / onRemove
  // / onDuplicate at Levels 2 + 3. Looked up at click-time so a stale
  // index (e.g. after reorder) doesn't pin to the wrong draft.
  function activeIdx(): number | null {
    if (!activeDraft) return null;
    const idx = drafts.findIndex(d => d.localId === activeDraft.localId);
    return idx >= 0 ? idx : null;
  }

  // ─── The event's own form (T-421) ──────────────────────────────────
  // Where the builder returns to: the ticket it was opened from (its
  // "Questions" row while it asks the event's form), else the list.
  const [eventFormFrom, setEventFormFrom] = useState<string | null>(null);
  function openEventFormView(fromTier: string | null) {
    setEventFormFrom(fromTier);
    setActiveStep(null);
    setActiveTier(null);
    setEventFormView(true);
  }
  function closeEventFormView() {
    setEventFormView(false);
    if (openEventForm) { onClose(); return; }
    if (eventFormFrom) setActiveTier(eventFormFrom);
    setEventFormFrom(null);
  }
  /** The event's form changed: tickets that ask it now ask the new one. */
  function onEventFormChange(next: SignupForm | null) {
    const form = nonEmptyForm(next);
    setEventForm(form);
    if (!draftMode) {
      setDrafts((ds) => ds.map((d) => (d.id && tierFormMode(d) === "event"
        ? { ...d, hasForm: !!form, formFieldCount: form?.fields.length ?? 0, savedForm: form }
        : d)));
    }
  }
  /**
   * "This ticket asks": the event's form, or one of its own (which starts as
   * a copy of the event's). While creating it is staged; on a saved ticket it
   * is written at once, like the form builder's own edits.
   */
  async function chooseFormMode(localId: string, mode: "event" | "own") {
    const d = drafts.find((x) => x.localId === localId);
    if (!d || tierFormMode(d) === mode) return;
    const copy = eventForm ? { fields: eventForm.fields.map((f) => ({ ...f })), stepLabels: eventForm.stepLabels ?? [] } : null;
    const patch = (p: Partial<DraftTier>) => setDrafts((ds) => ds.map((x) => (x.localId === localId ? { ...x, ...p } : x)));
    if (draftMode || !d.id) {
      patch(mode === "own"
        ? { formMode: "own", draftForm: d.draftForm?.fields?.length ? d.draftForm : copy }
        : { formMode: "event" });
      return;
    }
    try {
      const res = mode === "event"
        ? await fetch(`${apiBaseUrl}/api/communities/${communityTag}/tiers/${d.id}/form/follow-event`, { method: "PUT", headers: jsonHeaders() })
        : copy
          ? await fetch(`${apiBaseUrl}/api/communities/${communityTag}/tiers/${d.id}/form`, { method: "PUT", headers: jsonHeaders(), body: JSON.stringify(copy) })
          : null;
      if (res && !res.ok) throw new Error(String(res.status));
      patch(mode === "event"
        ? { formMode: "event", hasForm: !!eventForm, formFieldCount: eventForm?.fields.length ?? 0, savedForm: eventForm }
        : { formMode: "own", hasForm: !!copy, formFieldCount: copy?.fields.length ?? 0, savedForm: copy });
    } catch {
      showToast(tx("formModeFailed"));
    }
  }
  const coverage = eventFormCoverage(visible, tierFormMode);

  // ─── Header model — ONE title + ONE subtitle per level, plus a
  // breadcrumb trail so the user always knows where they are and can hop
  // back. Previously each surface rendered its own heading (modal title +
  // step eyebrow + step h3 = three titles stacked); now the modal owns
  // the single source of truth and the steps render body-only.
  //
  //   L1 (tier list): no breadcrumb · title "Pricing tiers" / "Edit
  //                   pricing" / "Add pricing" · descriptive subtitle.
  //   L2 (tier hub):  breadcrumb [Pricing tiers] · title = tier name ·
  //                   subtitle "Choose what to configure".
  //   L3 (step):      breadcrumb [Pricing tiers › {tier}] · title =
  //                   STEP_TITLES[step] · subtitle = STEP_SUBTITLES[step].
  const tierName = activeDraft?.name?.trim() || tx("untitledTier");
  const title = eventFormView
    ? tx("eventFormTitle")
    : activeDraft && activeStep
      ? tx(`stepTitle_${activeStep}`)
      : activeDraft
        ? tierName
        : isEmpty
          ? tx("addPricing")
          : visible.length === 1
            ? tx("editPricing")
            : tx("pricingTiers");
  const subtitle = eventFormView
    ? tx("eventFormSubtitle")
    : activeDraft && activeStep
      ? tx(`stepSubtitle_${activeStep}`)
      : activeDraft
        ? tx("tierSubtitle")
        : tx("listSubtitle");

  // Breadcrumb segments — each is clickable except the last (current
  // level). L1 has none. Clicking a crumb pops navigation back to it.
  const crumbs: Array<{ label: string; onClick?: () => void }> = [];
  if (eventFormView && !openEventForm) {
    const from = eventFormFrom ? drafts.find((d) => d.localId === eventFormFrom) : null;
    crumbs.push({ label: from ? (from.name.trim() || tx("untitledTier")) : tx("pricingTiers"), onClick: closeEventFormView });
  }
  if (activeDraft) {
    // When opened directly on a tier (list lives in the form), the tier edit
    // screen is the root — no "Pricing tiers" crumb. From a sub-step, the only
    // crumb is the tier name (back to the edit screen).
    if (!openedDirect) {
      crumbs.push({
        label: tx("pricingTiers"),
        onClick: () => {
          setActiveStep(null);
          setActiveTier(null);
        },
      });
    }
    if (activeStep) {
      crumbs.push({ label: tierName, onClick: () => setActiveStep(null) });
    }
  }

  // The v2 creation wizard's ticket editor is the "Edit ticket" board: its own
  // header (badge, title, line) and footer (Duplicate, Delete, Save) in the
  // shared Playful shell, instead of the modal's breadcrumb header + button row.
  const v2 = useV2Window();
  const v2Edit = v2 && !!activeDraft && !activeStep && !eventFormView;
  const v2Form = v2 && eventFormView;
  const v2Shell = v2Edit || v2Form;
  // T-457: Delete says why it cannot run (disabled + reason) and otherwise
  // asks in the footer first. The question belongs to one ticket, so it is
  // dropped whenever the editor moves to another ticket or step.
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const deleteReasonId = useId();
  useEffect(() => { setConfirmingDelete(false); }, [activeTier, activeStep, eventFormView]);
  const deleteReason = deleteBlockReason(activeDraft, visible.length);
  const deleteActiveTier = () => {
    setConfirmingDelete(false);
    if (!activeDraft || deleteReason) return;
    const idx = activeIdx();
    if (idx != null) { removeTier(idx); setActiveTier(null); }
  };
  const deleteQuestion = activeDraft && confirmingDelete ? (
    <DeleteTicketConfirm
      name={activeDraft.name.trim() || tx("untitledTier")}
      onCancel={() => setConfirmingDelete(false)}
      onConfirm={deleteActiveTier}
    />
  ) : null;
  const duplicateActiveTier = () => {
    const idx = activeIdx();
    if (idx != null) duplicateTier(idx);
  };
  const v2Footer = deleteQuestion ? (
    <div className="flex items-center gap-2">{deleteQuestion}</div>
  ) : (
    // Every footer button sits on the right; the reason Delete is off reads
    // on its own line above them, never squeezed in between.
    <div>
      <DeleteTicketReason id={deleteReasonId} reason={deleteReason} />
      <div className="flex flex-wrap items-center justify-end gap-1">
        <DeleteTicketButton v2 reason={deleteReason} reasonId={deleteReasonId} onAsk={() => setConfirmingDelete(true)} />
        {activeDraft?.id && (
          <button type="button" className="cw2-gbtn" onClick={duplicateActiveTier}><Copy size={16} />{tx("duplicate")}</button>
        )}
        <button type="button" className="cw2-pribtn" onClick={onSaveClicked} disabled={saving || loading || memberPricingPending}>
          {saving ? tx("saving") : tx("save")}
        </button>
      </div>
    </div>
  );
  const Shell = v2Shell ? SharedModalShell : ModalShell;
  const formFooter = (
    <div>
      <p className="m-0 mb-2.5 text-right text-xs text-zinc-500">{tx("v2FormFoot")}</p>
      <div className="flex items-center justify-end gap-2">
      {!openEventForm && (
        <button type="button" className="cw2-gbtn" onClick={closeEventFormView}>{tx("back")}</button>
      )}
      <button type="button" className="cw2-pribtn" onClick={onSaveClicked} disabled={saving || loading || memberPricingPending}>
        {saving ? tx("saving") : tx("save")}
      </button>
      </div>
    </div>
  );
  const shellProps = v2Form
    ? { title: tx("eventFormTitle"), subtitle: tx("eventFormSubtitle"), icon: <ClipboardList size={26} />, footer: formFooter, maxHeight: "90vh" }
    : v2Edit
    ? { title: tx("v2EditTicket"), subtitle: tx("v2EditTicketSub"), icon: <Ticket size={26} />, footer: v2Footer, maxHeight: "90vh" }
    : {};

  return (
    <>
    {/* Fixed WIDTH (w-[600px]); height VARIES with each step's content.
        The column caps at 78vh and the body scrolls past that, with the
        header + footer pinned (shrink-0) so the footer stays visible even
        when the body overflows. */}
    <Shell onClose={onClose} width="w-full sm:w-[600px]" {...shellProps}>
      <MemberPricingScopeContext.Provider value={memberPricingScope}>
      <ItemMemberPricingContext.Provider value={itemPricingForTiers}>
      <FooterSlotContext.Provider value={footerSlot}>
      <PendingCommitContext.Provider value={registerPendingCommit}>
      <div className="relative flex flex-col max-h-[78vh]">
      {/* Circular close — muted bg, top-right of the modal. */}
      {!v2Shell && <button
        type="button"
        onClick={onClose}
        aria-label={tx("close")}
        className="absolute -top-1 -right-1 z-10 flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer"
        style={{ color: "color-mix(in srgb, var(--text-color, #18181b) 55%, transparent)", background: "color-mix(in srgb, var(--text-color, #18181b) 6%, transparent)" }}
      >
        <X className="h-4 w-4" />
      </button>}
      {/* ─── Header ─── ONE breadcrumb + ONE title + ONE subtitle. */}
      {!v2Shell && <div className="shrink-0 mb-4 pr-9">
        {crumbs.length > 0 && (
          <nav className="flex items-center flex-wrap gap-1 mb-1.5 text-[12px]" aria-label={tx("breadcrumb")}>
            {crumbs.map((c, i) => (
              <span key={i} className="flex items-center gap-1">
                {i > 0 && <span className="text-zinc-300" aria-hidden>›</span>}
                <button
                  type="button"
                  onClick={c.onClick}
                  className="text-zinc-500 hover:text-zinc-900 hover:underline cursor-pointer transition-colors"
                >
                  {c.label}
                </button>
              </span>
            ))}
          </nav>
        )}
        {/* The window leads with its icon (refined look): the ticket being
            edited, the sign-up form, or the pricing list. */}
        <ModalHeading
          icon={eventFormView ? <ClipboardList /> : activeDraft ? <Ticket /> : <Wallet />}
          title={title}
          subtitle={subtitle || undefined}
        />
      </div>}

      {/* Body — the sole flexible region; scrolls when a level's content
          is taller than the fixed column.
          · `emui-modal-scroll` hides the scrollbar (rule in ui/modal-shell).
          · `px-2 -mx-2` insets the content by 8px while pulling the box back
            out by the same 8px, so the body's content stays aligned with the
            header/footer above and below it, yet the overflow-x-hidden clip
            edge now sits 8px OUTSIDE the cards. Without it the Advanced /
            Availability cards' outset `ring-1` (drawn 1px beyond the box) was
            clipped flush against the left/right clip boundary. The extra 8px
            lives inside the shared shell's px-6, so nothing overflows. */}
      <div className="emui-modal-scroll flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-2 -mx-2">
      {/* Cross-fade between levels/steps. Keyed on the current view so
          each navigation re-mounts and animates in (see StepFade). */}
      <StepFade stepKey={`${eventFormView ? "event-form" : activeTier ?? "list"}:${activeStep ?? "hub"}:${loading ? "loading" : "ready"}`}>
      {loading ? (
        <div className="py-12 text-center text-[13px] text-zinc-400">{tx("loading")}</div>
      ) : eventFormView ? (
        // The event's own form (T-421): its builder, with who asks it.
        <EventFormView
          form={eventForm}
          following={coverage.following}
          own={coverage.own}
          communityTag={communityTag}
          showToast={showToast}
          draftMode={!!draftMode}
          formUrl={sharedFormUrl}
          onChange={onEventFormChange}
        />
      ) : activeDraft && activeStep ? (
        // Level 3: step takeover. Hides everything else — siblings,
        // Add Tier, Donations are all gone. Footer Back returns to L2.
        <StepView
          t={activeDraft}
          step={activeStep}
          communityTag={communityTag}
          onUpdate={(patch) => {
            const idx = activeIdx();
            if (idx != null) updateDraft(idx, patch);
          }}
          draftMode={!!draftMode}
          showMemberPricing={!!showMemberPricing}
          memberPricingState={activeMpKey ? memberPricingByTier.get(activeMpKey) : undefined}
          onMemberPricingRowChange={
            activeMpKey
              ? (idx, patch) => updateMemberPricingRow(activeMpKey, idx, patch)
              : undefined
          }
          showToast={showToast}
          vatOptions={draftMode ? null : vatOptions}
        />
      ) : activeDraft ? (
        // Level 2: per-tier EDIT screen — name/description/pricing inline, the
        // rest as Advanced rows that drill into a sub-step (Level 3).
        <TierEditView
          t={activeDraft}
          onUpdate={(patch) => {
            const idx = activeIdx();
            if (idx != null) updateDraft(idx, patch);
          }}
          onEnterStep={(step) => setActiveStep(step)}
          communityTag={communityTag}
          showMemberPricing={!!showMemberPricing}
          memberPricingState={activeMpKey ? memberPricingByTier.get(activeMpKey) : undefined}
          onMemberPricingRowChange={
            activeMpKey
              ? (idx, patch) => updateMemberPricingRow(activeMpKey, idx, patch)
              : undefined
          }
          showToast={showToast}
          vatOptions={draftMode ? null : vatOptions}
          onTogglePublish={() => {
            const idx = activeIdx();
            if (idx != null) togglePublish(idx);
          }}
          publishToggling={publishToggling}
          draftMode={draftMode}
          sharedRoom={sharedRoom}
          /* T-421: what this ticket asks. Not on a ticket the manage page has
             not saved yet: it asks the event's form once it exists. */
          eventForm={eventFormOn && (draftMode || activeDraft.id) ? {
            form: eventForm,
            mode: tierFormMode(activeDraft),
            onChooseMode: (mode) => { void chooseFormMode(activeDraft.localId, mode); },
            onOpenEventForm: () => openEventFormView(activeDraft.localId),
          } : null}
          waveSiblings={drafts
            .filter((d) => d.id && !d.deleted && d.localId !== activeDraft.localId)
            .map((d) => ({ id: d.id as string, name: d.name, capacity: d.capacity }))}
        />
      ) : (
        // Level 1: default tier list. Add tier + Donations + Save.
        // Scroll is owned by the outer ModalShell (shared shell sets
        // overflow-y-auto + a fixed max-height).
        <div className="space-y-3">
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={visible.map(t => t.localId)} strategy={verticalListSortingStrategy}>
              {visible.map(t => (
                <SortableTierRow
                  key={t.localId}
                  t={t}
                  onSelect={() => setActiveTier(t.localId)}
                />
              ))}
            </SortableContext>
          </DndContext>

          {/* Add tier — appends a draft AND auto-navigates into its
              hub view, matching the user's intent of "create + edit". */}
          <button
            onClick={() => {
              addTier();
              // After addTier updates drafts, the new tier sits at the
              // end. Use a microtask to read the next-state localId.
              setTimeout(() => {
                setDrafts(curr => {
                  const last = curr[curr.length - 1];
                  if (last) setActiveTier(last.localId);
                  return curr;
                });
              }, 0);
            }}
            className="w-full flex items-center justify-center gap-1.5 py-3 text-[12px] font-medium text-zinc-500 border border-dashed border-zinc-300 rounded-xl hover:border-zinc-400 hover:text-zinc-700 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> {tx("addTier")}
          </button>

          {/* Whole-listing divider — separates the per-tier rows above from
              the event-level Donations below. Without this label the donations
              card reads as "just another tier" and hosts drilling into a tier
              conclude the feature is gone (it isn't — donations is event-wide,
              so it only lives here on the list, never inside a tier editor). */}
          <div className="flex items-center gap-2 pt-2">
            <div className="h-px flex-1 bg-zinc-100" />
            <span className="text-[12.5px] font-medium text-zinc-400">{tx("wholeListing")}</span>
            <div className="h-px flex-1 bg-zinc-100" />
          </div>

          {/* The event's own sign-up form (T-421): asked by every ticket that
              has none of its own. Event-wide, so it lives here. */}
          {eventFormOn && (
            <EventFormRow form={eventForm} ownNames={coverage.own} onOpen={() => openEventFormView(null)} />
          )}

          {/* Event capacity (T-422): the places all tickets share. Event-wide,
              so it lives here with Donations, never inside a tier. */}
          {eventCap && (!draftMode || initialDraftEventCapacity !== undefined) && (
            <div className="rounded-2xl border border-zinc-200 bg-white px-4 py-4">
              <EventCapacitySection
                value={eventCap.value}
                onChange={(next) => {
                  setEventCap((c) => (c ? { ...c, value: next } : c));
                  setEventCapDirty(true);
                  // No contradictions (approved 28 Nov): lowering the event's
                  // places below a ticket's own limit lowers that ticket to match.
                  const n = parseInt(next, 10);
                  if (Number.isFinite(n) && n > 0) {
                    setDrafts((ds) => ds.map((d) => {
                      const own = parseInt(d.capacity, 10);
                      return d.capacity.trim() !== "" && Number.isFinite(own) && own > n ? { ...d, capacity: String(n) } : d;
                    }));
                  }
                }}
                taken={eventCap.taken}
                ticketCapacities={visible.map((d) => (d.capacity.trim() === "" ? null : parseInt(d.capacity, 10)))}
              />
            </div>
          )}

          {/* Donations sidecar — independent of tiers. Saved via PUT /donations
              alongside tier writes when changed. */}
          {/* DonationsSection is bare (the create wizard renders it inside a
              modal via DonationsField), so wrap it in a card for this inline
              manage list. */}
          <div className="rounded-2xl border border-zinc-200 bg-white px-4 py-4">
            <DonationsSection
              donation={donation}
              onUpdate={updateDonation}
              defaultCurrency={drafts[0]?.currency || "EUR"}
            />
          </div>
        </div>
      )}
      </StepFade>
      </div>

      {/* ─── Footer ─── Modal-level navigation + Save.
          L1 (tier list):   [Cancel]                           [Save]
          L2 (per-tier hub): [Back] [Delete] [Duplicate]       [Save]
          L3 (step):        [Back]                             [Save]
          Save always commits everything regardless of level.
          Back / Cancel / Delete / Duplicate live here so the action
          surface stays predictable across levels — no inline pill-shaped
          affordances inside the body. */}
      {saveError && (
        <div
          role="alert"
          className="shrink-0 mt-4 rounded-lg bg-red-50 px-3 py-2 text-[12.5px] text-red-700 ring-1 ring-red-100"
        >
          {saveError}
        </div>
      )}
      {!v2Shell && deleteQuestion && (
        <div className="shrink-0 flex items-center gap-2 mt-4 pt-4 border-t border-zinc-100">{deleteQuestion}</div>
      )}
      {/* Every footer button is right-aligned (Delete, Duplicate, Cancel,
          Save); the reason a disabled Delete can't run reads on its own line
          above them, so the row never crams text between buttons. */}
      {!v2Shell && !deleteQuestion && <div className="shrink-0 mt-4 pt-4 border-t border-zinc-100">
        {activeDraft && !eventFormView && !activeStep && <DeleteTicketReason id={deleteReasonId} reason={deleteReason} />}
        <div className="flex flex-wrap items-center justify-end gap-2">
        {eventFormView || (activeDraft && activeStep) ? (
          // Drill-in sub-step (Sales window / Registration form): Back is
          // right-aligned beside Save (rendered below, after the slot), so the
          // left stays clear for the form builder's "+ Question" action.
          null
        ) : activeDraft ? (
          <>
            {/* Delete is ALWAYS shown (no hiding features without
                explanation). When it can't run it is disabled and its reason
                reads above the buttons (T-457): a ticket with sales, or the
                last ticket. */}
            <DeleteTicketButton v2={false} reason={deleteReason} reasonId={deleteReasonId} onAsk={() => setConfirmingDelete(true)} />
            {activeDraft.id && (
              <button
                type="button"
                onClick={() => {
                  const idx = activeIdx();
                  if (idx != null) duplicateTier(idx);
                }}
                className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}
              >
                {tx("duplicate")}
              </button>
            )}
            <button
              type="button"
              onClick={() => (openedDirect ? onClose() : setActiveTier(null))}
              className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}
            >
              {openedDirect ? tx("cancel") : tx("back")}
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onClose}
            className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}
          >
            {tx("cancel")}
          </button>
        )}
        {/* Per-step action slot. Steps with their own primary actions
            (e.g. the form builder's "+ Question" / "+ Page break") portal
            their buttons in here so the footer is the modal's single
            action bar. `contents` → buttons sit directly in this flex row,
            left of Save. Empty (zero-width) for steps that don't use it. */}
        <div ref={setFooterSlot} className="contents" />
        {/* Drill-in sub-step: Back sits right, beside Save, with a muted bg
            (a secondary action) rather than a left-aligned ghost button. */}
        {eventFormView && (
          <button
            type="button"
            onClick={closeEventFormView}
            className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}
          >
            {tx("back")}
          </button>
        )}
        {!eventFormView && activeDraft && activeStep && (
          <button
            type="button"
            onClick={() => setActiveStep(null)}
            className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}
          >
            {tx("back")}
          </button>
        )}
        {/* The Publish switch used to sit here, left of Save, as a bare
            control with nothing saying what it did. It now lives in the L2
            "Availability" section with an explanation — see TierEditView. */}
        {/* Save shows at every level now — L2 is a real edit screen (name,
            description, pricing inline), so it commits from here too. Save
            always commits the whole modal. */}
        <button
          type="button"
          onClick={onSaveClicked}
          disabled={saving || loading || memberPricingPending}
          title={memberPricingPending ? tx("loadingMemberPricing") : undefined}
          className={MODAL_BUTTON_PRIMARY} style={MODAL_BUTTON_PRIMARY_STYLE}
        >
          {saving ? tx("saving") : tx("save")}
        </button>
        </div>
      </div>}
      </div>
      </PendingCommitContext.Provider>
      </FooterSlotContext.Provider>
      </ItemMemberPricingContext.Provider>
      </MemberPricingScopeContext.Provider>
    </Shell>

    {/* ─── Notify-attendees confirmation ─────────────────────────
        Shown when an existing tier's name or price changed. Mirrors the
        three-button prompt in EditEventDrawer so hosts get the same UX
        across event-edit and tier-edit.

        Portaled to document.body because the consuming surface (e.g.
        cobuntu-admin's event detail page) wraps content in a
        transformed container (ViewTransition uses translate-y for the
        crossfade). A non-`none` transform creates a containing block
        for `position: fixed` descendants, so without the portal this
        modal positions relative to the wrapper — and if the user is
        scrolled down, appears off-screen above the viewport. Reported
        by PBN (2026-05-19): "Save button does nothing on price." It
        was firing the prompt, but the prompt was invisible. */}
    {confirmState !== "hidden" && typeof document !== "undefined" && createPortal(
      <div className="fixed inset-0 z-[120] bg-black/30 flex items-center justify-center">
        <div className="bg-white rounded-xl shadow-xl w-[calc(100vw-2rem)] md:w-[400px] p-6">
          {confirmState === "options" && (<>
            <ModalHeading icon={<BellRing />} title={tx("confirmTitle")} className="mb-3" />
            <p className="text-[13px] text-zinc-500 mb-4">{tx("confirmBody")}</p>
            <div className="flex flex-col gap-3">
              <button onClick={() => handleConfirmNotify(true)} className="w-full px-4 py-3 text-[13px] font-medium bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 cursor-pointer">{tx("confirmNotify")}</button>
              <button onClick={() => handleConfirmNotify(false)} className="w-full px-4 py-3 text-[13px] font-medium border border-zinc-200 text-zinc-700 rounded-lg hover:bg-zinc-50 cursor-pointer">{tx("confirmNoNotify")}</button>
              <button onClick={() => setConfirmState("hidden")} className="w-full px-4 py-3 text-[13px] text-zinc-500 rounded-lg hover:bg-zinc-50 cursor-pointer">{tx("confirmCancel")}</button>
            </div>
          </>)}
          {confirmState === "loading" && (<div className="py-8 flex flex-col items-center gap-3"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-zinc-400 animate-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg><p className="text-sm text-zinc-500">{tx("updating")}</p></div>)}
          {confirmState === "success" && (<div className="py-8 flex flex-col items-center gap-3"><div className="h-16 w-16 rounded-full bg-black/[.06] text-emerald-600 flex items-center justify-center"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-emerald-500"><polyline points="20 6 9 17 4 12"/></svg></div><h3 className="text-[15px] font-semibold text-zinc-900">{tx("updatedTitle")}</h3><p className="text-sm text-zinc-500">{tx("updatedBody")}</p></div>)}
          {confirmState === "error" && (<div className="py-8 flex flex-col items-center gap-3"><div className="h-16 w-16 rounded-full bg-black/[.06] text-red-600 flex items-center justify-center"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-red-500"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></div><h3 className="text-[15px] font-semibold text-zinc-900">{tx("updateFailed")}</h3><p className="text-sm text-zinc-500">{confirmError}</p></div>)}
        </div>
      </div>,
      document.body,
    )}
    </>
  );
}

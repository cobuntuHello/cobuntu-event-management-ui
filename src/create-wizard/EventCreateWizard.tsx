"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import {
  resolveSubmitActions,
  type SubmitAction,
  resolveCreateSteps, isFinalStep, nextStep, previousStep, clampStep, stepHeaderKeys, resumeStep,
  type CreateStepId,
  CreateStepRail, StepPane, WizardButton,
  CreatedModal,
  resolveCreateOutcome, type CreateOutcome,
  ListingAccessStep,
  fromTierAccessValue, PackagePicker, type TierAccessValue,
  PortalContainerProvider, memberFeeFor,
  resolveCreateStepsV2, previousStepV2, createStepOf, stepCounterV2, type CreateStepV2,
  CreatedStep, LiveStep, WaitingStep, RequestSentStep, PackageStep, canRequest, StepProgressV2, StepTitleV2,
  useSharedT,
  ListingCover,
  coverFromEvent,
  type CoverEvent,
} from "@cobuntu/management-ui-shared";
import { Calendar, Check, History, Send, Store, Ticket, Users } from "lucide-react";
import { EventForm, type EventFormData } from "../components/EventForm";
import { EventManagementConfigProvider, useEventManagementConfig } from "../config";
import { platformClient } from "../client/eventManageClient";
import { saveItemMemberPricing, type ItemMemberPrice } from "../components/itemMemberPricing";
import { forgetStripeStatus } from "../components/stripe-status";
import { draftTiersToCreatePayload, donationDraftToPayload } from "../components/PriceEditModal/helpers";
import { LISTING_NAME_MAX, listingNameTooLong } from "../lib/listingNameLimit";
import type { CategoryOption } from "../components/CategoryPickerRow";
import { WizardCopyProvider, useEventT, useWizardT } from "./i18n";
import { daysWithoutAnHour } from "../shared/eventDay";
import { WizardNavProvider, DefaultLink, browserNavigate } from "./navigation";
import { useAutosaveDraft } from "./useAutosaveDraft";
import { eventDraftToForm, draftOwnership } from "./draftResume";
import { serializeDraftForm, readDraftForm } from "./draftForm";
import { communityCannotTakeCommission } from "./communityCommissionGate";
import { ResumeDraftStep } from "./ResumeDraftStep";
import { OwnershipToggle } from "./OwnershipToggle";
import { FirstTimeCreatorModal } from "./FirstTimeCreatorModal";
import { FormErrorBanner, FormNoticeBanner } from "./banners";
import { Breadcrumb, HowItWorksButton } from "./chrome";
import { CLEAN_LOOK_CSS } from "./cleanLook";
import { THEME_ADAPTER_CSS, THEMED_PORTAL_CSS, THEMED_ROOT_CSS } from "./theme";
import type {
  EventCreateWizardProps,
  EventCreateWizardTheme,
  EventDraftRow,
  EventDraftSummary,
  EventFeePackage,
  EventWizardTier,
  ItemPricesNotSavedReason,
} from "./types";

/**
 * The member "host an event" wizard, as a component any host can render.
 *
 * Lifted from the community app's /events/new (CreateEventClient.tsx) with its
 * markup and classes UNCHANGED, so the app renders pixel-identically and an
 * embedding site gets the same flow. What changed is only what it is plugged
 * into: the network is `transport`, links and navigation are `navigation`,
 * words are `copy`. See types.ts and the plan doc
 * (cobuntu-backend-monorepo docs/features/embed-event-wizard.md).
 *
 * The flow, unchanged:
 *   - steps are DERIVED (resolveCreateSteps): a member gets details, pricing,
 *     policies and the arrangement; a leader (EVENTS_MANAGE) first chooses who
 *     hosts it, and community ownership swaps the arrangement for access;
 *   - unfinished drafts are offered as a first step, autosave keeps the row
 *     current, and creating finishes THAT row rather than leaving an orphan;
 *   - the submit buttons come from resolveSubmitActions (the state the listing
 *     will LAND in, never the role), and the paid-tier gates check the member's
 *     own Stripe and whether the community can collect its commission;
 *   - host-defined `extraSteps` sit after the last Cobuntu step, before submit
 *     (or after a named step, with `extraStepsAfter`).
 *     Their answers go to `onDone`, never to Cobuntu.
 */
export function EventCreateWizard(props: EventCreateWizardProps) {
  const { transport, navigation, copy, theme, portal = "inline", googleMapsApiKey, api } = props;

  /*
   * Resuming in place, for hosts without their own ?draft= route. The app
   * passes onResumeDraft and navigates, so this stays null there and the
   * draft comes in through props exactly as before.
   */
  const [localResume, setLocalResume] = useState<{ id: string; step: string | null } | null>(null);
  const draftId = localResume?.id ?? props.draftId ?? null;
  const draftStepFromUrl = localResume ? localResume.step : props.draftStepFromUrl ?? null;

  // EVENTS_MANAGE: from the host when it knows, else asked once.
  const [askedPermission, setAskedPermission] = useState<boolean | undefined>(undefined);
  const knowsPermission = props.canCreateForCommunity !== undefined;
  useEffect(() => {
    if (knowsPermission) return;
    let cancelled = false;
    transport.permissions()
      .then((p) => { if (!cancelled) setAskedPermission(!!p?.eventsCreate); })
      .catch(() => { if (!cancelled) setAskedPermission(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [knowsPermission]);
  const isLeader = props.canCreateForCommunity ?? askedPermission ?? false;

  /*
   * Drafts: from the host when it resolved them before render (the app, on the
   * server), else listed here. Either way the wizard waits for the answer before
   * deciding its first step: showing the form and then swapping in the Continue
   * step is the exact flicker the server-resolved list was introduced to end.
   */
  const knowsDrafts = props.initialDrafts !== undefined;
  const [listedDrafts, setListedDrafts] = useState<EventDraftSummary[] | null>(null);
  useEffect(() => {
    if (knowsDrafts || draftId) return;
    let cancelled = false;
    transport.listDrafts()
      .then((list) => { if (!cancelled) setListedDrafts(Array.isArray(list) ? list : []); })
      .catch(() => { if (!cancelled) setListedDrafts([]); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [knowsDrafts, draftId]);
  const drafts = props.initialDrafts ?? listedDrafts;
  const ready = (draftId || drafts !== null) && (knowsPermission || askedPermission !== undefined);

  const nav = useMemo(() => ({
    renderLink: navigation.renderLink ?? ((p) => <DefaultLink {...p} />),
    navigate: navigation.navigate ?? browserNavigate,
  }), [navigation.renderLink, navigation.navigate]);

  // Inline portals: modals mount inside the wizard root, so the scoped
  // stylesheet and a host theme reach them. The app keeps document.body.
  const [portalRoot, setPortalRoot] = useState<HTMLDivElement | null>(null);
  const themed = !!theme;
  // The app mounts its windows on <body>, outside this root, so the clean look
  // is also switched on there for as long as the wizard is mounted.
  useEffect(() => {
    document.body.classList.add("cw2-clean");
    return () => document.body.classList.remove("cw2-clean");
  }, []);

  const body = ready ? (
    <WizardInner
      {...props}
      key={localResume?.id ?? "props"}
      draftId={draftId}
      draftStepFromUrl={draftStepFromUrl}
      isLeader={isLeader}
      drafts={drafts ?? []}
      onLocalResume={(d) => setLocalResume({ id: d.id, step: d.draftStep })}
    />
  ) : null;

  return (
    <div className={(themed ? "cbt-event-wizard cbt-event-wizard--themed" : "cbt-event-wizard") + " cw2-clean"} style={themeVars(theme)}>
      <style dangerouslySetInnerHTML={{ __html: CLEAN_LOOK_CSS }} />
      {themed && <style dangerouslySetInnerHTML={{ __html: THEMED_ROOT_CSS + THEMED_PORTAL_CSS }} />}
      <WizardCopyProvider copy={copy}>
        <WizardNavProvider value={nav}>
          <EventManagementConfigProvider
            value={{
              /*
               * The shared form's own calls go through the transport: tag
               * search, tag create and the paid-tier Stripe check. The empty
               * base URL and headers are what the app always passed
               * (same-origin, cookie session) and only matter to code paths
               * that do not run on create. A host on another origin passes
               * `api` so the member-pricing reads reach its API (see the prop).
               */
              apiBaseUrl: api?.baseUrl ?? "",
              authHeaders: api ? () => api.authHeaders() : () => ({}),
              // Paid member events pay out to the MEMBER's own Connect account.
              stripeStatus: () => transport.stripeStatus(),
              stripeConnectUrl: () => navigation.hrefs.connectStripe,
              stripeConnectNewTab: navigation.connectStripeInNewTab,
              searchTags: (q) => transport.searchTags(q),
              createTag: (name) => transport.createTag(name),
              // Event images (EventImagesEditor): uploaded through the
              // transport when it can, under the community's rules. `null`,
              // not undefined, when it cannot: the default same-origin route
              // does not exist on an Embed site, so the wizard keeps the
              // single inline cover there instead.
              uploadEventImage: transport.uploadEventImage
                ? (image, opts) => transport.uploadEventImage!(image, opts)
                : null,
              eventImageRules: props.community.eventImageRules ?? null,
              // The frame for those images; unset = square, as always.
              eventImageAspect: props.community.eventImageAspect,
              navigate: (path) => nav.navigate(path),
              googleMapsApiKey,
            }}
          >
            {portal === "inline" ? (
              <PortalContainerProvider container={portalRoot}>{body}</PortalContainerProvider>
            ) : body}
          </EventManagementConfigProvider>
        </WizardNavProvider>
      </WizardCopyProvider>
      {portal === "inline" && (
        <div ref={setPortalRoot} className={themed ? "cbt-wizard-portal themed-event-form" : "cbt-wizard-portal"} />
      )}
    </div>
  );
}

function themeVars(theme: EventCreateWizardTheme | undefined): CSSProperties | undefined {
  if (!theme) return undefined;
  const v: Record<string, string> = {};
  if (theme.textColor) v["--text-color"] = theme.textColor;
  if (theme.bgColor) v["--bg-color"] = theme.bgColor;
  if (theme.brandColor) v["--brand-color"] = theme.brandColor;
  if (theme.brandContrast) v["--brand-contrast"] = theme.brandContrast;
  if (theme.primaryButtonBg) v["--primary-btn-bg"] = theme.primaryButtonBg;
  if (theme.buttonRadius) v["--button-radius"] = theme.buttonRadius;
  if (theme.cardRadius) v["--card-radius"] = theme.cardRadius;
  if (theme.headingFont) v["--heading-font"] = theme.headingFont;
  if (theme.bodyFont) v["--body-font"] = theme.bodyFont;
  return v as CSSProperties;
}

type InnerProps = Omit<EventCreateWizardProps, "initialDrafts" | "canCreateForCommunity"> & {
  isLeader: boolean;
  drafts: EventDraftSummary[];
  onLocalResume: (d: { id: string; draftStep: string | null }) => void;
};

function WizardInner({
  community, viewer, transport, navigation, extraSteps = [], extraStepsAfter, hideArrangementStep, hideSteps, disableNextOnInvalidExtraStep, ownershipMode = "choice",
  eventWideRows = false, inlineTierPrice = false, presetPrices, quickTiers, ticketsLayout = "presets",
  isLeader: isLeaderHere, drafts: myDrafts, draftId, draftStepFromUrl,
  syncStepToUrl = true, onLocalResume, sellerPremium, flow = "v1", onItemPricesNotSaved,
}: InnerProps) {
  const { tag: communityTag, id: communityId, name: communityName, memberFeeModel, memberRequireApproval, platformFeeRate } = community;
  const hrefs = navigation.hrefs;
  const navigate = navigation.navigate ?? browserNavigate;
  const t = useWizardT("eventsUi.createEventClient");
  const sc = useSharedT("shared.managementUi.createV2");
  const { apiBaseUrl, authHeaders } = useEventManagementConfig();
  /*
   * ticketsLayout "sections" (v1 host apps): the pricing step is v2's tickets
   * step. Three things follow from that and are read below: the form is shown
   * page="tickets" on "commerce"; its capacity and sign-up form go with the
   * create (that step always offers them); and the member-price check holds
   * Next there, as it does on v2's tickets step.
   */
  const ticketsSections = flow !== "v2" && ticketsLayout === "sections";

  /*
   * The event's member prices (T-448) staged on the tickets step. The create
   * body has no field for them, so they are written to the event's own
   * member-pricing route once it exists. A host's own event may only be priced
   * for a community it is listed in, so for one that is not listed at create
   * (v2 asks for the listing on a later step) the write waits for that request.
   *
   * The event exists either way, but prices the host set must never vanish
   * without a word: a refused write, or a host's own event that leaves the
   * flow without its listing request, shows a notice and calls
   * onItemPricesNotSaved for the app. A refused write ("failed") points to the
   * event's Pricing tab; an unlisted event ("notListed") cannot use that tab
   * until it is listed, so its notice says to send the listing request first.
   */
  const pendingItemPrices = useRef<{ eventId: string; rows: ItemMemberPrice[] } | null>(null);
  // Why they were not saved, which picks the notice's copy; null while nothing is wrong.
  const [itemPricesNotSaved, setItemPricesNotSaved] = useState<ItemPricesNotSavedReason | null>(null);
  function reportItemPricesNotSaved(reason: ItemPricesNotSavedReason) {
    setItemPricesNotSaved(reason);
    try { onItemPricesNotSaved?.(reason); } catch { /* the app's callback never breaks the flow */ }
  }
  async function flushItemPrices() {
    const pending = pendingItemPrices.current;
    if (!pending || pending.rows.length === 0) return;
    pendingItemPrices.current = null;
    try {
      if (transport.saveItemMemberPricing) {
        await transport.saveItemMemberPricing(pending.eventId, pending.rows);
      } else {
        await saveItemMemberPricing(
          // The wizard always creates on Cobuntu itself, so it uses the platform routes.
          { client: platformClient({ apiBaseUrl, authHeaders }), communityTag, eventId: pending.eventId },
          [],
          pending.rows,
        );
      }
      setItemPricesNotSaved(null);
    } catch (e) {
      console.warn("[create event] member prices save failed", e);
      reportItemPricesNotSaved("failed");
    }
  }

  /*
   * Who is hosting. A leader chooses; a member has no choice to make (the
   * backend refuses community ownership for a non-leader whatever is sent).
   */
  const [ownership, setOwnership] = useState<"community" | "personal">("community");
  /*
   * communityOnly pins "community" even over a resumed personal draft: this
   * host reached the form only through their create role, and the backend
   * refuses them a personal event here, so offering it back would only fail
   * on submit.
   */
  const effectiveOwnership: "community" | "personal" =
    ownershipMode === "personalOnly" ? "personal"
      : ownershipMode === "communityOnly" && isLeaderHere ? "community"
        : (isLeaderHere ? ownership : "personal");
  const communityOnly = ownershipMode === "communityOnly" && isLeaderHere;

  /*
   * The arrangements this member may host under. Empty is never an error: the
   * community agrees terms per request, and the step says so.
   */
  const [packages, setPackages] = useState<EventFeePackage[]>([]);
  // What the viewer's tier is offered, read for the ownership card. Separate from
  // `packages` above: that one loads only once "personal" is chosen, but the card
  // has to show the commission BEFORE the leader picks it.
  const [cardPackages, setCardPackages] = useState<EventFeePackage[]>([]);
  const [packageId, setPackageId] = useState<string | null>(null);

  const [dismissedResume, setDismissedResume] = useState(false);
  const [discarded, setDiscarded] = useState<string[]>([]);
  // Skipped while resuming one: offering to reopen a draft from inside itself is a loop.
  const drafts = (draftId ? [] : myDrafts).filter((d) => !discarded.includes(d.id));
  const hasDrafts = !dismissedResume && drafts.length > 0;

  const baseSteps = resolveCreateSteps({ canChooseOwnership: isLeaderHere, ownership: effectiveOwnership, hasPackages: packages.length > 0, packageCount: packages.length, hasDrafts, withCommerceStep: true, withSettingsStep: true, withMembersStep: false });

  /* ── Host-defined steps, after the last Cobuntu step and before submit ── */
  const extraIds = extraSteps.map((s) => s.id);
  const extraLabels = useMemo(() => Object.fromEntries(extraSteps.map((s) => [s.id, s.label])), [extraSteps]);
  const [extraValues, setExtraValues] = useState<Record<string, unknown>>({});
  const [extraErrors, setExtraErrors] = useState<Record<string, boolean>>({});
  /*
   * The arrangement step, dropped when the host asks and it holds no choice.
   *
   * Gated on `packages.length > 1` rather than on the flag alone: the wizard
   * auto-selects a lone package, so removing the screen costs nothing, while
   * removing a real choice would leave `needsPackage` true and the submit
   * button permanently disabled. The step wins over the flag, every time.
   */
  const dropArrangement = hideArrangementStep && packages.length <= 1;
  // `hideSteps`: built-in steps the host leaves out (types.ts). Never "details".
  const placedSteps = (dropArrangement ? baseSteps.filter((s) => s !== "listing") : baseSteps)
    .filter((s) => s === "details" || !hideSteps?.includes(s));

  /*
   * Where each host step goes. A step naming its own `after` is placed there;
   * the rest travel together, after `extraStepsAfter` or at the very end.
   * "end" is the one value that is not a step id, and means after all of them.
   */
  const pinned = new Map<string, string[]>();
  const floating: string[] = [];
  for (const s of extraSteps) {
    if (!s.after) { floating.push(s.id); continue; }
    const at = s.after === "end" ? "end" : s.after;
    // An `after` naming a step this flow does not have would silently drop the
    // step, so it falls back to travelling with the block.
    if (at !== "end" && !placedSteps.includes(at as CreateStepId)) { floating.push(s.id); continue; }
    pinned.set(at, [...(pinned.get(at) ?? []), s.id]);
  }
  const anchor = extraStepsAfter ? placedSteps.indexOf(extraStepsAfter as CreateStepId) : -1;
  const flowSteps: CreateStepId[] = [];
  placedSteps.forEach((s, i) => {
    flowSteps.push(s);
    for (const id of pinned.get(s) ?? []) flowSteps.push(id as CreateStepId);
    if (i === anchor) for (const id of floating) flowSteps.push(id as CreateStepId);
  });
  if (anchor < 0) for (const id of floating) flowSteps.push(id as CreateStepId);
  /*
   * Creation wizard v2 (T-445): its own step list. Ownership (leaders) stays a
   * step; the event is created on the access step; then created -> package ->
   * sent, or live when the community owns it. No extra steps, no resume step
   * (drafts are a banner on details). Cast into the v1 id type the rest of
   * this component carries; `at` below compares the v2 ids as strings.
   */
  const v2 = flow === "v2";
  /*
   * `hideSteps: ["ownership"]` drops the step in v2, but only while the host
   * has pinned who owns the item (communityOnly / personalOnly): then the step
   * is one card with nothing to choose. The admin app is the case: everything
   * made there is the community's, so "Who is hosting this?" is a screen
   * without a question. With a real choice the step stays whatever this says,
   * because hiding it would create the item under a default nobody picked.
   */
  /*
   * A member (no EVENTS_MANAGE here) has nothing to pick, but in v2 still opens
   * on "Who is hosting this?" with the one "You" card: it says what hosting
   * here means (where the money lands, the commission, the review) before they
   * fill anything in. So the step is pinned to "personal" for them, like
   * personalOnly, and shown unless the host hides it.
   */
  const singlePersonal = ownershipMode === "personalOnly" || !isLeaderHere;
  const ownershipPinned = communityOnly || singlePersonal;
  const skipOwnershipStep = v2 && ownershipPinned && !!hideSteps?.includes("ownership");
  const showOwnershipStep = (v2 || isLeaderHere) && !skipOwnershipStep;
  const v2Steps = resolveCreateStepsV2({ kind: "event", canChooseOwnership: showOwnershipStep, ownership: effectiveOwnership, hasDrafts }) as unknown as CreateStepId[];
  const activeSteps = v2 ? v2Steps : flowSteps;
  /*
   * Where a fresh wizard starts. Not hardcoded to "ownership": clampStep falls
   * back to the LAST step for an id the flow does not have, so opening on a
   * skipped ownership step would land on the confirmation.
   */
  const firstStep: CreateStepId = showOwnershipStep ? "ownership" : "details";
  // v2: nothing is picked on the ownership step until the host picks.
  const [ownershipChosen, setOwnershipChosen] = useState(false);
  const [draftsOpen, setDraftsOpen] = useState(false);
  for (const id of pinned.get("end") ?? []) flowSteps.push(id as CreateStepId);

  /*
   * Null means "they have not moved yet", so the opening step is DERIVED: the
   * drafts are known on the first render, so the rendered step never has to be
   * corrected after paint.
   */
  const [rawStep, setStep] = useState<CreateStepId | null>(null);
  const openingStep: CreateStepId = hasDrafts ? "resume" : firstStep;

  /*
   * Opening a draft gives the press an immediate answer (the row it marks is
   * the row they clicked) while the host navigates or the wizard reloads.
   */
  const [resuming, startResume] = useTransition();
  const [resumingId, setResumingId] = useState<string | null>(null);

  function resumeDraft(d: { id: string; draftStep: string | null }) {
    setResumingId(d.id);
    startResume(() => {
      if (navigation.onResumeDraft) navigation.onResumeDraft(d);
      else onLocalResume(d);
    });
  }

  /*
   * Throw a draft away: local first, then the request, and a failure puts the
   * row back. A 404 counts as gone (the transport resolves for it).
   */
  async function discardDraft(d: { id: string }) {
    setDiscarded((prev) => (prev.includes(d.id) ? prev : [...prev, d.id]));
    try {
      await transport.deleteDraft(d.id);
    } catch {
      setDiscarded((prev) => prev.filter((id) => id !== d.id));
    }
  }

  function startSomethingNew() {
    setDismissedResume(true);
    setStep(firstStep);
  }

  // Changing ownership can delete the step the user is standing on.
  const step = clampStep(activeSteps, rawStep ?? openingStep);
  const at = step as string;
  const onFinalStep = isFinalStep(activeSteps, step);
  const currentExtra = extraSteps.find((s) => s.id === step);

  /* ── Continuing a draft ── */
  const [draftRow, setDraftRow] = useState<EventDraftRow | null>(null);
  const [draftPending, setDraftPending] = useState(!!draftId);
  const draftInitial = useMemo(() => (draftRow ? eventDraftToForm(draftRow) : undefined), [draftRow]);

  /*
   * Resumed ONCE PER DRAFT: isLeaderHere can flip after load, and re-running
   * would undo however far the person had walked since.
   *
   * The run is keyed by the draft id, not by the effect's lifetime. An effect
   * cleanup is not a reason to drop the answer: StrictMode's mount/cleanup/mount,
   * Fast Refresh, and a host passing a new draftStepFromUrl (Next syncs our own
   * replaceState back into useSearchParams) all clean up while getDraft is in
   * flight. Cancelling per effect and bailing on the re-run left the pending
   * flag set forever ("Opening your draft..."). So only a real unmount, or a
   * different draft, discards the result; the values the continuation reads
   * live in refs so a change mid-flight neither re-runs nor cancels it.
   */
  const resumedFor = useRef<string | null>(null);
  const mounted = useRef(false);
  const draftIdRef = useRef(draftId);
  const leaderRef = useRef(isLeaderHere);
  const stepFromUrlRef = useRef(draftStepFromUrl);
  const flowRef = useRef(flow);
  const skipOwnershipRef = useRef(skipOwnershipStep);
  skipOwnershipRef.current = skipOwnershipStep;
  const hideStepsRef = useRef(hideSteps);
  hideStepsRef.current = hideSteps;
  draftIdRef.current = draftId;
  leaderRef.current = isLeaderHere;
  stepFromUrlRef.current = draftStepFromUrl;

  // Set in the effect body (not the initial value alone) so StrictMode's
  // simulated unmount, which runs this cleanup, is undone by the re-mount.
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!draftId || resumedFor.current === draftId) return;
    resumedFor.current = draftId;
    // Re-armed: this instance may already be up from the blank flow.
    setDraftPending(true);
    const live = () => mounted.current && draftIdRef.current === draftId;
    (async () => {
      try {
        let row: EventDraftRow | null = null;
        try { row = await transport.getDraft(draftId); } catch { row = null; }
        if (!live()) return;
        if (row) {
          setDraftRow(row);
          // What lives outside the form: the access step and the package.
          // The form itself seeds from draftInitial (eventDraftToForm).
          const stored = readDraftForm(row);
          if (stored?.viewAccess) setViewAccess(stored.viewAccess);
          if (stored?.buyAccess) setBuyAccess(stored.buyAccess);
          if (stored?.packageId) setPackageId(stored.packageId);
          // Ownership first: it decides which steps exist.
          const leader = leaderRef.current;
          const owned = draftOwnership(row);
          if (leader) setOwnership(owned);
          const allSteps = resolveCreateSteps({
            canChooseOwnership: leader,
            ownership: leader ? owned : "personal",
            withCommerceStep: true,
            withSettingsStep: true,
            withMembersStep: false,
          });
          /*
           * The steps this flow SHOWS. A draft saved on a step the host has
           * since hidden (hideSteps) would otherwise reopen on a step the rail
           * does not have, which clampStep turns into the LAST one. It reopens
           * on the nearest earlier step that is still shown instead: the
           * person got at least that far.
           */
          const hidden = hideStepsRef.current ?? [];
          const steps = allSteps.filter((s) => s === "details" || !hidden.includes(s));
          let reopenAt: string | null = stepFromUrlRef.current ?? row.draftStep ?? null;
          if (reopenAt && !steps.includes(reopenAt as CreateStepId) && allSteps.includes(reopenAt as CreateStepId)) {
            const idx = allSteps.indexOf(reopenAt as CreateStepId);
            reopenAt = allSteps.slice(0, idx).reverse().find((s) => steps.includes(s)) ?? steps[0] ?? null;
          }
          const target = resumeStep(reopenAt, steps);
          if (flowRef.current === "v2") {
            // A draft left on "Who is hosting" reopens on the first step this
            // flow really has: clampStep would send a missing id to the LAST
            // step, the confirmation, for an event that does not exist yet.
            const v2Target = v2StepFromStored(stepFromUrlRef.current ?? row.draftStep ?? null);
            // Every v2 wizard has the step (a member's shows the one "You" card) unless the host hides it.
            const hasOwnershipStep = !skipOwnershipRef.current;
            setStep((v2Target === "ownership" && !hasOwnershipStep ? "details" : v2Target) as CreateStepId);
          }
          else if (target) setStep(target);
        }
      } catch {
        // A row that cannot be read is treated like no row at all.
      } finally {
        // An unreadable draft opens an empty wizard, as if none was asked for.
        if (live()) setDraftPending(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftId]);

  /*
   * The step is saved AS IT MOVES, onto ?step=, so a refresh does not drop
   * someone at step one of their own draft. replaceState, not a router call:
   * a re-render would remount the form and take its in-memory files with it.
   */
  useEffect(() => {
    if (!syncStepToUrl || !draftId || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("step") === step) return;
    url.searchParams.set("step", step);
    window.history.replaceState(null, "", url.toString());
  }, [syncStepToUrl, draftId, step]);

  // Access lives on its own step; the form is told hideVisibility.
  const [viewAccess, setViewAccess] = useState<TierAccessValue>({ mode: "public", tierIds: [] });
  const [buyAccess, setBuyAccess] = useState<TierAccessValue>({ mode: "public", tierIds: [] });

  // Direction from the step INDEX, so a jump back reads as backwards.
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  function goToStep(target: CreateStepId) {
    setDirection(steps.indexOf(target) >= steps.indexOf(step) ? "forward" : "back");
    setStep(target);
  }

  const [created, setCreated] = useState<{ id: string; slug: string; name: string; cover: CoverEvent; outcome: CreateOutcome; waiting?: boolean } | null>(null);
  /*
   * The event itself always creates fine even when the donations PUT that
   * follows it fails (see handleSubmit) — it is a best-effort sidecar call,
   * not a precondition. But a STRIPE_NOT_CONNECTED failure there means the
   * donations config the host just set up was silently dropped, which is
   * worth a note beside the success modal rather than a console.warn only
   * the host's browser console ever sees.
   */
  const [donationsSaveFailed, setDonationsSaveFailed] = useState(false);
  // The confirmation is the last step, appended once it exists.
  const steps = v2 ? activeSteps : created ? [...flowSteps, "done" as const] : flowSteps;
  const railCurrent = created ? ("done" as const) : step;

  // The row this wizard writes to, minted here; the endpoint upserts on it.
  const autosaveIdRef = useRef<string>(draftId || (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : ""));
  // Read at autosave time: a leader can switch ownership between two saves.
  const ownershipRef = useRef(effectiveOwnership);
  ownershipRef.current = effectiveOwnership;
  const stepRef = useRef(step);
  stepRef.current = step;
  // The autosaved row, once a save has LANDED: create finishes it.
  const savedDraftRef = useRef<string | null>(null);
  const formDataRef = useRef<EventFormData | null>(null);
  // Read at autosave time, like the form: the wizard state outside the form
  // that a resumed draft must also get back (draftForm.ts).
  const viewAccessRef = useRef(viewAccess);
  viewAccessRef.current = viewAccess;
  const buyAccessRef = useRef(buyAccess);
  buyAccessRef.current = buyAccess;
  const packageIdRef = useRef(packageId);
  packageIdRef.current = packageId;

  const autosave = useAutosaveDraft({
    draftId: autosaveIdRef.current,
    save: (id, snap, opts) => transport.saveDraft(id, snap, opts),
    getSnapshot: () => {
      const d = formDataRef.current;
      if (!d) return null;
      return {
        name: d.name ?? "",
        description: d.description ?? "",
        timezone: d.timezone,
        physicalLocation: d.physicalLocation,
        onlineUrl: d.onlineUrl,
        draftStep: stepRef.current,
        // A community-owned draft records the community, or its Drafts list cannot find it.
        communityId: ownershipRef.current === "community" ? communityId : null,
        /*
         * The WHOLE form (backend events.draftForm). The fields above are the
         * row's typed columns, kept for the Drafts list and older readers; on
         * their own they lost the dates, places, tickets, prices and photos.
         */
        form: serializeDraftForm({
          form: d,
          viewAccess: viewAccessRef.current,
          buyAccess: buyAccessRef.current,
          packageId: packageIdRef.current,
        }),
      };
    },
    isEnabled: () => !!formDataRef.current?.name?.trim(),
    onSaved: (id: string) => { savedDraftRef.current = id; },
  });

  // The access step and the package are not the form, so the form's onChange
  // does not save them: a change here schedules the same quiet-period save.
  // Before any name exists isEnabled keeps this a no-op.
  useEffect(() => {
    if (created) return;
    autosave.schedule();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewAccess, buyAccess, packageId]);

  // A restored or remembered package the community no longer offers would be
  // refused at submit; drop it once the list is known so the picker asks again.
  useEffect(() => {
    if (!packageId || packages.length === 0) return;
    if (!packages.some((p) => p.id === packageId)) setPackageId(packages.length === 1 && !v2 ? packages[0].id : null);
  }, [packages, packageId]);

  // Listing REQUIRES an arrangement when there is one to pick.
  const needsPackage = packages.length > 0 && !packageId;

  // Mirrors the server exactly; permissive wherever the answer is unknown.
  const cannotTakeCommission = communityCannotTakeCommission({
    ownership: effectiveOwnership,
    payments: community.payments,
    packages,
    packageId,
  });
  const blocksListing = (a: SubmitAction) => a.requestListing && needsPackage;

  const submitActions = resolveSubmitActions({
    canSelfList: isLeaderHere,
    feeModel: memberFeeModel,
    requireApproval: memberRequireApproval,
  });
  // The footer note reads the BUTTONS, so it cannot contradict them.
  const listsImmediately = submitActions.some((a) => a.kind === "createList");

  // Categories and tiers are props of the form; empty hides / degrades.
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [membershipTiers, setMembershipTiers] = useState<EventWizardTier[]>([]);
  useEffect(() => {
    let cancelled = false;
    transport.categories().then((c) => { if (!cancelled) setCategories(Array.isArray(c) ? c : []); }).catch(() => { if (!cancelled) setCategories([]); });
    transport.tiers().then((ts) => { if (!cancelled) setMembershipTiers(Array.isArray(ts) ? ts : []); }).catch(() => { if (!cancelled) setMembershipTiers([]); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [communityTag]);

  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    // Leaders only: they are the ones shown the two-card pick. A failed read
    // leaves the card on its generic "Community's rate".
    if (!isLeaderHere) return;
    let cancelled = false;
    transport.myPackages()
      .then((list) => { if (!cancelled) setCardPackages(Array.isArray(list) ? list : []); })
      .catch(() => { if (!cancelled) setCardPackages([]); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [communityTag, isLeaderHere]);

  useEffect(() => {
    /*
     * Gated on OWNERSHIP, not the role: a leader hosting personally pays the
     * same commission any member does, so they are offered the same packages
     * (the arrangement step is otherwise blank, reported from live use).
     */
    if (effectiveOwnership !== "personal") return;
    let cancelled = false;
    (async () => {
      try {
        const list = await transport.myPackages();
        if (cancelled) return;
        const arr = Array.isArray(list) ? list : [];
        setPackages(arr);
        // One arrangement is not a choice: select it.
        // v2: never preselected, even when there is one (the user, 28 Nov).
        if (arr.length === 1 && !v2) setPackageId(arr[0].id);
      } catch {
        if (!cancelled) setPackages([]);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [communityTag, effectiveOwnership]);

  const [showErrors, setShowErrors] = useState(false);
  const [stripeMissing, setStripeMissing] = useState(false);
  const [communityPaymentsMissing, setCommunityPaymentsMissing] = useState(false);
  // The Stripe heads-up only shows once the event goes paid.
  const [paidIntent, setPaidIntent] = useState(false);
  // T&Cs §11.4: paid listings require the MEMBER's Stripe (charges enabled).
  const [stripeReadiness, setStripeReadiness] = useState<{ loading: boolean; ready: boolean }>({ loading: true, ready: false });

  /*
   * Which Stripe account the "Paid"/"Free with donations" preset tiles (and
   * their save-time gate) check is OWNERSHIP-aware, mirroring
   * `cannotTakeCommission` above:
   *
   *   - personal: the MEMBER's own Connect account (`stripeReadiness`, from
   *     `transport.stripeStatus()`) — a personal event pays out to the
   *     member.
   *   - community: the COMMUNITY's account (`community.payments`, the same
   *     prop `cannotTakeCommission` reads) — a community-owned event pays
   *     out to the community.
   *
   * Without this, EventForm's own `useStripeStatus(communityTag)` fallback
   * is wired through this wizard's config provider to `transport
   * .stripeStatus()` UNCONDITIONALLY (see the EventManagementConfigProvider
   * above) — i.e. the member's own account, even for a community-owned
   * event, which is the wrong account to be checking at all.
   */
  const connectInNewTab = !!navigation.connectStripeInNewTab;
  /*
   * For a community-owned event the gate's link and words are the COMMUNITY's.
   * It used to carry no connectUrl, so EventForm fell back to the member's own
   * onboarding: a leader whose personal Stripe was already connected landed on
   * "your Stripe is connected" and came back to the same locked tile, a loop.
   * An empty string (not undefined) when the host gives no community link, so
   * that fallback can never fire: the pop-up then simply does not open and the
   * tile's hint says what is missing.
   */
  const stripeStatusOverride = effectiveOwnership === "personal"
    ? { connected: stripeReadiness.ready, connectUrl: hrefs.connectStripe, connectInNewTab }
    : {
        connected: !!community.payments?.connected,
        connectUrl: hrefs.connectCommunityStripe ?? "",
        copy: {
          paidHint: t("communityStripePaidHint", { community: communityName }),
          donationsHint: t("communityStripeDonationsHint", { community: communityName }),
          title: t("communityStripeTitle", { community: communityName }),
          message: t("communityStripeMessage", { community: communityName }),
          confirm: t("communityStripeConfirm"),
        },
      };

  /** Can the account that would be paid take charges: the host's own (personal) or the community's. */
  const stripeOwnerReady = stripeStatusOverride.connected;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await transport.stripeStatus();
        const ready = !!data?.connected && !!data?.chargesEnabled;
        if (!cancelled) setStripeReadiness({ loading: false, ready });
      } catch {
        if (!cancelled) setStripeReadiness({ loading: false, ready: false });
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /*
   * BACK FROM STRIPE IN ANOTHER TAB (connectStripeInNewTab, 0.109.2). The
   * answer above is read once, and this page is never reloaded when Stripe
   * opens in a new tab, so it would still say "not connected" when the host
   * comes back with an account that is ready, and Paid entry would send them
   * to Stripe again. So each time this tab is shown again while the account is
   * not ready, Stripe is asked again. Once it is ready the editors' cached
   * answer is dropped too (forgetStripeStatus), so the price editor's notice
   * agrees. Off by default: a host that leaves the page reloads it anyway.
   */
  const stripeReadyRef = useRef(stripeReadiness.ready);
  stripeReadyRef.current = stripeReadiness.ready;
  useEffect(() => {
    if (!connectInNewTab || typeof window === "undefined") return;
    let live = true;
    let asking = false;
    const recheck = async () => {
      if (document.visibilityState !== "visible" || stripeReadyRef.current || asking) return;
      asking = true;
      try {
        const data = await transport.stripeStatus();
        const ready = !!data?.connected && !!data?.chargesEnabled;
        if (live && ready) {
          forgetStripeStatus();
          setStripeReadiness({ loading: false, ready: true });
        }
      } catch {
        // Unanswered: keep what is known; the next return asks again.
      } finally {
        asking = false;
      }
    };
    document.addEventListener("visibilitychange", recheck);
    window.addEventListener("focus", recheck);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", recheck);
      window.removeEventListener("focus", recheck);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectInNewTab]);

  function validate(d: EventFormData | null): string | null {
    if (!d || !d.name.trim()) return t("eventNameRequired");
    // The API rejects a name over LISTING_NAME_MAX; say so before the last step.
    if (listingNameTooLong(d.name)) return t("errNameTooLong", { max: LISTING_NAME_MAX });
    // "Date to be announced" (T-320) is a complete answer, not a missing one.
    if (!d.dateTba) {
      if (!d.startDate) return t("startDateRequired");
      if (!d.endDate) return t("endDateRequired");
    }
    return null;
  }

  function validateExtra(id: string): string | null {
    const s = extraSteps.find((x) => x.id === id);
    return s?.validate ? s.validate(extraValues[id]) : null;
  }

  /**
   * The create payload from the form's state: date + time folded to ISO, tiers
   * through the package's one mapping, access from the ACCESS STEP (the form's
   * own visibility is hidden, so its values are untouched defaults).
   */
  function buildBody(d: EventFormData): Record<string, unknown> {
    // v2 asks who can see / register inside the form's access slice, which
    // emits them RESOLVED (accessibility, viewability, tier ids); v1 on its
    // own access step (ListingAccessStep), kept in this component's state.
    const fromForm = d as EventFormData & {
      accessibility?: string; viewability?: string; viewTierIds?: string[]; buyTierIds?: string[]; eventCapacity?: string;
    };
    const va = viewAccess;
    const ba = buyAccess;
    const formOwnsAccess = v2 && effectiveOwnership === "community" && !!fromForm.accessibility;
    /*
     * "Date to be announced" (T-320): no dates at all, omitted rather than
     * null (create stores an absent date as null). The timezone still goes:
     * the server requires one on every non-draft event, dated or not.
     */
    let schedule: { startDate?: string; endDate?: string; timeToBeAnnounced?: true } = {};
    if (!d.dateTba && d.timeTba) {
      schedule = daysWithoutAnHour(d.startDate!, d.endDate!, d.timezone);
    } else if (!d.dateTba) {
      const sd = new Date(d.startDate!);
      const [sh, sm] = d.startTime.split(":").map(Number);
      sd.setHours(sh, sm, 0, 0);
      const ed = new Date(d.endDate!);
      const [eh, em] = d.endTime.split(":").map(Number);
      ed.setHours(eh, em, 0, 0);
      schedule = { startDate: sd.toISOString(), endDate: ed.toISOString() };
    }

    return {
      name: d.name.trim(),
      description: d.description.trim() || undefined,
      bannerUrl: d.bannerUrl || undefined,
      // The gallery after the cover, hosted URLs in order; absent when the
      // host wired no image upload (docs/features/event-gallery.md).
      ...(d.media ? { media: d.media } : {}),
      // The made cover the host chose over the photos, when they touched it.
      ...(d.coverStyle !== undefined ? { coverStyle: d.coverStyle } : {}),
      ...schedule,
      timezone: d.timezone,
      physicalLocation: d.physicalLocation.trim() || undefined,
      // The map pin, omitted rather than null when there is none.
      physicalLatitude: d.physicalLatitude ?? undefined,
      physicalLongitude: d.physicalLongitude ?? undefined,
      onlineUrl: d.onlineUrl.trim() || undefined,
      // The full location set; when present it is the server's source of truth.
      locations: (d as EventFormData & { locations?: unknown[] }).locations,
      // A personal event sends PUBLIC: these are community-scoped and clamped server-side.
      accessibility: formOwnsAccess ? fromForm.accessibility : effectiveOwnership === "community" ? fromTierAccessValue(ba).visibility : "PUBLIC",
      viewability: formOwnsAccess ? fromForm.viewability : effectiveOwnership === "community" ? fromTierAccessValue(va).visibility : "PUBLIC",
      // Tier grants, only for a community-owned event (dropped server-side otherwise).
      ...(effectiveOwnership === "community" ? {
        viewTierIds: formOwnsAccess ? fromForm.viewTierIds ?? [] : fromTierAccessValue(va).tierIds,
        buyTierIds: formOwnsAccess ? fromForm.buyTierIds ?? [] : fromTierAccessValue(ba).tierIds,
      } : {}),
      requiresApproval: d.requiresApproval || false,
      // Discovery gate (T-288). `?? true` and not `|| true`: a host who turned
      // this OFF must have that sent, and `false || true` is true — the bug
      // that would have made the toggle look functional and do nothing.
      // NOT clamped to community ownership like the two gates above: a member
      // hosting their own event owns whether their own party is advertised.
      listed: d.listed ?? true,
      attendeeVisibility: d.attendeeVisibility || "PUBLIC",
      locationVisibility: (d as EventFormData & { locationVisibility?: "PUBLIC" | "ATTENDEES_ONLY" }).locationVisibility || "PUBLIC",
      // One mapping, owned by the package: a hand-rolled allowlist silently dropped fields.
      tiers: draftTiersToCreatePayload((d.tiers || []) as any),
      // undefined, not null: unset leaves the listing unfiled rather than clearing it.
      categoryId: d.categoryId || undefined,
      subCategoryId: d.subCategoryId || undefined,
      tagIds: d.tags.map((tag) => tag.id),
      // "What buyers get" (value lines, PBN feedback L2). The form collected
      // them on the create screen but this list never sent them, so lines
      // added while creating were lost on save (found 2026-11-10). Omitted
      // when empty, like the form's own emit.
      ...(d.valueLines && d.valueLines.length > 0 ? { valueLines: d.valueLines } : {}),
      // T-440: the event's places, set on the tickets step (v2), or on the
      // v1 pricing step when a host app turns on eventWideRows. "" clears.
      ...((v2 || eventWideRows || ticketsSections) && fromForm.eventCapacity !== undefined
        ? { eventCapacity: fromForm.eventCapacity.trim() === "" ? null : Number(fromForm.eventCapacity) }
        : {}),
      // T-421: the event's own sign-up form (v2). The server copies it onto
      // every ticket sent without a form of its own. Omitted when it asks nothing.
      ...((v2 || eventWideRows || ticketsSections) && d.sharedForm?.fields?.length ? { sharedForm: d.sharedForm } : {}),
      // Tickets soon: only "Later" is sent; opening now is the server default.
      ...(d.signup?.opensLater ? { signup: d.signup } : {}),
      communityOwnership: effectiveOwnership === "community",
      ownership: effectiveOwnership,
      communityId,
    };
  }

  // Forward moves validate; back moves never do.
  /*
   * Is the host step on screen not yet answered? Read on every render rather
   * than stored, because validate() is pure over the step's own value and a
   * cached copy would lag a keystroke behind the button it disables.
   */
  const extraIncomplete = !!disableNextOnInvalidExtraStep && !!currentExtra && !!validateExtra(currentExtra.id);

  function goNext() {
    if (step === "details") {
      const v = validate(formDataRef.current);
      if (v) {
        setShowErrors(true);
        /*
         * A missing name is already flagged inline, under the field itself,
         * by EventForm's own showErrors pill -- raising the summary banner
         * for the exact same thing said it twice on a screen where the field
         * warning is already in view. Every OTHER details-step problem (name
         * too long, missing dates) has no inline equivalent, so it still
         * needs the banner.
         */
        if (formDataRef.current?.name?.trim()) setError(v);
        else if (typeof document !== "undefined") {
          // The skipped field: bring it into view and put the cursor in it, so the
          // red line under it is what the host is looking at.
          const field = document.getElementById("ev-name");
          field?.scrollIntoView?.({ block: "center", behavior: "smooth" });
          field?.focus();
        }
        return;
      }
    }
    /*
     * NO "add at least one tier" GATE HERE, on purpose. One used to sit on
     * leaving Pricing and again at submit, but it contradicted the form it
     * was gating: EventForm seeds a "Standard" tier so there is always
     * something to configure, then deliberately DROPS it from what gets
     * submitted if the host never touches it (no price, no capacity, no
     * form, still named "Standard") — that is how a plain free RSVP event
     * with no tier concept gets created. The backend agrees: `tiers.length
     * === 0` is read throughout services/core as "this is a free event", not
     * as a missing-input error (EventTierHelpers, capacityHelpers,
     * InvitationService's `isFreeEvent`).
     *
     * So the gate was blocking a submission the rest of the stack was built
     * to accept, on the strength of a seeded row the host could see on
     * screen and had no reason to think needed touching. Removed rather than
     * reworded: there is no "need a configured tier" rule to express here,
     * because there isn't one.
     */
    // v2's ids ride the v1 type (see v2Steps), so "tickets" compares as a string.
    // ticketsLayout "sections": v1's pricing step is that same tickets step.
    if (step === "members" || (step as string) === "tickets" || (ticketsSections && step === "commerce")) {
      // EventForm's memberPricingError: an amount off for the whole event
      // larger than a paid ticket's price (T-448). The backend would refuse
      // it, so stay on the step that shows it and say which ticket.
      const mv = formDataRef.current?.memberPricingError;
      if (mv) { setShowErrors(true); setError(mv); return; }
    }
    if (currentExtra) {
      const v = validateExtra(currentExtra.id);
      if (v) { setExtraErrors((e) => ({ ...e, [currentExtra.id]: true })); setError(v); return; }
    }
    setError("");
    const target = nextStep(steps, step);
    if (target) goToStep(target);
  }

  // Returns TRUE when it consumed the press (the breadcrumb walks steps first).
  function goBack(): boolean {
    const target = v2
      ? (previousStepV2(activeSteps as unknown as CreateStepV2[], step as unknown as CreateStepV2) as unknown as CreateStepId | null)
      : previousStep(steps, step);
    if (!target) return false;
    setError("");
    goToStep(target);
    return true;
  }

  function cancel() {
    if (navigation.onCancel) navigation.onCancel();
    else navigate(hrefs.events);
  }

  /*
   * Takes the ACTION: whether it is listed and whether that lands live belong
   * to the button pressed and travel together.
   */
  async function handleSubmit(action: SubmitAction) {
    const publish = action.publish;
    const d = formDataRef.current;
    const v = validate(d);
    if (v) {
      setShowErrors(true);
      if (d?.name?.trim()) setError(v);
      return;
    }
    // The step that shows the member-price problem: v2's tickets, v1's members,
    // or v1's pricing step when it is drawn as the tickets step ("sections").
    const pricingStep: CreateStepId | null = steps.includes("tickets" as CreateStepId)
      ? ("tickets" as CreateStepId)
      : steps.includes("members") ? "members"
        : ticketsSections && steps.includes("commerce") ? "commerce" : null;
    if (d?.memberPricingError && pricingStep) {
      setShowErrors(true);
      setError(d.memberPricingError);
      if (step !== pricingStep) goToStep(pricingStep);
      return;
    }
    for (const s of extraSteps) {
      const ev = validateExtra(s.id);
      if (ev) {
        setExtraErrors((e) => ({ ...e, [s.id]: true }));
        setError(ev);
        if (step !== s.id) goToStep(s.id as CreateStepId);
        return;
      }
    }

    // §11.4: block paid submissions when the member's Stripe isn't ready —
    // ownership-scoped, because `stripeReadiness` is the MEMBER's own
    // account. A community-owned event pays out to the COMMUNITY's account
    // instead (checked below via `cannotTakeCommission`), so gating it on
    // the member's personal Stripe would block a leader from creating a
    // community-owned paid event over an account that was never going to be
    // used for it.
    const hasPaidTier = !!d!.tiers?.some((tier) => (parseFloat(tier.price) || 0) > 0);
    const hasDonations = !!d?.donation?.enabled;
    if (effectiveOwnership === "personal" && (hasPaidTier || hasDonations) && !stripeReadiness.ready) {
      setStripeMissing(true);
      return;
    }
    // Independent: whether the COMMUNITY can be paid its commission.
    if (hasPaidTier && cannotTakeCommission) { setCommunityPaymentsMissing(true); return; }

    setCreating(true);
    setError("");
    setStripeMissing(false);

    try {
      const result = await transport.createEvent({
        ...buildBody(d!),
        publish: publish === true,
        // Finishing a draft finishes THAT row; else the autosaved one.
        ...(draftId ? { draftId } : {}),
        ...(!draftId && savedDraftRef.current ? { draftId: savedDraftRef.current } : {}),
        // Which button they pressed, for every ownership.
        requestListing: action.requestListing === true,
        // The host's opening position; omitted when they were shown no choice.
        ...(packageId ? { packageId } : {}),
      });
      if (!result.ok) {
        const msg: string = result.message || t("failedToCreateEvent");
        if (
          result.code === "STRIPE_REQUIRED" ||
          // Defensive: the backend gate on EventTierService / DonationConfigService
          // uses this code (see the create-event path's own tier/donation
          // validation). Checked by presence of the field, not an exact string
          // match against the whole error shape, since it also carries
          // `ownerType`/`ownerId` this wizard doesn't need.
          result.code === "STRIPE_NOT_CONNECTED" ||
          msg.toLowerCase().includes("connected stripe account") ||
          msg.toLowerCase().includes("connect your stripe account")
        ) {
          setStripeMissing(true);
        } else {
          setError(msg);
        }
        setCreating(false);
        return;
      }
      const event = result.event;
      const target = (event.slug as string | undefined) || event.id;

      // Donations sidecar: best effort, the event already exists, so a
      // failure here never blocks the create flow — but a STRIPE_NOT_CONNECTED
      // failure specifically means the donations the host just configured
      // were silently NOT saved, which `console.warn` alone would hide from
      // them entirely. Surface that one case; anything else keeps the old
      // best-effort silence (the event itself is still created fine).
      try {
        const donationPayload = d?.donation ? donationDraftToPayload(d.donation) : null;
        if (donationPayload && event?.id) {
          await transport.saveDonations(event.id, donationPayload);
        }
      } catch (e: any) {
        console.warn("[create event] donations save failed", e);
        if (e?.code === "STRIPE_NOT_CONNECTED") {
          setDonationsSaveFailed(true);
        }
      }

      // Member prices for the whole event (see flushItemPrices).
      if (event?.id && d?.itemMemberPricing?.length) {
        pendingItemPrices.current = { eventId: event.id, rows: d.itemMemberPricing };
        const listedNow = effectiveOwnership === "community" || action.requestListing === true;
        if (listedNow) {
          await flushItemPrices();
        } else if (!v2) {
          // v1 has no later listing step in this flow to write them after.
          pendingItemPrices.current = null;
          reportItemPricesNotSaved("notListed");
        }
        // v2: kept pending for the listing request on the package step; leaving
        // the flow without it says they were not saved (see finishV2).
      }

      // The outcome is NOT the button: a member submission lands PENDING however it was sent.
      /*
       * What the SERVER did to the listing beats what the browser believes about
       * the creator's role. The create response carries `listing.status`; a
       * community's own event that came back PENDING is waiting for review, so
       * the last screen says so instead of "live". A backend that predates the
       * field sends nothing, and the role-derived outcome stands.
       */
      const listingStatus = (event as { listing?: { status?: string } })?.listing?.status;
      const waiting = effectiveOwnership === "community" && listingStatus === "PENDING";
      const outcome = waiting
        ? "pending"
        : resolveCreateOutcome({
            requestedPublish: publish === true,
            canSelfList: isLeaderHere,
            requestedListing: effectiveOwnership === "personal" ? false : undefined,
          });
      const name = (formDataRef.current?.name || "").trim();
      setCreated({ id: event.id, slug: target, name, cover: coverFromEvent(event), outcome, ...(waiting ? { waiting: true } : {}) });
      setCreating(false);
      // v2: the flow goes on. onDone fires when the host leaves it (finishV2).
      if (v2) {
        goToStep((effectiveOwnership === "community" ? "live" : "created") as CreateStepId);
        return;
      }
      navigation.onDone?.({
        event: { id: event.id, slug: target, name },
        outcome,
        action: action.kind,
        ownership: effectiveOwnership,
        extraValues,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("failedToCreateEvent"));
      setCreating(false);
    }
  }

  /** v2: create on the access step, with no listing for a personal event. */
  const v2CreateAction: SubmitAction = {
    ...(submitActions.find((a) => a.primary) ?? submitActions[0]!),
    publish: true,
    requestListing: effectiveOwnership === "community",
  };

  /**
   * v2: leaving the flow (Not now, Done, View, Manage). onDone fires here, not at create.
   *
   * A host's own event that leaves before its listing request still holds the
   * member prices set on the tickets step, and the item route only prices an
   * event listed in the community (the manage page's listing request lives in
   * the app, which cannot pick them up). So the first press shows the "not
   * saved" notice in place and stays: the host can still Continue and send the
   * request (which writes them), or press again to leave without them.
   */
  function finishV2(dest: string) {
    if (pendingItemPrices.current && pendingItemPrices.current.rows.length > 0) {
      if (!itemPricesNotSaved) {
        reportItemPricesNotSaved("notListed");
        return;
      }
      pendingItemPrices.current = null;
    }
    if (created) {
      navigation.onDone?.({
        event: { id: created.id, slug: created.slug, name: created.name },
        outcome: created.outcome,
        action: v2CreateAction.kind,
        ownership: effectiveOwnership,
        extraValues,
      });
    }
    navigate(dest);
  }

  /** v2 step 5: ask the community to list the event that now exists. */
  async function requestListingV2() {
    if (!created || !transport.requestListing) return;
    setCreating(true);
    setError("");
    try {
      const r = await transport.requestListing({ eventId: created.id, communityTag, packageId });
      setCreating(false);
      if (!r.ok) { setError(r.message || t("v2ListingFailed")); return; }
      // Now listed here, so the host's member prices can be written.
      await flushItemPrices();
      goToStep("sent" as CreateStepId);
    } catch {
      setCreating(false);
      setError(t("v2ListingFailed"));
    }
  }

  function v2FooterProps(): V2FooterProps {
    if (at === "sent") return { note: sc("sent.footerNote") };
    if (at === "created" && created) {
      return {
        note: sc("created.footerNote"),
        left: <WizardButton onClick={() => finishV2(hrefs.manageEvent(created.slug))}>{sc("created.notNow")}</WizardButton>,
        right: <WizardButton primary onClick={() => goToStep("package" as CreateStepId)}>{sc("created.continue")}</WizardButton>,
      };
    }
    if (at === "live" && created?.waiting) {
      return {
        note: sc("sent.footerNote"),
        right: <WizardButton primary onClick={() => finishV2(hrefs.manageEvent(created.slug))}>{sc("live.done")}</WizardButton>,
      };
    }
    if (at === "live" && created) {
      return {
        note: sc("live.footerNote", { community: communityName, kind: "event" }),
        // `hrefs.done` when the host has a home to return to (the admin's
        // events list); otherwise the page that just went live, as before.
        right: <WizardButton primary onClick={() => finishV2(hrefs.done ?? hrefs.viewEvent(created.slug))}>{sc("live.done")}</WizardButton>,
      };
    }
    if (at === "package") {
      const picked = packages.find((p) => p.id === packageId);
      // Nothing preselected: Request listing waits for an active pick, unless
      // the community has published no packages (the leaders propose terms).
      const ready = packages.length === 0 || canRequest(packageId, packages);
      return {
        note: picked ? sc("package.selectedFooter", { package: picked.name, rate: picked.rate }) : packages.length ? sc("package.pickToContinue") : "",
        left: <WizardButton onClick={() => goToStep("created" as CreateStepId)} disabled={creating}>{sc("package.back")}</WizardButton>,
        right: (
          <WizardButton primary onClick={requestListingV2} disabled={creating || !ready || !transport.requestListing}>
            {sc("package.requestListing")}
          </WizardButton>
        ),
      };
    }
    if (at === "resume") {
      return {
        note: t("noteDrafts"),
        left: <WizardButton onClick={cancel} disabled={creating}>{t("cancel")}</WizardButton>,
        right: <WizardButton primary onClick={startSomethingNew} disabled={creating}>{t("draftStartNewEvent")}</WizardButton>,
      };
    }
    const createsHere = createStepOf(activeSteps as unknown as CreateStepV2[]) === at;
    // Paid tickets or donations, and the account that would be paid is not connected:
    // the create button waits. Free tickets never do. (Option A, 16 Dec 2026: a host can
    // still set the price and save the draft; the create is what waits.)
    const stripeBlocksCreate = createsHere && paidIntent && !stripeOwnerReady && !stripeReadiness.loading;
    const pickPending = at === "ownership" && !ownershipChosen && !communityOnly && !singlePersonal;
    const hasBack = !!previousStepV2(activeSteps as unknown as CreateStepV2[], step as unknown as CreateStepV2);
    return {
      note: t(stripeBlocksCreate ? "v2NoteNeedStripe" : createsHere ? (effectiveOwnership === "community" ? "v2NoteAccessCommunity" : "v2NoteAccessPersonal") : "v2NoteForm"),
      left: hasBack
        ? <WizardButton onClick={goBack} disabled={creating}>{t("back")}</WizardButton>
        : <WizardButton onClick={cancel} disabled={creating}>{t("cancel")}</WizardButton>,
      right: createsHere
        ? <WizardButton primary onClick={() => handleSubmit(v2CreateAction)} disabled={creating || stripeBlocksCreate}>{creating ? t("creating") : t("v2CreateEvent")}</WizardButton>
        : <WizardButton primary onClick={goNext} disabled={creating || pickPending}>{t("next")}</WizardButton>,
    };
  }

  const header = currentExtra && !created
    ? { title: currentExtra.title, subtitle: currentExtra.subtitle ?? "" }
    : steps.length > 1
      ? {
          title: t(stepHeaderKeys(railCurrent).title),
          // "Both go live straight away" compares two cards; with one there is nothing to compare.
          subtitle: communityOnly && railCurrent === "ownership"
            ? t("stepOwnershipSubtitleCommunityOnly", { community: communityName })
            : t(stepHeaderKeys(railCurrent).subtitle, { community: communityName }),
        }
      : { title: t("hostAnEventIn", { community: communityName }), subtitle: t("createEventDescription", { community: communityName }) };

  return (
    <>
      {/* Back-nav matching the event/product detail pages. Desktop-only. No
          back action on the confirmation: walking back invites a second submit. */}
      <Breadcrumb
        onBack={created ? undefined : goBack}
        parentHref={hrefs.events}
        parentLabel={t("events")}
        currentTitle={t("newEvent")}
        maxWidthClass="max-w-2xl"
        // An empty `howItWorks` means the host has no member selling guide to
        // point at (the admin app: the community runs its own events).
        trailing={created || !hrefs.howItWorks ? undefined : <HowItWorksButton href={hrefs.howItWorks} />}
        shouldUseHistoryBack={navigation.shouldUseHistoryBack}
      />
      <div className="mx-auto max-w-2xl px-4 pt-6 md:pt-2 pb-24 max-md:pb-[calc(5rem+env(safe-area-inset-bottom))] md:px-8">
      {/* Not drawn for a single-step flow.
          v2 draws no counter on "Continue where you left off": that screen is
          a choice made BEFORE the flow, not a step of it. Counted, it read
          "Step 1 of 5" and the very next screen, either way out of it, read
          "Step 1 of 4" (a new event drops the step; a resumed draft opens
          without it). */}
      {v2 ? (
        at === "resume" ? null : <StepProgressV2
          n={stepCounterV2(activeSteps as unknown as CreateStepV2[], step as unknown as CreateStepV2).n}
          total={activeSteps.length}
          title={t(v2Short(created?.waiting && at === "live" ? "sent" : at))}
          next={v2NextOf(activeSteps, step) ? t("v2Next", { step: t(v2Short(v2NextOf(activeSteps, step) as string)) }) : null}
          icon={v2Icon(created?.waiting && at === "live" ? "sent" : at)}
        />
      ) : (
        <CreateStepRail steps={steps} current={railCurrent} kind="event" extraLabels={extraLabels} onStepClick={created ? undefined : goToStep} />
      )}

      {(!created || v2) && (
        <>

      {/* Only for someone with no ownership choice to make (a member hosting as
          themselves). A leader picks between two cards that already say who is
          paid, what the commission is and whether it is reviewed, so the same
          three points in a popup before that pick said it twice. */}
      {!isLeaderHere && (
        <FirstTimeCreatorModal
          communityTag={communityTag}
          communityName={communityName}
          sellingGuideHref={hrefs.sellingGuide}
          fullGuideHref={hrefs.fullGuide}
          withIcon={v2}
        />
      )}

      {/* Theme adapter for the shared (hardcoded light/zinc) form, scoped to
          .themed-event-form. See theme.ts. */}
      <style>{THEME_ADAPTER_CSS}</style>

      {v2 ? (
        V2_TITLED.has(at) && (
          <div className="mb-6">
            <StepTitleV2
              icon={v2Icon(at, 28)}
              title={at === "ownership" ? t("stepOwnershipTitle") : t(v2Short(at))}
              sub={
                at === "ownership" ? (communityOnly ? t("stepOwnershipSubtitleCommunityOnly", { community: communityName }) : t("v2OwnershipSub"))
                  : at === "package" ? t("v2PackageSub", { community: communityName, name: created?.name ?? "" })
                  : t(V2_SUB[at] ?? "v2DetailsSub")
              }
            />
          </div>
        )
      ) : (
      <header className="mb-6">
        <h1 className="text-xl font-semibold">
          {header.title}
        </h1>
        <p className="text-sm opacity-60 mt-1 max-w-[58ch]">
          {header.subtitle}
        </p>
      </header>
      )}

      {/*
        §11.4: the member-Stripe heads-up, only once the event goes paid (or
        takes donations — both pay out to the MEMBER on a personal event) AND
        only for a personal event. A community-owned event pays out to the
        community instead; see the banner below.
      */}
      {(stripeMissing || (!v2 && effectiveOwnership === "personal" && paidIntent && !stripeReadiness.loading && !stripeReadiness.ready)) && (
        <FormNoticeBanner
          className="mb-6"
          title={t("connectStripeTitle")}
          body={t("connectStripeBody")}
          actionHref={hrefs.connectStripe}
          actionLabel={t("connectStripe")}
          actionNewTab={connectInNewTab}
        />
      )}
      {/* The COMMUNITY's account. No action link ON PURPOSE: only a leader can fix it. */}
      {(communityPaymentsMissing || (paidIntent && cannotTakeCommission)) && (
        <FormNoticeBanner
          className="mb-6"
          title={t("communityPaymentsNoticeTitle", { community: communityName })}
          body={t("communityPaymentsNoticeBody", { community: communityName })}
        />
      )}

      <FormErrorBanner message={error} className="mb-6" />
      {v2 && created && itemPricesNotSaved && (
        <FormNoticeBanner
          className="mb-6"
          title={t(itemPricesNotSaved === "notListed" ? "memberPricesNotListedTitle" : "memberPricesNotSavedTitle")}
          body={t(itemPricesNotSaved === "notListed" ? "memberPricesNotListedBody" : "memberPricesNotSavedBody")}
        />
      )}

      <div className="themed-event-form">
          {hasDrafts && (
            <StepPane active={step === "resume"} direction={direction}>
            <ResumeDraftStep
              drafts={drafts}
              onResume={resumeDraft}
              onDiscard={discardDraft}
              resumingId={resuming ? resumingId : null}
              communityName={communityName}
              disabled={creating}
            />
            </StepPane>
          )}

          <StepPane active={step === "ownership"} direction={direction}>
              <OwnershipToggle
                value={v2 && !ownershipChosen ? (undefined as unknown as typeof ownership) : ownership}
                onChange={(next) => { setOwnership(next); setOwnershipChosen(true); }}
                playful={v2}
                communityName={communityName}
                communityIconUrl={community.iconUrl}
                communityStripeConnected={community.payments ? !!community.payments.connected : undefined}
                viewer={viewer}
                disabled={creating}
                platformFeeRate={platformFeeRate}
                tierPackages={cardPackages}
                communityTag={communityTag}
                connectStripeHref={hrefs.connectCommunityStripe}
                requiresReview={memberRequireApproval === true || memberFeeModel === "DYNAMIC"}
                {...(singlePersonal
                  ? { singleOption: "personal" as const, perksNote: community.ownershipPerksNote }
                  : communityOnly
                    ? {
                        singleOption: "community" as const,
                        perksNote: t("ownershipCommunityOnlyNote", { community: communityName }),
                      }
                    : {})}
              />
            </StepPane>

          {/* Details + pricing + policies share ONE mounted EventForm; `page`
              flips the half that renders. A plain div, hidden when inactive,
              NOT a StepPane: unmounting would discard the form's own state. */}
          {v2 && <style>{V2_FORM_CSS}</style>}
          <div className={cnJoin(
            (v2 ? V2_FORM.has(at) : (step === "details" || step === "commerce" || step === "members" || step === "settings")) ? "mt-2" : "hidden",
            v2 && "cw2-form",
          )}>
            {draftPending ? (
              <p className="text-sm opacity-60">{t("draftOpening")}</p>
            ) : (
              <EventForm
                /* Re-mounted when the draft lands: the form seeds from initialData once. */
                key={draftRow?.id ?? "fresh"}
                // The row this wizard writes, which the created event keeps:
                // the cover picker draws the made cover the event will have.
                listingId={autosaveIdRef.current || undefined}
                page={v2
                  ? (V2_FORM.has(at) ? (at as "details" | "tickets") : "details")
                  : step === "commerce" ? (ticketsSections ? "tickets" : "commerce") : step === "members" ? "members" : step === "settings" ? "settings" : "listing"}
                // v1 host-app options (TEJÁ); v2 draws its own tickets step.
                {...(!v2 ? { eventWideRows, inlineTierPrice, presetPrices, quickTiers } : {})}
                membershipTiers={membershipTiers}
                communityTag={communityTag}
                categories={categories}
                onChange={(data) => {
                  formDataRef.current = data;
                  // Restart the quiet period; the save fires once typing stops.
                  autosave.schedule();
                  setPaidIntent(
                    !!data.tiers?.some((tier: { price: string }) => (parseFloat(tier.price) || 0) > 0) ||
                    !!data.donation?.enabled,
                  );
                }}
                showErrors={showErrors}
                hideVisibility={!v2 || effectiveOwnership !== "community"}
                /* Per-tier member pricing. A community-owned event: the
                   leaders' prices. A host's own event submitted here: their
                   discount for this community's members (its public tiers),
                   approved with the listing. Off on a personal-only surface
                   (an embed site with no community listing), where there is
                   no community to price for, unless the host draws the
                   pricing step as sections: that layout carries the Ticket
                   extras section, whose member prices are the host's to
                   offer. See user-owned-member-pricing.md in the backend repo. */
                showMemberPricing={ticketsSections || effectiveOwnership === "community" || ownershipMode !== "personalOnly"}
                memberPricingScope={effectiveOwnership === "community" ? "community" : "seller"}
                communityName={communityName}
                initialData={draftInitial}
                stripeStatusOverride={stripeStatusOverride}
                /* The house terms, when the community publishes them: the
                   settings step states them instead of asking the host to
                   choose. See EventCreateWizardCommunity.refundBands. */
                houseRefundBands={community.refundBands ?? null}
                {...(community.refundTitle ? { houseRefundTitle: community.refundTitle } : {})}
              />
            )}
          </div>

      {/* The commission: informational only, same as product-management-ui's
          wizard (cobuntu-product-management-ui#163) -- a plain header, never
          a toggle; the breakdown below always renders once there is
          something to show. */}
      <StepPane active={step === "listing"} direction={direction}>
        <div>
          {/*
            No repeated title/subtitle box here -- it used to render
            t("stepListingTitle")/t("stepListingSubtitle") in a bordered box
            right below a page header that ALREADY shows those same two
            strings (stepHeaderKeys("listing") resolves to the identical
            keys). The flow-explainer cards inside PackagePicker now carry
            the one thing a page header can't say -- what happens to THIS
            submission -- so there is nothing left for a redundant box to
            add. Mirrors the identical fix in product-management-ui.

            No local max-w either (used to be 560px): every sibling step
            fills the same width the wizard's own page frame provides --
            this was the only step narrower than its neighbors.
          */}

          {/*
            Always rendered, packages or not: PackagePicker itself shows the
            Cobuntu+Stripe fee breakdown even with an empty `packages` array
            (its own zero-packages branch + `emptyLabel`) -- a host on a tier
            with no published community terms still pays Cobuntu's and
            Stripe's cut, and used to see NOTHING about it because this step
            took a separate branch that rendered only the "hasn't published"
            note and never reached PackagePicker at all. Empty is legitimate
            and has to SAY so: the community proposes the rate at review.
          */}
          <div>
            <PackagePicker
              packages={packages}
              value={packageId}
              onChange={setPackageId}
              communityName={communityName}
              emptyLabel={t("noPackagesNote", { community: communityName })}
              approval={{ requiresApproval: memberRequireApproval, reviewerLabel: communityName }}
              /*
               * The member seller fee as the backend charges it (Cobuntu
               * Premium Phase 3, management-ui-shared memberFeeFor): Cobuntu's
               * 2.5% plus about EUR 0.05 set per currency, Stripe's processing
               * ON TOP as its own line, and no Cobuntu fee at all for a
               * Premium seller. The fixed parts are in the currency the
               * tickets are priced in ("2.5% + £0.05", yen in whole yen).
               *
               * Not the community's `platformFeeRate`: that is Cobuntu's cut
               * of the commission (the ownership card), a different fee with
               * a different base. This used to read the all-in rate as
               * platformFeeRate + Stripe's 1.5%, as the product wizard did.
               */
              platformFee={memberFeeFor(formDataRef.current?.tiers?.[0]?.currency, { premium: sellerPremium === true })}
            />
          </div>
        </div>
      </StepPane>

          <StepPane active={step === "access" && !v2} direction={direction}>
            <ListingAccessStep
              kind="event"
              viewAccess={viewAccess}
              buyAccess={buyAccess}
              onChange={({ viewAccess: v, buyAccess: b }) => { setViewAccess(v); setBuyAccess(b); }}
              tiers={membershipTiers}
              communityName={communityName}
              disabled={creating}
            />
            </StepPane>

          {/* Host-defined steps. Mounted throughout, like the others, so an
              answer survives walking back and forth. */}
          {extraSteps.map((s) => (
            <StepPane key={s.id} active={step === s.id} direction={direction}>
              {s.render({
                value: extraValues[s.id],
                onChange: (next) => setExtraValues((prev) => ({ ...prev, [s.id]: next })),
                showErrors: !!extraErrors[s.id],
                disabled: creating,
              })}
            </StepPane>
          ))}

          {v2 && created && at === "created" && (
            <CreatedStep
              kind="event"
              name={created.name}
              preview={<EventPreview d={formDataRef.current} cover={created.cover} />}
              onViewPage={() => finishV2(hrefs.viewEvent(created.slug))}
              onManage={() => finishV2(hrefs.manageEvent(created.slug))}
            />
          )}
          {v2 && created && at === "live" && created.waiting && (
            <WaitingStep
              kind="event"
              name={created.name}
              communityName={communityName}
              preview={<EventPreview d={formDataRef.current} cover={created.cover} />}
              onManage={() => finishV2(hrefs.manageEvent(created.slug))}
            />
          )}
          {v2 && created && at === "live" && !created.waiting && (
            <LiveStep
              kind="event"
              name={created.name}
              communityName={communityName}
              preview={<EventPreview d={formDataRef.current} cover={created.cover} />}
              link={absoluteUrl(hrefs.viewEvent(created.slug))}
              onViewPage={() => finishV2(hrefs.viewEvent(created.slug))}
              onManage={() => finishV2(hrefs.manageEvent(created.slug))}
              onShare={() => shareLink(absoluteUrl(hrefs.viewEvent(created.slug)), created.name)}
            />
          )}
          {v2 && created && at === "package" && (
            packages.length > 0 ? (
              <PackageStep
                kind="event"
                itemName={created.name}
                communityName={communityName}
                packages={packages.map((p) => ({ id: p.id, name: p.name, rate: p.rate, description: p.description }))}
                tiers={pricedTiers(formDataRef.current)}
                value={packageId}
                onChange={setPackageId}
                fee={memberFeeFor(formDataRef.current?.tiers?.[0]?.currency, { premium: sellerPremium === true })}
                {...(hrefs.premium ? { onSeePremium: () => navigate(hrefs.premium!) } : {})}
              />
            ) : (
              <p className="mt-6 text-sm opacity-70">{t("v2NoPackages", { community: communityName })}</p>
            )
          )}
          {v2 && created && at === "sent" && (
            <RequestSentStep
              kind="event"
              name={created.name}
              communityName={communityName}
              packageName={packages.find((p) => p.id === packageId)?.name ?? communityName}
              packageRate={packages.find((p) => p.id === packageId)?.rate ?? 0}
              packageSub={created.name}
              onManage={() => finishV2(hrefs.manageEvent(created.slug))}
              onManageListing={() => finishV2(hrefs.reviewListing(created.slug))}
            />
          )}
      </div>

      {v2 && <V2Footer {...v2FooterProps()} />}

      {/* Desktop footer: note + right-aligned actions, pinned to the bottom. */}
      {!v2 && (
      <div className="csb-scroll-shell hidden md:block fixed bottom-0 right-0 left-0 md:left-[var(--app-sidebar-w,0px)] z-40 border-t border-current/10" style={{ background: "color-mix(in srgb, var(--bg-color) 92%, transparent)", backdropFilter: "blur(10px)" }}>
        <div className="mx-auto flex max-w-[var(--container-max-width,80rem)] items-center justify-between gap-4 px-8 py-3">
          {/* `min-w-0`: the prose yields when the bar runs out of room. */}
          <p className="min-w-0 text-[12.5px] opacity-60">
            {needsPackage && step === "listing"
              ? t("notePickArrangement")
              : step === "resume"
              ? t("noteDrafts")
              : listsImmediately ? t("noteListsNow", { community: communityName }) : t("noteReviewed")}
          </p>
          <div className="flex shrink-0 items-center gap-2.5">
            {previousStep(steps, step) ? (
              <WizardButton onClick={goBack} disabled={creating}>{t("back")}</WizardButton>
            ) : (
              /* Step one has no Back, so it gets a way out. */
              <WizardButton onClick={cancel} disabled={creating}>{t("cancel")}</WizardButton>
            )}
            {step === "resume" && (
              <WizardButton primary onClick={startSomethingNew} disabled={creating}>
                {t("draftStartNewEvent")}
              </WizardButton>
            )}
            {!onFinalStep && step !== "resume" && (
              <WizardButton primary onClick={goNext} disabled={creating || extraIncomplete}>{t("next")}</WizardButton>
            )}
            {onFinalStep && submitActions.map((a) => (
              <WizardButton
                key={a.kind}
                primary={a.primary}
                onClick={() => handleSubmit(a)}
                disabled={creating || blocksListing(a)}
              >
                {creating ? t("creating") : t(a.kind)}
              </WizardButton>
            ))}
          </div>
        </div>
      </div>
      )}

      {/* Mobile sticky bar: one row, same order, equal shares. */}
      {!v2 && (
      <div
        className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-current/10 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
        style={{ background: "color-mix(in srgb, var(--bg-color) 92%, transparent)", backdropFilter: "blur(10px)" }}
      >
        <div className="flex items-stretch gap-2">
          <div className="flex-1 min-w-0">
            {previousStep(steps, step) ? (
              <WizardButton onClick={goBack} disabled={creating}>{t("back")}</WizardButton>
            ) : (
              <WizardButton onClick={cancel} disabled={creating}>{t("cancel")}</WizardButton>
            )}
          </div>
          {step === "resume" && (
            <div className="flex-1 min-w-0">
              <WizardButton primary onClick={startSomethingNew} disabled={creating}>
                {t("draftStartNewEvent")}
              </WizardButton>
            </div>
          )}
          {!onFinalStep && step !== "resume" && (
            <div className="flex-1 min-w-0">
              <WizardButton primary onClick={goNext} disabled={creating || extraIncomplete}>{t("next")}</WizardButton>
            </div>
          )}
          {onFinalStep && submitActions.map((a) => (
            <div key={a.kind} className="flex-1 min-w-0">
              <WizardButton
                primary={a.primary}
                onClick={() => handleSubmit(a)}
                disabled={creating || blocksListing(a)}
              >
                {creating ? t("creating") : t(a.kind)}
              </WizardButton>
            </div>
          ))}
        </div>
      </div>
      )}

        </>
      )}

      {created && !v2 && (
        <>
          {itemPricesNotSaved && (
            <FormNoticeBanner
              className="mb-6"
              title={t(itemPricesNotSaved === "notListed" ? "memberPricesNotListedTitle" : "memberPricesNotSavedTitle")}
              body={t(itemPricesNotSaved === "notListed" ? "memberPricesNotListedBody" : "memberPricesNotSavedBody")}
            />
          )}
          {donationsSaveFailed && (
            <FormNoticeBanner
              className="mb-6"
              title={t("donationsNotSavedTitle")}
              body={t("donationsNotSavedBody")}
              actionHref={effectiveOwnership === "personal" ? hrefs.connectStripe : undefined}
              actionLabel={effectiveOwnership === "personal" ? t("connectStripe") : undefined}
              actionNewTab={connectInNewTab}
            />
          )}
          <CreatedModal
            open
            kind="event"
            outcome={created.outcome}
            name={created.name}
            viewHref={hrefs.viewEvent(created.slug)}
            manageHref={hrefs.manageEvent(created.slug)}
            /* The listing review thread, where the request is tracked and its terms negotiated. */
            reviewHref={hrefs.reviewListing(created.slug)}
            createAnotherHref={hrefs.createAnother}
            onNavigate={navigate}
          />
        </>
      )}
      </div>
    </>
  );
}

// ─── Creation wizard v2 helpers (T-445) ─────────────────────────────────

/** v1 draft steps (and v2's own) to where a v2 draft reopens. */
function v2StepFromStored(stored: string | null): string {
  switch (stored) {
    case "ownership": return "ownership";
    case "commerce": case "members": case "tickets": return "tickets";
    // Events have no access step any more (16 Dec 2026): a draft left there reopens
    // on tickets, the last form step. Guest list and location visibility are set
    // from the event's Settings drawer in Manage.
    case "settings": case "access": case "listing": return "tickets";
    default: return "details";
  }
}

const V2_SHORT: Record<string, string> = {
  resume: "stepResumeTitle", ownership: "v2ShortOwnership", details: "v2ShortDetails", tickets: "v2ShortTickets", access: "v2ShortAccess",
  created: "v2ShortCreated", live: "v2ShortLive", package: "v2ShortPackage", sent: "v2ShortSent",
};
function v2Short(step: string): string {
  return V2_SHORT[step] ?? "v2ShortDetails";
}
const V2_SUB: Record<string, string> = { resume: "stepResumeSubtitle", details: "v2DetailsSub", tickets: "v2TicketsSub", access: "v2AccessSub" };
/** Steps that get the tilted-badge title (the after-create steps have their own hero). */
const V2_TITLED = new Set(["resume", "ownership", "details", "tickets", "package"]);
/** Steps that show the event form. */
const V2_FORM = new Set(["details", "tickets"]);

function v2Icon(step: string, size = 16) {
  const Icon = step === "resume" ? History : step === "ownership" ? Users : step === "tickets" ? Ticket
    : step === "package" ? Store : step === "sent" ? Send : step === "created" || step === "live" ? Check : Calendar;
  return <Icon size={size} strokeWidth={2.2} />;
}

function v2NextOf(steps: readonly string[], step: string): string | null {
  const i = steps.indexOf(step);
  return i >= 0 && i < steps.length - 1 ? steps[i + 1]! : null;
}

/**
 * The event the way guests will see it: its cover as the server saved it
 * (its picture, or its made cover), beside what the host just filled in.
 */
function EventPreview({ d, cover }: { d: EventFormData | null; cover: CoverEvent }) {
  const noTime = useEventT("eventsUi.manageUi.eventCard")("noTime");
  if (!d) return null;
  const when = !d.dateTba && d.startDate ? new Date(d.startDate) : null;
  const where = d.physicalLocation?.trim();
  return (
    <div className="flex gap-4 rounded-2xl bg-white p-4 shadow-sm">
      <span className="h-[150px] w-[150px] flex-none overflow-hidden rounded-xl" aria-hidden="true">
        <ListingCover listing={cover} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
        <span className="text-2xl font-semibold leading-tight text-zinc-900" style={{ fontFamily: "var(--heading-font, inherit)" }}>{d.name}</span>
        {when && (
          <span className="text-sm font-semibold text-zinc-900">
            {when.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
            <span className="block text-xs font-normal text-zinc-500">{d.timeTba ? noTime : <>{d.startTime}–{d.endTime}</>}</span>
          </span>
        )}
        {where && <span className="text-sm text-zinc-700">{where}</span>}
      </div>
    </div>
  );
}

function absoluteUrl(path: string): string {
  try {
    return typeof window === "undefined" ? path : new URL(path, window.location.origin).toString();
  } catch {
    return path;
  }
}

function shareLink(url: string, title: string) {
  if (typeof navigator === "undefined") return;
  if (navigator.share) void navigator.share({ url, title }).catch(() => undefined);
  else void navigator.clipboard?.writeText(url).catch(() => undefined);
}

/** The form's tiers (major units, as typed) for the package step's comparison. */
function pricedTiers(d: EventFormData | null) {
  return (d?.tiers ?? []).map((tier, i) => {
    const currency = ((tier as { currency?: string }).currency || "EUR").toUpperCase();
    const digits = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
    return {
      id: String(i),
      name: tier.name,
      priceMinor: Math.round((parseFloat(tier.price) || 0) * 10 ** digits),
      currency,
    };
  });
}

interface V2FooterProps {
  note: ReactNode;
  left?: ReactNode;
  right?: ReactNode;
}

/** v2's footer: the same pinned bar as v1, with the step's own actions. */
function V2Footer({ note, left, right }: V2FooterProps) {
  return (
    <>
      <div className="csb-scroll-shell hidden md:block fixed bottom-0 right-0 left-0 md:left-[var(--app-sidebar-w,0px)] z-40 border-t border-current/10" style={{ background: "color-mix(in srgb, var(--bg-color) 92%, transparent)", backdropFilter: "blur(10px)" }}>
        <div className="mx-auto flex max-w-[var(--container-max-width,80rem)] items-center justify-between gap-4 px-8 py-3">
          <p className="min-w-0 text-[12.5px] opacity-60">{note}</p>
          <div className="flex shrink-0 items-center gap-2.5">{left}{right}</div>
        </div>
      </div>
      {(left || right) && (
        <div
          className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-current/10 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
          style={{ background: "color-mix(in srgb, var(--bg-color) 92%, transparent)", backdropFilter: "blur(10px)" }}
        >
          <div className="flex items-stretch gap-2">
            {left && <div className="flex-1 min-w-0">{left}</div>}
            {right && <div className="flex-1 min-w-0">{right}</div>}
          </div>
        </div>
      )}
    </>
  );
}

function cnJoin(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/*
 * v2's look on the form steps: the form's rows become white cards with a
 * hairline, and section labels read in sentence case. Scoped to .cw2-form so the
 * classic (v1) form that host apps restyle keeps its own classes and look: the
 * host-app contract tests find blocks by p.uppercase, so the class stays in
 * EventForm and only this v2 scope reads it in sentence case. Buttons keep their
 * design: nothing here matches a WizardButton or the form's own buttons, only rows.
 * The step banners (emui-ib / emui-tip hooks in banners.tsx) and the row icon
 * wells go neutral grey here, for the same reason.
 */
const V2_FORM_CSS = `
.themed-event-form .cw2-form .bg-white{background-color:var(--mg-paper,#fff)!important}
.cw2-form .rounded-2xl.bg-zinc-50{background:var(--mg-paper,#fff)!important;border:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent);border-radius:14px;box-shadow:none!important;transform:none!important;transition:border-color .15s ease}
.cw2-form .rounded-2xl.bg-zinc-50.border-dashed{border-style:dashed;border-color:color-mix(in srgb,var(--mg-ink,#151515) 16%,transparent)}
.cw2-form button.rounded-2xl.bg-zinc-50:hover,.cw2-form [role=button].rounded-2xl.bg-zinc-50:hover{border-color:color-mix(in srgb,var(--mg-ink,#151515) 20%,transparent)}
.cw2-form .uppercase{text-transform:none!important;letter-spacing:normal!important}
.cw2-form p.uppercase.text-zinc-400{color:color-mix(in srgb,var(--mg-ink,#151515) 44%,transparent);font-size:12.5px;font-weight:500}
.cw2-form .emui-ib,.cw2-form .emui-tip{background:color-mix(in srgb,var(--mg-ink,#151515) 4%,transparent)!important;border:0!important;border-radius:14px}
.cw2-form .emui-ib-ico,.cw2-form .emui-tip-ico{background:color-mix(in srgb,var(--mg-ink,#151515) 6%,transparent)!important;color:color-mix(in srgb,var(--mg-ink,#151515) 64%,transparent)!important}
.cw2-form .emui-ib-title,.cw2-form .emui-tip-title{color:var(--mg-ink,#151515)!important}
.cw2-form .emui-tip-body{color:color-mix(in srgb,var(--mg-ink,#151515) 64%,transparent)}
.cw2-form span.rounded-full.bg-amber-100.shrink-0.h-\\[30px\\]{background:color-mix(in srgb,var(--mg-ink,#151515) 6%,transparent);color:color-mix(in srgb,var(--mg-ink,#151515) 64%,transparent)}
.cw2-form p.rounded-full.bg-amber-50{background:none;padding-left:0;padding-right:0}
@media (prefers-reduced-motion:reduce){.cw2-form *{transition:none!important}}
`;

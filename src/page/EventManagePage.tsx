"use client";

import * as React from "react";
import { SectionsNav, type ExtraViewKey, type ExtraViewTab, type ViewKey } from "./sections/SectionsNav";
import { ViewTransition } from "./ViewTransition";
import { storefrontListing } from "./helpers";
import { DetailsView } from "./views/DetailsView";
import { EventActionsBar } from "./sections/EventActionsBar";
import { PricingView } from "./views/PricingView";
import { HostsView } from "./views/HostsView";
import { AgendaView } from "./views/AgendaView";
import { AttendeesView } from "./views/AttendeesView";
import { ListingsView } from "./views/ListingsView";
import { CommunitiesView, type CommunitiesListHere } from "./views/CommunitiesView";
import { UpdatesView } from "./views/UpdatesView";
import { EventActivityTab } from "../components/activity/EventActivityTab";
import { IntegrationsTab } from "../integrations/IntegrationsTab";
import { getEventManagementConfig, useEventManageClient } from "../config";
import { PartnerSharedRoutes } from "../client/PartnerSharedRoutes";
import { EventManageHeader, type EventManageHeaderProps } from "./EventManageHeader";
import { ManageAccessGrid, MANAGE_DEPTH_CLASS, MANAGE_DEPTH_CSS } from "@cobuntu/management-ui-shared";
import { eventManageAccess, eventManageState } from "./manageAccess";
import { eventHeaderMeta } from "./headerMeta";
import { ManageAccessProvider, useCan, useCanCheckIn } from "../lib/manageAccess";
import { SignupCard } from "../signup/SignupCard";
import { OpenSignupWindow } from "../signup/OpenSignupWindow";
import { InterestListWindow } from "../signup/InterestListWindow";
import { signupApi } from "../signup/api";
import { CheckInCard } from "../checkIn/CheckInCard";
import { DoorMode } from "../checkIn/DoorMode";
import { getEventT } from "../create-wizard/i18n";
import type { RenderShareQr } from "../components/ShareModal";
import { ListingContextRow, listingContextOf } from "./sections/ListingContextRow";

/**
 * THE event manage page. One implementation, both apps.
 *
 * It used to live in the admin app's own _components/, which is the whole
 * reason the two apps drifted: the package exported a KIT (forms, modals,
 * drawers) and never the PAGE, so the community app composed its own simpler
 * one from the same parts and nothing forced the two to converge. Admin's got
 * months of refinement; the other didn't.
 *
 * WHAT THE HOST APP STILL OWNS, deliberately:
 *
 *   the URL      `view` / `onViewChange`. The admin app keeps its ?view= query
 *                param; the community app may want a path segment. Owning the
 *                router here would force one on both.
 *   the chrome   `header` and `skeleton` are slots. Each app's page header is
 *                part of ITS shell, not of this page.
 *   the hubs     which communities the viewer belongs to comes from auth in
 *                one app and membership context in the other.
 *
 * Everything else — the tabs, the views, the edit rows, the modals — is here,
 * so a change lands in both apps or neither.
 */

export type { ViewKey, ExtraViewKey };

/** A host-app tab: where it sits, its label, and what it shows. */
export interface ExtraView extends ExtraViewTab {
  content: React.ReactNode;
}

/**
 * Which tabs this viewer gets.
 *
 * ACTIVITY IS FOR EVERY HOST (decided 25 Nov 2026). It used to be a
 * moderator-only tab, kept from hosts, and a co-host running an event (seen
 * live on Finance Social Club) could not see who registered, cancelled or
 * paid on their own event. The log is the event's own history, the backend
 * already lets any host read it (canReadItem), so every viewer of this page
 * gets it: hosts and co-hosts, leaders, carrying communities, staff.
 *
 * `forceModerator` and `isLeader` no longer change the tab set; they stay on
 * the signature because callers pass them and forceModerator still matters to
 * the page (the after-the-event edit lock, the read-only note).
 */
export function visibleViews(opts: {
  event: any;
  viewerUserId?: string | null;
  /** Host app override — the admin app is a moderation surface by definition. */
  forceModerator?: boolean;
  /**
   * The viewer leads the community this page is under. Only widens the TAB set
   * (a leader gets Activity even when they also host); unlike forceModerator
   * it does not lift the after-the-event edit lock or change the read-only note.
   */
  isLeader?: boolean;
  /**
   * Whether the host is passing a Ledger panel.
   *
   * A parameter rather than a read of the slot: this function is exported and
   * tested on its own, away from any rendered tree.
   */
  hasLedger?: boolean;
  /** The host passed a Referrals slot, so the tab can appear. */
  hasReferrals?: boolean;
  /** The host passed a Reviews slot (event reviews), so the tab can appear. */
  hasReviews?: boolean;
  /**
   * The viewer works on this event (not a carrying community's leader or a
   * reviewer): the backend refuses those the Integrations tab.
   */
  hasIntegrations?: boolean;
}): ViewKey[] {
  /*
   * "details" MUST be here, not only in the nav's SECTIONS list. SectionsNav
   * renders the intersection of the two, so a tab added in one place and not
   * the other is silently dropped -- which is what happened on the product side
   * and made editing unreachable in production.
   */
  // "listings" absent: Overview carries them. The key still resolves, so an
  // existing ?view=listings link keeps working rather than falling through.
  /*
   * Written in the same order as the nav's SECTIONS so the two lists read
   * alike. SECTIONS is still what ORDERS the strip; this decides WHETHER.
   */
  const base: ViewKey[] = [
    // "pricing" rides with "details": same audience, same permission. Both
    // MUST be listed here as well as in the nav's SECTIONS array -- see the
    // note there.
    // Communities second: where it sells, right after how it is doing.
    "overview", "communities", "details", "pricing",
    "hosts", "attendees",
    // Host slots (the host app passes the panel): listed HERE as well as in SECTIONS.
    ...(opts.hasReferrals ? (["referrals"] as ViewKey[]) : []),
    ...(opts.hasReviews ? (["reviews"] as ViewKey[]) : []),
    "agenda",
    // A host slot too; after the people and the plan, money is the outcome.
    ...(opts.hasLedger ? (["ledger"] as ViewKey[]) : []),
    ...(opts.hasIntegrations ? (["integrations"] as ViewKey[]) : []),
  ];
  return [...base, "activity"];
}

export interface EventManagePageProps {
  /**
   * What the Overview tab renders: the host app's `<ManageOverview>`.
   *
   * A slot rather than something this package builds, so the dashboard can use
   * the current shared package while this one keeps its own pin.
   */
  overviewSlot?: React.ReactNode;
  /**
   * The Ledger tab: every money movement for this event.
   *
   * A slot like the Overview, so this package's shared pin stays independent of
   * the dashboard's. Absent means the tab does not appear -- a host on an older
   * pin shows one tab fewer, not a tab opening onto nothing.
   */
  ledgerSlot?: React.ReactNode;
  /** The Referrals tab. A slot like the ledger: the host fetches and renders it. */
  referralsSlot?: React.ReactNode;
  /**
   * The Reviews tab (event reviews: read, reply, hide, turn off). A slot like
   * the ledger: the host app fetches and renders it, so its API and copy live
   * with the rest of the reviews UI.
   */
  reviewsSlot?: React.ReactNode;
  /**
   * The Share modal's "QR code" row: the host app draws the shared link as
   * its branded QR code (Download, Share). A render function because the link
   * is built here, and the code is passed it verbatim. Absent means the modal
   * has no QR row.
   */
  renderShareQr?: RenderShareQr;
  communityTag: string;
  /** Slug or id, whichever the host app routes on. */
  eventId: string;
  /** The loaded event. The host app owns the fetch so it can gate the route. */
  event: any;
  /**
   * True when this is the host's OWN event (no owning community) with an
   * open submission (pending, live or paused) in `communityTag`. The host
   * app knows the listing status; the event payload here does not carry it.
   * Turns on the seller's member pricing (memberPricingScope "seller").
   * See docs/features/user-owned-member-pricing.md in the backend repo.
   */
  sellerMemberPricing?: boolean;
  /** Re-fetch after a mutation. */
  onUpdate: () => void | Promise<void>;
  onDelete: () => void | Promise<void>;
  showToast: (msg: string) => void;

  view: ViewKey | ExtraViewKey;
  // Method syntax on purpose: the apps pass handlers typed for ViewKey alone,
  // and a property type would refuse them now that extra keys exist.
  onViewChange(v: ViewKey | ExtraViewKey): void;
  /**
   * Tabs the host app adds to the strip, each after the package tab it names
   * (tejahouse.com's Lineup, after Agenda). The host owns the content and the
   * label; the package only places the tab and shows its content when chosen.
   * Keys start "host:" so they can never shadow a package tab. Omitted (the
   * apps), the strip is unchanged.
   */
  extraViews?: readonly ExtraView[];

  /**
   * The event's date and place are held by something outside this page, and
   * this note says where they change. Details shows both rows without their
   * edit buttons and the note under them. tejahouse.com passes it while a
   * venue booking holds the event: the date moves through the booking, and
   * the backend drops date and place edits then too (VenueBookingGuard).
   * Omitted (the apps), the rows edit as before.
   */
  dateAndPlaceHeld?: React.ReactNode;

  /**
   * The Details card's "Event is published" line. Default true. False drops
   * only that line, for a host app whose own header already says the event is
   * live; "Not published yet" and what is missing still show.
   */
  publishedNote?: boolean;

  /**
   * The event's group chat on the Overview (tile, capacity notice, create
   * window). Default true. False for a host site without the app's chats
   * (tejahouse.com): nothing is fetched or drawn.
   */
  groupChat?: boolean;

  /**
   * The "Listed on <community>" row above the quick actions (ListingContextRow),
   * on a member's event opened inside a community that carries it. Default
   * true. Pass false where the page is NOT inside a community: the platform
   * host (app.cobuntu.com), whose backing community is a placeholder, so the
   * row would name a community the viewer is not in. The row also needs
   * `headerProps.viewer` to recognise this community's leaders.
   */
  listingRow?: boolean;

  /**
   * The raised look (T-533): the page root's depth class and its stylesheet.
   * Default true. False renders the page flat, for a host app that draws its
   * own surfaces (tejahouse.com styles the cards through the data-emui hooks).
   */
  raised?: boolean;

  /**
   * The shared header's inputs. Preferred over `header`: passing these gets
   * both apps the SAME breadcrumbs, icons and buttons, which is the whole
   * point — a slot per app is how the two headers diverged in the first place.
   */
  /**
   * The Communities tab's listing manager (under "Add a community or review
   * requests"). The community app passes its own for a member's event.
   * Omitted, the package's ListingsView.
   */
  communitiesSlot?: React.ReactNode;
  /**
   * The Communities tab offers the community whose app this is: ask to list
   * it there, or list it now for someone who runs its listings. Omitted (the
   * admin), the tab only lists.
   */
  communitiesListHere?: CommunitiesListHere;
  headerProps?: EventManageHeaderProps;

  /** Escape hatch for a genuinely app-specific header. Wins over headerProps. */
  header?: React.ReactNode;

  /** Communities the viewer belongs to, for the Listings tab. */
  hubs?: React.ComponentProps<typeof ListingsView>["hubs"];

  viewerUserId?: string | null;
  /** True on inherently-moderation surfaces (the admin app). */
  forceModerator?: boolean;
  /** The viewer leads this community: a host who leads still gets the leader tabs. See visibleViews. */
  isLeader?: boolean;
  /**
   * May this viewer CHANGE the event, as opposed to merely open this page?
   *
   * Send the backend's `viewerCanEdit`. It is resolved by the same predicate
   * the write endpoints enforce, so the interface and the server agree about
   * what will be accepted.
   *
   * False renders the page read-only: every editing surface stops opening, and
   * a banner explains why and where to go instead. Used for a leader of a
   * community that CARRIES someone else's event — they may look at it, and the
   * terms are changed through the listing conversation, not here.
   *
   * DEFAULTS TRUE so existing consumers are unchanged.
   */
  canEdit?: boolean;
  /**
   * The viewer is a community leader reviewing a PENDING listing request. They
   * may look at the event (Overview, Details, Pricing, Agenda, Reviews) but the
   * people and money tabs stay private to the host: those tabs remain in the
   * strip, locked, and open a card saying so. The BACKEND refuses the same
   * reads regardless; this only makes the page say it instead of showing
   * errors.
   */
  reviewerMode?: boolean;
  /** Where the locked card's button goes: back to the request being reviewed. */
  onReviewerBack?: () => void;
}

/** Tabs a reviewer may not read: the roster, the team, the money, the log. */
export const REVIEWER_LOCKED_VIEWS: readonly ViewKey[] = ["hosts", "attendees", "ledger", "activity", "referrals"];

export function EventManagePage({
  overviewSlot,
  ledgerSlot,
  referralsSlot,
  reviewsSlot,
  renderShareQr,
  communityTag,
  eventId,
  event,
  sellerMemberPricing,
  onUpdate,
  onDelete,
  showToast,
  view: requestedView,
  onViewChange,
  headerProps,
  header,
  communitiesSlot,
  communitiesListHere,
  hubs,
  viewerUserId,
  forceModerator,
  isLeader,
  // Defaults true: every consumer that has not been taught about this renders
  // exactly as it did before, and read-only is opt-in by the page that knows
  // it is showing someone else's event.
  canEdit = true,
  reviewerMode = false,
  onReviewerBack,
  extraViews,
  dateAndPlaceHeld,
  publishedNote = true,
  groupChat = true,
  listingRow = true,
  raised = true,
}: EventManagePageProps) {
  // Touch the config early so a host app that forgot the provider fails here,
  // loudly, rather than three views deep on a fetch.
  getEventManagementConfig();

  // `canEdit` before the ended rule: a past event still has its sales to read.
  const hasIntegrations = canEdit && !reviewerMode;
  const allowed = React.useMemo(
    () => visibleViews({ event, viewerUserId, forceModerator, isLeader, hasLedger: !!ledgerSlot, hasReferrals: !!referralsSlot, hasReviews: !!reviewsSlot, hasIntegrations }),
    [event, viewerUserId, forceModerator, isLeader, ledgerSlot, referralsSlot, reviewsSlot, hasIntegrations],
  );

  // A ?view= the viewer may not use falls back rather than rendering an empty
  // frame — URLs get shared between people with different roles.
  /*
   * "listings" is the Communities tab's old key: a saved ?view=listings link,
   * a listing page linking back, a notification, all land on Communities rather
   * than falling through to Overview.
   */
  // A host tab is shown whenever the host passes it: the host decided who sees
  // it. The package's own tab logic below then runs on Overview, unseen.
  const activeExtra = extraViews?.find((x) => x.key === requestedView);
  const view = (activeExtra ? "overview" : requestedView) as ViewKey;
  const wanted: ViewKey = view === "listings" ? "communities" : view;
  const active: ViewKey = allowed.includes(wanted) ? wanted : "overview";
  const navActive: ViewKey | ExtraViewKey = activeExtra ? activeExtra.key : active;

  const isPublished = React.useMemo(() => {
    // This community's row, not whichever came first (Premium multi-community).
    const listing = storefrontListing(event, communityTag);
    return !!listing && !listing.isHidden && listing.status === "ACTIVE";
  }, [event, communityTag]);

  const lockedViews = reviewerMode ? REVIEWER_LOCKED_VIEWS : undefined;

  // Door check-in (T-516): door mode over the page, opened from the Overview
  // card or the Attendees tab; "scan" opens the camera straight away.
  const [door, setDoor] = React.useState<null | "list" | "scan">(null);

  let content: React.ReactNode;
  switch (reviewerMode && REVIEWER_LOCKED_VIEWS.includes(active) ? "__locked" : active) {
    case "__locked":
      content = <ReviewerLockedCard view={active} onBack={onReviewerBack} />;
      break;
    case "hosts":
      // The panel's Access list describes the tabs this page actually gives a host.
      content = <HostsView event={event} communityTag={communityTag} eventId={eventId} onUpdate={onUpdate} showToast={showToast} hostViews={allowed} />;
      break;
    case "agenda":
      content = <AgendaView event={event} communityTag={communityTag} eventId={eventId} showToast={showToast} />;
      break;
    case "attendees":
      content = (
        <AttendeesView
          event={event}
          communityTag={communityTag}
          eventId={eventId}
          isPublished={isPublished}
          isPast={event?.endDate ? new Date(event.endDate) < new Date() : false}
          onUpdate={onUpdate}
          showToast={showToast}
          onOpenDoor={reviewerMode ? undefined : () => setDoor("list")}
        />
      );
      break;
    // The old "listings" key arrives here as "communities" (see `wanted`).
    case "communities":
      content = <CommunitiesView event={event} communityTag={communityTag} onUpdate={onUpdate} showToast={showToast} hubs={hubs} manageSlot={communitiesSlot} listHere={communitiesListHere} canEdit={canEdit} reviewerMode={reviewerMode} onReviewerBack={onReviewerBack} />;
      break;
    case "integrations":
      content = (
        <IntegrationsTab
          event={event}
          communityTag={communityTag}
          showToast={showToast}
          onOpenAttendees={() => onViewChange("attendees")}
        />
      );
      break;
    case "activity":
      content = <EventActivityTab event={event} communityTag={communityTag} />;
      break;
    case "updates":
      content = <UpdatesView communityTag={communityTag} eventId={eventId} showToast={showToast} />;
      break;
    /*
     * DETAILS keeps every prop the old Overview had. Same view, renamed and
     * moved second.
     */
    case "details":
      content = (
        <DetailsView
          event={event}
          communityTag={communityTag}
          eventId={eventId}
          isPublished={isPublished}
          onUpdate={onUpdate}
          onDelete={onDelete}
          showToast={showToast}
          sellerMemberPricing={sellerMemberPricing}
          dateAndPlaceHeld={dateAndPlaceHeld}
          publishedNote={publishedNote}
        />
      );
      break;

    case "pricing":
      content = (
        <PricingView
          event={event}
          communityTag={communityTag}
          eventId={eventId}
          onUpdate={onUpdate}
          showToast={showToast}
          sellerMemberPricing={sellerMemberPricing}
        />
      );
      break;

    case "ledger":
      /* A slot, like the Overview -- the host fetches it. */
      content = ledgerSlot ?? null;
      break;

    case "reviews":
      content = reviewsSlot ?? null;
      break;
    case "referrals":
      /* A slot too: the host owns the API client and the clipboard. */
      content = referralsSlot ?? null;
      break;

    case "overview":
    default:
      /*
       * A SLOT, not a component this package owns.
       *
       * The dashboard is ManageOverview in @cobuntu/management-ui-shared.
       * Importing it here would tie this package's shared pin to the
       * dashboard's, as a side effect of adding a tab. Both host apps already
       * run the current shared package, so they render it and pass it in --
       * the same shape as the community app keeping its own tab strip.
       *
       * Omitted, the tab renders nothing rather than crashing an un-updated
       * host.
       */
      content = overviewSlot ?? null;
  }

  /*
   * AN ENDED EVENT IS READ-ONLY.
   *
   * Derived ONCE and fed to the provider, rather than remembered by each
   * surface. Every view and modal already asks `useCanEdit()`, so one rule
   * here locks the description, the pricing tab, the tier editors and the
   * quick-edit modals together -- and a view added later inherits it instead
   * of having to know about it.
   *
   * The event card already dimmed its own rows once an event was past, so the
   * intent existed; it just stopped at that card. Pricing was the surface that
   * made the gap obvious: repricing a ticket nobody can buy changes nothing a
   * buyer will ever see, while quietly disagreeing with what attendees
   * actually paid.
   *
   * Same definition the page already uses for the card: ended means an END
   * DATE in the past. An event with no dates is NOT past -- that is a listing
   * still being written, and it stays fully editable.
   *
   * `forceModerator` bypasses it, same as it already bypasses `visibleViews`
   * below. Without this, a superadmin opening Settings on any already-
   * concluded event -- routine, since they review events across communities
   * they don't personally run -- got a button that looked identical to every
   * other one and silently did nothing. No error, no toast: useCanEdit's
   * consumers just refuse to open. A moderator reviewing history still needs
   * to fix a wrong detail on a past event; "read-only" is for the host who
   * no longer gets to rewrite what attendees already paid for, not for the
   * person whose whole job here is oversight.
   *
   * Only STAFF bypass it. The admin app sets forceModerator for every
   * community leader, so an ended event stayed editable there while the
   * community app locked it for the same leader. When the app says who is
   * viewing (headerProps.viewer), its isSupport flag decides; without a
   * viewer, forceModerator still does, as before.
   */
  const hasEnded = event?.endDate ? new Date(event.endDate) < new Date() : false;
  const staff = headerProps?.viewer ? headerProps.viewer.isSupport === true : !!forceModerator;
  const effectiveCanEdit = canEdit && (!hasEnded || staff);

  /*
   * The access grid (You / You can / Listed on), filled in here from the event
   * so the apps need not compute it. It reads `effectiveCanEdit`, the same
   * truth the views enforce, so it never promises an edit the page refuses.
   * An app passes `viewer` in headerProps so leaders are recognised; without it
   * the grid still knows the creator and co-hosts.
   *
   * It sits at the top of the OVERVIEW tab, not in the header (10 Dec 2026):
   * the header says who owns it, when and where; what the viewer may do with
   * it is part of the overview of the thing, beside its figures. Only with the
   * package's own header: a custom `header` slot keeps its standalone notice.
   */
  const accessGrid = headerProps && !header
    ? (headerProps.accessGrid !== undefined
        ? headerProps.accessGrid
        : eventManageAccess(event, {
            viewer: headerProps.viewer ?? (viewerUserId ? { viewerUserId, communityTag } : null),
            forceModerator,
            canEdit: effectiveCanEdit,
            ended: hasEnded,
          }))
    : null;
  /*
   * The "Listed on" row's side. A community leader on a member's event gets
   * the listing's actions there, and Cancel event and Delete leave the quick
   * actions: they are the member's alone, and greyed tiles with no reason were
   * what confused leaders.
   */
  const rowViewer = headerProps?.viewer ?? (viewerUserId ? { viewerUserId, communityTag } : null);
  const listingSide = listingRow ? listingContextOf(event, communityTag, rowViewer)?.side ?? null : null;

  const computedState = headerProps?.state ?? eventManageState(event);
  const headerState = listingSide && (computedState === "live" || computedState === "paused") ? null : computedState;

  const openListings = headerProps?.onOpenListings ?? (allowed.includes("communities") ? () => onViewChange("communities") : undefined);

  return (
    /*
     * The nav sits OUTSIDE the provider's read-only effect on purpose: moving
     * between tabs is reading, not writing, and a read-only viewer is here
     * precisely to look around.
     */
    /*
     * Item roles: the manage payload's `viewerCapabilities` (the viewer's role
     * on this event, resolved by the backend) decides what each surface lets
     * them change. Absent on an older API: everything follows canEdit.
     */
    /*
     * `endedOnly`: read-only here ONLY because the event ended - the viewer
     * could edit it otherwise. Delete stays open for them (useCanDelete): an
     * ended event with no paid sales can be removed, and the backend refuses
     * one that had them.
     */
    // On a partner site, the shared pickers and editor call the contract (client/PartnerSharedRoutes).
    <PartnerSharedRoutes communityTag={communityTag} eventId={event?.id ?? eventId}>
    <ManageAccessProvider
      canEdit={effectiveCanEdit}
      capabilities={Array.isArray(event?.viewerCapabilities) ? event.viewerCapabilities : null}
      endedOnly={canEdit && hasEnded && !staff}
      serverCanDelete={typeof event?.viewerCanDelete === "boolean" ? event.viewerCanDelete : null}
    >
      {/* T-533: the raised look. Scoped to this root; windows mount on <body>, outside it.
          raised={false} leaves out both the class and the stylesheet, so nothing
          on the page is lifted and a host's own surface styles apply unopposed.
          data-emui="manage" is the stable scope for a host's stylesheet either way. */}
      <div className={raised ? MANAGE_DEPTH_CLASS : undefined} data-emui="manage">
        {raised && <style>{MANAGE_DEPTH_CSS}</style>}
        {/*
          * The shared header carries the event's state, owner, when and where,
          * filled in here from the event so the apps need not compute them.
          * It is handed the access grid only so it knows not to draw the
          * Your access card the grid replaces; the grid itself is drawn on the
          * Overview tab, below. A custom `header` slot knows none of this, so
          * it still gets the standalone notice.
          */}
        {header ?? (headerProps ? (
          <EventManageHeader
            {...headerProps}
            meta={headerProps.meta ?? eventHeaderMeta(event)}
            state={headerState}
            /*
             * The "Listed on" strip below names the owner and the listing's
             * state; saying both again in the header was redundant. A state the
             * strip does not show (draft, cancelled, ended) stays.
             */
            {...(listingSide ? { owner: null, relationship: null } : {})}
            accessGrid={accessGrid}
            accessGridOnOverview
            onOpenListings={openListings}
            access={
              headerProps.access !== undefined
                ? headerProps.access
                : !effectiveCanEdit
                  ? (hasEnded ? endedNoticeCopy() : readOnlyNoticeCopy(event, !!forceModerator))
                  : undefined
            }
          />
        ) : null)}
        {!effectiveCanEdit && !(headerProps && !header) && (
          <ReadOnlyNotice event={event} communityTag={communityTag} isPast={hasEnded} isModerator={!!forceModerator} />
        )}
        {listingRow && (
          <ListingContextRow
            event={event}
            communityTag={communityTag}
            viewer={rowViewer}
            onUpdate={() => { void onUpdate(); }}
            showToast={showToast}
            onListingClosed={headerProps?.onBack}
          />
        )}
        {/* Above the tabs: every action is one tap away on every tab. */}
        <EventActionsBar
          event={event}
          communityTag={communityTag}
          isPublished={isPublished}
          onUpdate={() => { void onUpdate(); }}
          onDelete={() => { void onDelete(); }}
          showToast={showToast}
          renderShareQr={renderShareQr}
          groupChat={groupChat}
          ownerActions={listingSide !== "community"}
        />
        <SectionsNav communityTag={communityTag} activeView={navActive} onViewChange={(v) => onViewChange(v)} visibleViews={allowed} lockedViews={lockedViews} extraViews={extraViews} />
        <ViewTransition viewKey={navActive}>
          {activeExtra ? activeExtra.content : active === "overview" && (accessGrid || !reviewerMode) ? (
            <div className="flex flex-col gap-5">
              {accessGrid && <ManageAccessGrid {...accessGrid} onOpenListings={openListings} />}
              {/* Tickets soon: while nothing is on sale yet (board TsManageOverview). */}
              {!reviewerMode && (
                <OverviewSignup event={event} communityTag={communityTag} showToast={showToast} onChanged={() => { void onUpdate(); }} />
              )}
              {/* T-516: between "You / You can / Listed on" and the numbers. */}
              {!reviewerMode && (
                <OverviewCheckIn
                  event={event}
                  onStart={() => setDoor("list")}
                  onScan={() => setDoor("scan")}
                  onSeeWhoCame={() => onViewChange("attendees")}
                />
              )}
              {content}
            </div>
          ) : content}
        </ViewTransition>
        {door && (
          <DoorMode
            event={event}
            communityTag={communityTag}
            startWith={door}
            onClose={(changed) => { setDoor(null); if (changed) void onUpdate(); }}
          />
        )}
      </div>
    </ManageAccessProvider>
    </PartnerSharedRoutes>
  );
}

/**
 * Says WHOSE event this is and where changes actually happen.
 *
 * A page that simply refuses to save reads as broken. Naming the owner and
 * pointing at the listing conversation makes it a relationship rather than a
 * malfunction: the community decides whether it carries this and on what
 * terms, and the host decides what it is.
 */
/**
 * What the read-only notice should say, and why it differs.
 *
 * TWO reasons a viewer lands here without edit rights, needing different words.
 *
 *   1. A MEMBER owns the event and this community merely carries it.
 *      `events.communityId` is null. Changes are the host's to make and the
 *      listing conversation is where to ask. This is the case the notice was
 *      originally written for.
 *
 *   2. THIS COMMUNITY owns the event (`events.communityId` is set) and the
 *      viewer simply lacks the role. `viewerOwnsEvent` returns false for every
 *      community-owned event by design, so edit rights come solely from
 *      EVENTS_MANAGE in the owning community. Without it a leader was shown
 *      "<member> runs this event. Your community carries it" about an event
 *      their own community owns and collects the money for, naming whoever
 *      happened to create the row. For a community's recurring events that is
 *      the same member every time. It reads as the platform having lost track
 *      of who owns what, and it points at a negotiation that does not exist.
 *
 * Exported and pure so it can be tested without the page's config providers,
 * the same shape as `visibleViews`.
 */
/**
 * Copy for an event that has simply finished, as opposed to one somebody else
 * owns. Two different reasons to be locked out deserve two different notices:
 * "ask a leader for permission" is wrong and a little insulting when the
 * actual answer is "this already happened".
 */
export function endedNoticeCopy(): { title: string; body: string } {
  const t = getEventT("eventsUi.manageUi.readOnlyNotice");
  return {
    title: t("endedTitle"),
    body: t("endedBody"),
  };
}

/**
 * `isModerator` (superadmin, or any other forceModerator viewer) changes the
 * BODY, never the fact of being locked out.
 *
 * The backend's rule is deliberate: superadmin reads, it does not write --
 * `EventController`'s `viewerCanEditOverride` never consults `isSuperadmin`,
 * because support can see where money went without being able to rewrite
 * somebody's event from the outside. That is correct and this notice should
 * not fight it by hiding itself.
 *
 * But the member-facing copy below tells the reader to go ask a community
 * leader for permission -- which is simply wrong advice for an operator
 * account with no leader relationship to appeal to, and reads as the
 * platform not knowing who it is talking to. A moderator gets told the true
 * reason instead: this is oversight, not an unlock request.
 */
export function readOnlyNoticeCopy(event: any, isModerator?: boolean): { title: string; body: string } {
  const ownerName =
    event?.hosts?.find((h: any) => h.role === "CREATOR")?.user?.name
    || event?.hosts?.[0]?.user?.name
    || null;
  const t = getEventT("eventsUi.manageUi.readOnlyNotice");

  if (isModerator) {
    return {
      title: t("moderatorTitle"),
      body: t("moderatorBody"),
    };
  }

  if (event?.communityId) {
    return {
      title: t("communityOwnsTitle"),
      body: t("communityOwnsBody"),
    };
  }

  return {
    title: ownerName ? t("hostRunsTitle", { name: ownerName }) : t("belongsToHostTitle"),
    body: t("carriedBody"),
  };
}

/**
 * WHO owns it, with their face on it.
 *
 * ── Why this is not a warning ───────────────────────────────────────────────
 *
 * It used to be an amber banner, and amber means SOMETHING IS WRONG. Nothing is
 * wrong here: the event simply belongs to someone else, which is a permanent
 * fact about it rather than a problem to resolve. Rendering a fact in the
 * colour of an error trains people to ignore the colour.
 *
 * ── Why it shows a face ─────────────────────────────────────────────────────
 *
 * The old version asserted ownership in prose without ever showing who. On a
 * page about one event, inside a community the reader belongs to, "your
 * community owns this" is abstract — the icon they recognise from the sidebar
 * is not. So the owner is identified the way they are everywhere else: their
 * image, their name.
 *
 * A community icon is SQUARE-ish and a person's photo is round, matching how
 * each is drawn everywhere else in the product. That is the one visual cue
 * telling the reader whether they are looking at an organisation or a person,
 * and it costs nothing to keep.
 */
export function readOnlyOwner(event: any): {
  kind: "community" | "person";
  name: string;
  imageUrl: string | null;
} | null {
  if (event?.communityId) {
    // The OWNING community, not merely a carrying one — an event can be listed
    // in several, and only one of them owns it.
    const owning = (event?.communities ?? []).find(
      (c: any) => c?.communityId === event.communityId || c?.community?.id === event.communityId,
    );
    const community = owning?.community ?? null;
    return {
      kind: "community",
      name: community?.name || getEventT("eventsUi.manageUi.readOnlyNotice")("yourCommunity"),
      imageUrl: community?.iconUrl ?? null,
    };
  }

  const creator = event?.hosts?.find((h: any) => h.role === "CREATOR") ?? event?.hosts?.[0];
  const user = creator?.user ?? null;
  if (!user) return null;
  return {
    kind: "person",
    name: user.name || user.usertag || getEventT("eventsUi.manageUi.readOnlyNotice")("theHost"),
    imageUrl: user.profileImage ?? null,
  };
}

function OwnerAvatar({ owner }: { owner: NonNullable<ReturnType<typeof readOnlyOwner>> }) {
  // Square for an organisation, round for a person.
  const shape = owner.kind === "community" ? "rounded-[10px]" : "rounded-full";

  if (owner.imageUrl) {
    return (
      <img
        src={owner.imageUrl}
        alt=""
        className={`h-10 w-10 shrink-0 object-cover ring-1 ring-black/5 ${shape}`}
      />
    );
  }
  // No image: the initial on a muted plate. Never a broken-image frame, and
  // never a blank circle, which reads as something that failed to load.
  return (
    <span
      aria-hidden="true"
      className={`grid h-10 w-10 shrink-0 place-items-center bg-zinc-100 text-[15px] font-medium text-zinc-500 ring-1 ring-black/5 ${shape}`}
    >
      {owner.name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

function ReadOnlyNotice({
  event, communityTag, isPast, isModerator,
}: { event: any; communityTag: string; isPast?: boolean; isModerator?: boolean }) {
  const { title, body } = isPast ? endedNoticeCopy() : readOnlyNoticeCopy(event, isModerator);
  const owner = readOnlyOwner(event);

  return (
    <div
      role="note"
      /*
       * NO dark: VARIANTS. Neither host app has a dark mode.
       *
       * Tailwind resolves `dark:` from prefers-color-scheme by default, so on a
       * machine set to dark these fired while every surface around them stayed
       * light. The banner looked broken to anyone whose OS was dark and correct
       * to everyone else, which is why it survived so long.
       */
      className="mb-4 flex items-start gap-3.5 rounded-xl border border-zinc-200 bg-white px-4 py-3.5"
    >
      {owner && <OwnerAvatar owner={owner} />}
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-medium text-zinc-900">{title}</p>
        <p className="mt-0.5 text-[12.5px] leading-relaxed text-zinc-500">{body}</p>
      </div>
    </div>
  );
}

/**
 * What a reviewer sees on a tab that is private to the host: one sentence of
 * why, and the way back to the request they are deciding on.
 */
export function ReviewerLockedCard({ view, onBack }: { view: ViewKey; onBack?: () => void }) {
  const t = getEventT("eventsUi.manageUi.reviewerLocked");
  const tabs = getEventT("eventsUi.manageUi.sectionsNav");
  const key = (["hosts", "attendees", "ledger", "activity", "referrals"] as const).includes(view as any) ? view : "attendees";
  return (
    <div className="bg-white border border-zinc-200 rounded-xl px-6 py-8 flex flex-col items-start gap-2" data-testid="reviewer-locked-card">
      <h2 className="text-[17px] font-semibold text-zinc-900">{t("title", { tab: tabs(view) })}</h2>
      <p className="text-[14px] text-zinc-600 max-w-[560px]">{t(key)}</p>
      {onBack && (
        <button type="button" onClick={onBack} className="mt-3 inline-flex items-center min-h-[44px] px-4 rounded-lg bg-zinc-900 text-white text-[14px] font-medium cursor-pointer">
          {t("back")}
        </button>
      )}
    </div>
  );
}

/**
 * The Overview's "Sign-up opens later" card and its two windows, inside the
 * access provider: Open sign-up needs `pricing`, the list `guests`. Not on a
 * partner site (no sign-up routes there yet).
 */
function OverviewSignup({ event, communityTag, showToast, onChanged }: {
  event: any; communityTag: string; showToast: (msg: string) => void; onChanged: () => void;
}) {
  const client = useEventManageClient();
  const canOpen = useCan("pricing");
  const canSeeList = useCan("guests");
  const [win, setWin] = React.useState<null | "open" | "list">(null);
  const api = React.useMemo(() => signupApi({ client, communityTag, eventId: event?.id }), [client, communityTag, event?.id]);
  if (!event?.signup?.opensLater || !client.supports("signup.open") || (!canOpen && !canSeeList)) return null;
  return (
    <>
      <SignupCard event={event} canOpen={canOpen} canSeeList={canSeeList} onOpen={() => setWin("open")} onSeeList={() => setWin("list")} />
      {win === "open" && (
        <OpenSignupWindow api={api} signup={event.signup} timezone={event.timezone}
          onDone={(msg) => { setWin(null); showToast(msg); onChanged(); }}
          onClose={() => setWin(null)} />
      )}
      {win === "list" && <InterestListWindow api={api} timezone={event.timezone} onClose={() => setWin(null)} />}
    </>
  );
}

/** The Overview's Check-in card, for whoever may check people in (inside the access provider). */
function OverviewCheckIn(props: { event: any; onStart: () => void; onScan: () => void; onSeeWhoCame: () => void }) {
  const can = useCanCheckIn();
  if (!can) return null;
  return <CheckInCard {...props} />;
}

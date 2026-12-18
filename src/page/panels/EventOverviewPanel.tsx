"use client";

import * as React from "react";
import { ManageOverview, type EventExtras, type OverviewListing, type OverviewStats } from "@cobuntu/management-ui-shared";
import { useEventManageClient } from "../../config";
import { MANAGE_ACTION_EVENT } from "../sections/EventActionsBar";
import { PanelFailed, panelTranslator, usePanelRead, type PanelT } from "./panelParts";

/** This panel's own words (the app's `misc.listingDetail` keys); the rest are ManageOverview's. */
const EN: Record<string, string> = {
  overviewLoadFailed: "These numbers did not load",
  overviewRetry: "Try again",
};

export interface EventOverviewPanelProps {
  communityTag: string;
  eventId: string;
  /**
   * Keyed like the app's `misc.listingDetail` messages and handed to
   * ManageOverview as is, so a host overrides any of its words
   * (overviewCobuntuFees, overviewSplitLuma, ...). Missing keys read English.
   */
  t?: PanelT;
  locale?: string;
  /** Platform and card fees as one line, under `overviewCobuntuFees`. */
  mergeProcessingFees?: boolean;
  /**
   * Where the viewer connects Stripe, for the account the money lands in.
   * Null or absent: the money card names the missing account with no button.
   * The package never builds a Cobuntu URL itself.
   */
  connectStripeHref?: ((scope: "user" | "community") => string | null | undefined) | null;
  /** Where Cobuntu Premium is bought, for a viewer who is not Premium. Null hides the offer. */
  premiumHref?: string | null;
  /** Event-only figures (attendance, capacity, ...). */
  extras?: EventExtras;
  /** The sales chart's "See each community". Absent hides it. */
  onSeeCommunities?: () => void;
  /**
   * The sales chart's Share before the first sale. Default: the manage page's
   * own Share dialog, through the same seam as the Share quick action.
   */
  onShare?: () => void;
  onSelfList?: () => void;
  /** This community's name, on "list it here". Default: its tag. */
  communityName?: string | null;
  listingHref?: (listing: OverviewListing) => string;
  footer?: React.ReactNode;
}

const openShare = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(MANAGE_ACTION_EVENT, { detail: { action: "share" } }));
};

/**
 * The manage page's Overview tab, fetched and rendered: the community app's
 * OverviewSlot, exported so a partner site mounts the same panel.
 */
export function EventOverviewPanel({
  communityTag, eventId, t, locale, mergeProcessingFees = false, connectStripeHref = null, premiumHref = null,
  extras, onSeeCommunities, onShare, onSelfList, communityName, listingHref, footer,
}: EventOverviewPanelProps) {
  const client = useEventManageClient();
  const tt = React.useMemo(() => panelTranslator(t, EN), [t]);
  const params = { communityTag, eventId };
  const { data: stats, failed, load } = usePanelRead<OverviewStats>(
    `${communityTag}/${eventId}`,
    () => client.fetch("event.overview", params, { cache: "no-store" }),
    (b) => b as OverviewStats,
  );
  const [sending, setSending] = React.useState(false);

  if (!stats && !failed) {
    return (
      <div className="space-y-6" aria-busy="true" data-testid="panel-skeleton">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className={`h-[92px] animate-pulse rounded-xl bg-zinc-100 ${i === 0 ? "sm:col-span-2" : ""}`} />
          ))}
        </div>
        <div className="h-[120px] animate-pulse rounded-xl bg-zinc-100" />
      </div>
    );
  }
  if (!stats) return <PanelFailed message={tt("overviewLoadFailed")} retry={tt("overviewRetry")} onRetry={() => void load()} />;

  async function requestHere() {
    setSending(true);
    try {
      await client.fetch("listing.request", params, { method: "POST", body: JSON.stringify({ eventId, communityTag }) });
    } catch {
      /* the re-read below says what happened */
    } finally {
      setSending(false);
      // Re-read rather than guess: a request may be auto-approved or land PENDING.
      await load();
    }
  }

  return (
    <div data-panel="overview">
      <ManageOverview
        stats={stats}
        locale={locale}
        premiumHref={premiumHref}
        // Asking this community to carry the event is Cobuntu-app work: a
        // partner client has no such route, so the card offers nothing there.
        requestOn={client.supports("listing.request") ? {
          name: communityName || communityTag,
          communityTag,
          onRequest: () => void requestHere(),
          pending: sending,
        } : undefined}
        extras={extras}
        listingHref={listingHref ?? (() => "")}
        onSelfList={onSelfList}
        onSeeCommunities={onSeeCommunities}
        connectStripeHref={connectStripeHref ?? undefined}
        onShare={onShare ?? openShare}
        mergeProcessingFees={mergeProcessingFees}
        // ManageOverview falls back to its own English for any key `t` lacks.
        t={t ?? ((key) => key)}
        footer={footer}
      />
    </div>
  );
}

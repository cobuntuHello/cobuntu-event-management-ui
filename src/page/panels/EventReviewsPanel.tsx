"use client";

import * as React from "react";
import {
  ManagedReviewRow,
  OwnerOffNote,
  RatingSummary,
  ReviewsEmpty,
  ReviewsHeading,
  ReviewsList,
  ReviewsStatusCard,
  afterEventDonationConfig,
  useLocale,
  type ManagedDonationStatus,
  type ManagedReview,
  type ReviewSettings,
} from "@cobuntu/management-ui-shared";
import { useEventManageClient } from "../../config";
import { PanelFailed, PanelNotice, PanelSkeleton, errorOf, panelTranslator, usePanelRead, type PanelT } from "./panelParts";

/** This panel's own words, under the app's `eventReviews.manage` keys; the parts carry the rest. */
const EN: Record<string, string> = {
  saved: "Saved.",
  saveFailed: "Couldn't save. Try again.",
  donationTurnedOn: "Donations are on after the event",
  donationNeedsStripeToast: "Connect Stripe first, so donations can reach you",
  hiddenToast: "Comment hidden. Its stars still count.",
  shownToast: "Comment shown again.",
  replySaved: "Reply saved.",
  loadFailed: "Couldn't load the reviews.",
  retry: "Try again",
  donationLiveUntil: "People who came can add a donation when they review this event, until {date}.",
  donationLive: "People who came can add a donation when they review this event.",
  donationTitle: "Let attendees thank you with a donation",
  donationBodyStripe: "For 30 days after the event, people who came can add a donation when they review it. Connect Stripe first, so the money can reach you.",
  donationBodyOff: "For 30 days after the event, people who came can add a donation when they review it.",
  donationCtaStripe: "Connect Stripe",
  donationCtaOn: "Ask after the event",
};

interface ReviewsRead {
  settings: ReviewSettings;
  reviews: ManagedReview[];
  donations?: ManagedDonationStatus | null;
  /** False for a leader of a community that only carries the event. Absent (older backend) means true. */
  canModerate?: boolean;
}

export interface EventReviewsPanelProps {
  communityTag: string;
  eventId: string;
  /** Whose reply a review shows ("Reply from TEJÁ"). Empty: "Reply from the host". */
  ownerName?: string;
  /** Keyed like the app's `eventReviews.manage` messages; missing keys read English. */
  t?: PanelT;
  /** The stars' label (`starsOf`), the app's `eventReviews` level. */
  starsT?: PanelT;
  locale?: string;
  /** The page's toast. Absent: the panel says it in a line of its own. */
  showToast?: (message: string) => void;
  /**
   * Where the event's owner connects Stripe, for the after-event donation.
   * Null or absent: the donation box explains, with no button.
   */
  connectStripeHref?: ((scope: "user" | "community") => string | null | undefined) | null;
  /**
   * Where the owner-wide reviews setting lives. Null: there is none to send
   * anyone to (the sentence alone). Absent: the viewer is told who can change it.
   */
  ownerSettingsHref?: string | null;
}

/**
 * The manage page's Reviews tab, fetched and rendered: the community app's
 * ManageReviewsPanel, on the shared reviews parts, exported so a partner site
 * mounts the same panel. Read-only when the server says the viewer cannot
 * moderate (`canModerate: false`): no switch, no reply, no hide, no donation ask.
 */
export function EventReviewsPanel({
  communityTag, eventId, ownerName = "", t, starsT, locale: localeProp, showToast, connectStripeHref = null, ownerSettingsHref,
}: EventReviewsPanelProps) {
  const client = useEventManageClient();
  const tt = React.useMemo(() => panelTranslator(t, EN), [t]);
  const locale = useLocale(localeProp);
  const params = { communityTag, eventId };
  const { data, setData, failed, load } = usePanelRead<ReviewsRead>(
    `${communityTag}/${eventId}`,
    () => client.fetch("reviews.list", params, { cache: "no-store" }),
    (b) => b as ReviewsRead,
  );
  const [busy, setBusy] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const say = (m: string) => (showToast ? showToast(m) : setNotice(m));

  async function setSetting(body: { eventEnabled?: boolean }) {
    setBusy("settings");
    try {
      const res = await client.fetch("reviews.settings", params, { body: JSON.stringify(body) });
      if (!res.ok) throw new Error();
      const settings = (await res.json()) as ReviewSettings;
      setData((d) => (d ? { ...d, settings } : d));
      say(tt("saved"));
    } catch {
      say(tt("saveFailed"));
    } finally {
      setBusy(null);
    }
  }

  /*
   * The after-event donation, from where the host is when it matters: reviews
   * arrive the morning after the event. Saved through the same donations
   * route the editor uses.
   */
  async function askAfterEvent() {
    if (!data?.donations) return;
    setBusy("donations");
    try {
      const res = await client.fetch("event.setDonations", params, { body: JSON.stringify(afterEventDonationConfig(data.donations)) });
      if (!res.ok) {
        const { error, code } = await errorOf(res);
        say(code === "STRIPE_NOT_CONNECTED" || /stripe/i.test(error ?? "") ? tt("donationNeedsStripeToast") : tt("saveFailed"));
        return;
      }
      say(tt("donationTurnedOn"));
      await load();
    } catch {
      say(tt("saveFailed"));
    } finally {
      setBusy(null);
    }
  }

  async function patch(review: ManagedReview, body: { hidden?: boolean; reply?: string | null }): Promise<boolean> {
    setBusy(review.id);
    try {
      const res = await client.fetch("reviews.update", { ...params, reviewId: review.id }, { body: JSON.stringify(body) });
      if (!res.ok) throw new Error();
      const r = (await res.json()) as Pick<ManagedReview, "id" | "hidden" | "hostReply">;
      setData((d) => (d ? { ...d, reviews: d.reviews.map((x) => (x.id === r.id ? { ...x, hidden: r.hidden, hostReply: r.hostReply } : x)) } : d));
      say(body.hidden === true ? tt("hiddenToast") : body.hidden === false ? tt("shownToast") : tt("replySaved"));
      return true;
    } catch {
      say(tt("saveFailed"));
      return false;
    } finally {
      setBusy(null);
    }
  }

  if (!data && !failed) return <PanelSkeleton />;
  if (!data) return <PanelFailed message={tt("loadFailed")} retry={tt("retry")} onRetry={() => void load()} />;

  const { settings, reviews, donations } = data;
  const readOnly = data.canModerate === false;
  // Every review counts: hiding withholds the comment only, its stars stay in the score.
  const hiddenComments = reviews.filter((r) => r.hidden).length;
  const needReply = reviews.filter((r) => !r.hostReply && !r.hidden).length;
  const windowOpen = !donations?.windowEndsAt || new Date(donations.windowEndsAt).getTime() > Date.now();
  const until = donations?.windowEndsAt
    ? new Date(donations.windowEndsAt).toLocaleDateString(locale, { day: "numeric", month: "long" })
    : "";
  // The ask rides the review screen: no reviews on this event, no ask.
  const showDonations = !readOnly && !!donations && settings.eventEnabled && settings.ownerEnabled && windowOpen && donations.blocker !== "VAT";
  const stripeHref = connectStripeHref ? connectStripeHref(settings.ownerType === "COMMUNITY" ? "community" : "user") ?? null : null;

  return (
    <div className="space-y-3" data-panel="reviews">
      {notice ? <PanelNotice>{notice}</PanelNotice> : null}
      <ReviewsHeading audience="attendees" readOnly={readOnly} t={t} />
      {settings.ownerEnabled ? (
        <ReviewsStatusCard
          readOnly={readOnly}
          on={settings.eventEnabled}
          audience="attendees"
          count={reviews.length}
          busy={busy === "settings"}
          onChange={(v) => void setSetting({ eventEnabled: v })}
          extra={showDonations && donations!.afterEvent ? (until ? tt("donationLiveUntil", { date: until }) : tt("donationLive")) : null}
          t={t}
        />
      ) : (
        <OwnerOffNote ownerType={settings.ownerType} canChange={settings.canChangeOwnerSetting} ownerSettingsHref={ownerSettingsHref} t={t} />
      )}
      {showDonations && !donations!.afterEvent ? (
        <section className="space-y-2 rounded-xl border border-zinc-200 p-4" data-emui="card" data-testid="reviews-donation-offer">
          <p className="text-[14px] font-semibold text-zinc-900">{tt("donationTitle")}</p>
          <p className="text-[13px] leading-snug text-zinc-500">
            {donations!.blocker === "NEEDS_STRIPE" ? tt("donationBodyStripe") : tt("donationBodyOff")}
          </p>
          {donations!.blocker === "NEEDS_STRIPE" ? (
            stripeHref ? (
              <a
                href={stripeHref}
                data-variant="quiet"
                className="inline-flex cursor-pointer items-center rounded-[var(--button-radius,0.5rem)] bg-zinc-100 px-3.5 py-2 text-[13px] font-semibold text-zinc-700 hover:bg-zinc-200"
              >
                {tt("donationCtaStripe")}
              </a>
            ) : null
          ) : (
            <button
              type="button"
              data-variant="quiet"
              disabled={busy === "donations"}
              onClick={() => void askAfterEvent()}
              className="inline-flex cursor-pointer items-center rounded-[var(--button-radius,0.5rem)] bg-zinc-100 px-3.5 py-2 text-[13px] font-semibold text-zinc-700 hover:bg-zinc-200 disabled:opacity-60"
            >
              {tt("donationCtaOn")}
            </button>
          )}
        </section>
      ) : null}

      {reviews.length === 0 ? (
        <ReviewsEmpty readOnly={readOnly} t={t} />
      ) : (
        <section>
          <RatingSummary ratings={reviews.map((r) => r.rating)} needReply={needReply} hiddenComments={hiddenComments} t={t} starsT={starsT} />
          <ReviewsList>
            {reviews.map((r) => (
              <ManagedReviewRow
                key={r.id}
                review={r}
                busy={busy === r.id}
                ownerName={ownerName}
                onPatch={(b) => patch(r, b)}
                readOnly={readOnly}
                t={t}
                starsT={starsT}
                locale={locale}
              />
            ))}
          </ReviewsList>
        </section>
      )}
    </div>
  );
}

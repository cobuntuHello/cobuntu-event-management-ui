"use client";

import * as React from "react";
import {
  ListHereCard,
  ListHereFlow,
  ListHereStatusRow,
  ManageListingCue,
  AlsoSoldByLabel,
  LIST_HERE_CSS,
  hereStateOf,
  conversionOf,
  formatConversion,
  memberFeeFor,
  type ListHereCommunity,
  type ListHereTransport,
} from "@cobuntu/management-ui-shared";
import { useEventManagementConfig, useEventManageClient } from "../../config";
import { useEventT } from "../../create-wizard/i18n";
import { eventDateLocale, getEventStatus } from "../helpers";
import { tierPrice } from "../tierFacts";
import { ListingsView } from "./ListingsView";
import { PauseListingsModal } from "../../components/PauseListingsModal";
import { useCan } from "../../lib/manageAccess";

/**
 * The Communities tab (feat/manage-page-redesign): every community that sells
 * this event, with its own numbers and terms, one row each.
 *
 * The numbers come from the event's overview read (GET /api/events/:id/overview),
 * which already scopes them by who is asking: the owner, a host or an admin
 * gets every row; a leader of a community that only CARRIES the event gets
 * that community's row alone (viewerRole "carrier"), because each community's
 * commission is between it and the owner.
 *
 * Only communities already associated (ACTIVE or PAUSED) are listed as rows.
 * Above them, "List it here" for the community whose app the host is on
 * (management-ui-shared ListHere): the card to ask, or the waiting / declined
 * row once asked. Every row opens the listing's own page (Manage listing).
 *
 * Conversion leads each row (the user, 11 Dec 2026: "perhaps the most
 * important metric we can show"): sign-ups over views from that community.
 *
 * No "Add a community" here: listing in several communities is planned, not
 * built (the user, 11 Dec 2026).
 */

export interface CommunityListingRow {
  listingId: string;
  communityId: string;
  communityName: string;
  communityTag: string;
  communityIcon: string | null;
  status: string;
  /** A percentage: 20 means 20%. */
  commissionRate: number | null;
  approvedAt: string | null;
  /** When the host asked (the listing row's creation). */
  requestedAt?: string | null;
  /** The package it was asked under, if any. */
  packageName?: string | null;
  views: number;
  signups?: number;
  sold: number;
  /** Places given away (added by a host or gifted, no sale). Sent by newer backends. */
  given?: number;
  gross: number;
  /** What the community's commission came to on the gross, summed per sale. Sent by newer backends. */
  communityGrossShare?: number;
}

interface OverviewRead {
  viewerRole?: string;
  money?: { currency?: string };
  listings?: CommunityListingRow[];
}

const SHOWN = new Set(["ACTIVE", "PAUSED"]);

/** What a community earned on this event before fees: the backend's sum when it sends one, else the gross at the agreed rate. */
export function grossShareOf(l: CommunityListingRow): number | null {
  if (typeof l.communityGrossShare === "number") return l.communityGrossShare;
  if (l.commissionRate === null || l.commissionRate === undefined) return null;
  return (l.gross * Number(l.commissionRate)) / 100;
}

/** The rows to show, the owning community first, then by when they were listed. */
export function communityRows(listings: CommunityListingRow[] | undefined, ownerCommunityId: string | null): CommunityListingRow[] {
  return (listings ?? [])
    .filter((l) => SHOWN.has(String(l.status)))
    .sort((a, b) => {
      const ao = a.communityId === ownerCommunityId ? 0 : 1;
      const bo = b.communityId === ownerCommunityId ? 0 : 1;
      if (ao !== bo) return ao - bo;
      return String(a.approvedAt ?? "").localeCompare(String(b.approvedAt ?? ""));
    });
}

export interface AlsoSelling {
  key: string;
  name: string;
  iconUrl: string | null;
}

/**
 * The other communities a carrier sees selling the event (fair trade, T-506):
 * their name and icon, from the event's own listing rows, which the backend
 * already trims to that for a carrier. Never their terms or numbers, and
 * nothing to open. The carrier's own rows, and anything not live, are left out.
 */
export function alsoSelling(event: any, own: CommunityListingRow[]): AlsoSelling[] {
  const mine = new Set(own.map((r) => r.communityId));
  const seen = new Set<string>();
  const out: AlsoSelling[] = [];
  for (const c of Array.isArray(event?.communities) ? event.communities : []) {
    if (c?.status !== "ACTIVE") continue;
    const id = c?.communityId ?? c?.community?.id ?? null;
    const name = typeof c?.community?.name === "string" ? c.community.name.trim() : "";
    if (!name || (id && mine.has(id))) continue;
    const key = String(id ?? name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, name, iconUrl: c?.community?.iconUrl ?? null });
  }
  return out;
}

function initials(name: string): string {
  const w = name.split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "") + (w[1]?.[0] ?? "")).toUpperCase() || "?";
}

/** What the host app supplies so the tab can offer the community it is on. */
export interface CommunitiesListHere {
  /** The community whose app this is. */
  community: ListHereCommunity;
  /** The viewer runs that community's listings: it lists now, no package. */
  canSelfList: boolean;
  transport: ListHereTransport;
  /** The event's public page (the live screen's link, View page, Share). */
  viewUrl: string;
  preview?: React.ReactNode;
  sellerPremium?: boolean;
  onSeePremium?: () => void;
}

/** The event's tickets, priced, for the package comparison. */
export function eventPricedTiers(event: any): Array<{ id: string; name: string; priceMinor: number; currency: string }> {
  const tiers: any[] = Array.isArray(event?.tiers) ? event.tiers : [];
  return tiers
    .filter((t) => !t?.archivedAt)
    .map((t, i) => {
      const { minor, currency } = tierPrice(t);
      return { id: String(t?.id ?? i), name: String(t?.name ?? ""), priceMinor: minor, currency: currency.toUpperCase() };
    });
}

interface Props {
  event: any;
  communityTag: string;
  onUpdate: () => void;
  showToast: (msg: string) => void;
  hubs?: React.ComponentProps<typeof ListingsView>["hubs"];
  /**
   * Kept so existing hosts still compile. The "Add a community or review
   * requests" manager it filled is no longer shown (the user, 11 Dec 2026).
   */
  manageSlot?: React.ReactNode;
  /** Offer the community the host is on. Omitted, the tab only lists. */
  listHere?: CommunitiesListHere;
  /** May the viewer change the event. False: no card, no listing steps. */
  canEdit?: boolean;
  /**
   * A leader reviewing a PENDING request. The listing is not Active or Paused,
   * so the table would be empty and read as "nobody sells this"; and the
   * overview read is the host's, which the reviewer does not get. Say what is
   * actually true instead and point back at the request.
   */
  reviewerMode?: boolean;
  onReviewerBack?: () => void;
}

export function CommunitiesView({ event, communityTag, onUpdate, showToast, listHere, canEdit = true, reviewerMode, onReviewerBack }: Props) {
  const client = useEventManageClient();
  const t = useEventT("eventsUi.manageUi.communitiesView");
  const tp = useEventT("eventsUi.manageUi.pauseListings");
  const canListings = useCan("listings");
  const [pausing, setPausing] = React.useState(false);
  const { apiBaseUrl, authHeaders, navigate, listingManageUrl } = useEventManagementConfig();
  const [data, setData] = React.useState<OverviewRead | null>(null);
  const [state, setState] = React.useState<"loading" | "ready" | "failed">("loading");
  const [listing, setListing] = React.useState(false);
  const [reload, setReload] = React.useState(0);

  React.useEffect(() => {
    if (!event?.id || reviewerMode) return;
    let cancelled = false;
    setState((s) => (s === "ready" ? s : "loading"));
    client.fetch("event.overview", { communityTag, eventId: event.id }, { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: OverviewRead) => { if (!cancelled) { setData(d); setState("ready"); } })
      .catch(() => { if (!cancelled) setState("failed"); });
    return () => { cancelled = true; };
  }, [apiBaseUrl, authHeaders, event?.id, reload]);

  const ownerCommunityId: string | null = event?.communityId ?? null;
  const rows = communityRows(data?.listings, ownerCommunityId);
  const isCarrier = data?.viewerRole === "carrier";
  const others = isCarrier ? alsoSelling(event, rows) : [];
  const currency = data?.money?.currency || "EUR";
  const locale = eventDateLocale();
  const num = (n: number) => new Intl.NumberFormat(locale).format(n);
  const money = (n: number) => new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: n % 1 === 0 ? 0 : 2 }).format(n);
  const date = (iso: string | null) =>
    iso ? new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).format(new Date(iso)) : "";
  const hrefOf = (listingId: string, tag: string) =>
    listingManageUrl?.({ eventId: event.id, eventSlug: event?.slug ?? null, listingId, communityTag: tag }) ?? null;

  /*
   * The community the host is on. Its listing, any status, from the same read
   * (newest first: a request after a withdrawal is the one that counts). A
   * past event cannot be listed, so it offers nothing.
   */
  const here = listHere?.community ?? null;
  const hereListing = here
    ? [...(data?.listings ?? [])]
        .filter((l) => l.communityTag === here.tag)
        .sort((a, b) => String(b.requestedAt ?? "").localeCompare(String(a.requestedAt ?? "")))[0] ?? null
    : null;
  const hereState = hereStateOf(hereListing);
  const ended = getEventStatus(event, communityTag).isPast === true;
  const offerHere = !!listHere && !!here && state === "ready" && !isCarrier && canEdit && !reviewerMode;
  const showCard = offerHere && hereState === "ask" && !ended;
  const showStatus = offerHere && (hereState === "waiting" || hereState === "declined") && !!hereListing;
  const aboveRows = showCard || showStatus;

  if (reviewerMode) {
    return (
      <div className="bg-white border border-zinc-200 rounded-xl px-6 py-8 flex flex-col items-start gap-2" data-testid="reviewer-communities-card">
        <h2 className="m-0 text-[20px] font-semibold text-zinc-900">{t("reviewTitle")}</h2>
        <p className="text-[14px] text-zinc-600 max-w-[560px]">{t("reviewBody")}</p>
        {onReviewerBack && (
          <button type="button" onClick={onReviewerBack} className="mt-3 inline-flex items-center min-h-[44px] px-4 rounded-lg bg-zinc-900 text-white text-[14px] font-medium cursor-pointer">
            {t("reviewBack")}
          </button>
        )}
      </div>
    );
  }

  const tiers = eventPricedTiers(event);

  /*
   * Pause listings (T-517): every listing on sale, paused at once. Offered to
   * whoever runs this event's listings (not a carrying community, which sees
   * its own row only), and only usable while something is on sale. There is
   * no "Resume all": each listing resumes from its own page.
   */
  const onSale = rows.filter((r) => r.status === "ACTIVE");
  const offerPause = state === "ready" && rows.length > 0 && !isCarrier && canEdit && canListings;

  return (
    <div className="emui-cm">
      <style>{COMMUNITIES_CSS + LIST_HERE_CSS}</style>
      <div className="emui-cm-head">
        <h2 className="m-0 text-[20px] font-semibold text-zinc-900">{t("heading")}</h2>
        {offerPause ? (
          <button
            type="button"
            className="emui-cm-pause"
            data-testid="pause-listings"
            disabled={onSale.length === 0}
            title={onSale.length === 0 ? tp("noneActive") : undefined}
            onClick={() => setPausing(true)}
          >
            {tp("button")}
          </button>
        ) : null}
      </div>
      <p className="mt-1.5 text-[14.5px] text-zinc-600">
        {state === "ready" && rows.length > 0 ? t("subtitleListed") : t("empty")}
      </p>

      {state === "loading" && <p className="mt-5 text-[14px] text-zinc-500">{t("loading")}</p>}
      {state === "failed" && <p role="alert" className="mt-5 text-[14px] text-red-700">{t("failed")}</p>}

      {aboveRows && here && (
        <div className="mt-6">
          {showCard && <ListHereCard community={here} canSelfList={listHere!.canSelfList} onOpen={() => setListing(true)} />}
          {showStatus && hereListing && (
            <ListHereStatusRow
              state={hereState as "waiting" | "declined"}
              community={here}
              listing={hereListing}
              href={hrefOf(hereListing.listingId, hereListing.communityTag)}
              onNavigate={navigate}
              locale={locale}
            />
          )}
        </div>
      )}

      {state === "ready" && rows.length > 0 && (
        <div className={aboveRows ? "" : "mt-6"}>
          {aboveRows && <AlsoSoldByLabel />}
          <div className="cbt-lh-box" role="list" aria-label={t("heading")}>
            {rows.map((r) => {
              const isOwner = r.communityId === ownerCommunityId;
              const share = isOwner ? null : grossShareOf(r);
              const href = hrefOf(r.listingId, r.communityTag);
              const terms = isOwner
                ? t("ownerTerms")
                : r.commissionRate !== null && share !== null
                  ? t("sellsAt", { rate: num(Number(r.commissionRate)), share: money(share) })
                  : r.approvedAt ? t("listedSince", { date: date(r.approvedAt) }) : "";
              const conv = conversionOf(typeof r.signups === "number" ? r.signups : null, r.views);
              const body = (
                <>
                  <span className="emui-cm-who">
                    {r.communityIcon ? (
                      <img src={r.communityIcon} alt="" className="emui-cm-av" />
                    ) : (
                      <span className="emui-cm-av" aria-hidden="true">{initials(r.communityName)}</span>
                    )}
                    <span className="min-w-0">
                      <b className="block truncate text-[15.5px] font-semibold">
                        {r.communityName}
                        {r.status === "PAUSED" ? <span className="emui-cm-paused">{t("paused")}</span> : null}
                      </b>
                      {terms ? <span className="block text-[13.5px] text-zinc-600">{terms}</span> : null}
                    </span>
                  </span>
                  <span className="emui-cm-n" data-testid="community-conversion"><b>{formatConversion(conv, locale)}</b><small>{t("conversion")}</small></span>
                  <span className="emui-cm-n"><b>{num(r.views ?? 0)}</b><small>{t("viewsLabel")}</small></span>
                  <span className="emui-cm-n"><b>{typeof r.signups === "number" ? num(r.signups) : "—"}</b><small>{t("signupsLabel")}</small></span>
                  <span className="emui-cm-n">
                    <b>{num(r.sold ?? 0)}</b>
                    <small>{t("soldLabel")}{typeof r.given === "number" ? <span className="emui-cm-given"> {t("givenAfter", { count: num(r.given) })}</span> : null}</small>
                  </span>
                  <span className="emui-cm-end">{href ? <ManageListingCue /> : null}</span>
                </>
              );
              /*
               * The list item WRAPS the link. role="listitem" on the <a> itself
               * would replace its link role: screen readers stop saying "link".
               */
              return href ? (
                <div key={r.listingId} role="listitem" className="emui-cm-item">
                <a
                  href={href}
                  className="emui-cm-row emui-cm-link"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                    e.preventDefault();
                    navigate(href);
                  }}
                >
                  {body}
                </a>
                </div>
              ) : (
                <div key={r.listingId} role="listitem" className="emui-cm-item"><div className="emui-cm-row">{body}</div></div>
              );
            })}
          </div>

          {others.length > 0 && (
            <div className="emui-cm-also" data-testid="also-selling">
              <h3 className="m-0 text-[14px] font-semibold text-zinc-900">{t("alsoSelling", { count: others.length })}</h3>
              <ul className="emui-cm-chips">
                {others.map((o) => (
                  <li key={o.key} className="emui-cm-chip">
                    {o.iconUrl ? (
                      <img src={o.iconUrl} alt="" className="emui-cm-chip-av" />
                    ) : (
                      <span className="emui-cm-chip-av" aria-hidden="true">{initials(o.name)}</span>
                    )}
                    <span className="truncate">{o.name}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {isCarrier ? (
            <p className="mt-4 text-[13.5px] text-zinc-600">{t("privacyCarrier")}</p>
          ) : rows.length > 1 ? (
            <p className="mt-4 text-[13.5px] text-zinc-600">{t("termsNote")}</p>
          ) : null}
        </div>
      )}

      {pausing && (
        <PauseListingsModal
          eventId={event.id}
          communityTag={communityTag}
          listings={onSale.map((r) => ({ id: r.listingId, name: r.communityName, isOwner: r.communityId === ownerCommunityId }))}
          onClose={() => setPausing(false)}
          showToast={showToast}
          onDone={() => { setPausing(false); setReload((n) => n + 1); void onUpdate(); }}
        />
      )}

      {listing && listHere && here && (
        <ListHereFlow
          kind="event"
          itemName={String(event?.name ?? event?.title ?? "")}
          community={here}
          canSelfList={listHere.canSelfList}
          transport={listHere.transport}
          tiers={tiers}
          fee={memberFeeFor(tiers[0]?.currency, { premium: listHere.sellerPremium === true })}
          viewUrl={listHere.viewUrl}
          preview={listHere.preview}
          listingHref={(id) => hrefOf(id, here.tag)}
          onNavigate={navigate}
          {...(listHere.onSeePremium ? { onSeePremium: listHere.onSeePremium } : {})}
          onClose={() => setListing(false)}
          onListed={() => { setReload((n) => n + 1); void onUpdate(); }}
        />
      )}
    </div>
  );
}

export const COMMUNITIES_CSS = `
.emui-cm-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.emui-cm-pause{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border-radius:10px;border:1px solid color-mix(in srgb,var(--mg-ink,#151515) 16%,transparent);background:var(--mg-paper,#fff);color:var(--mg-ink,#18181b);font-size:14px;font-weight:500;cursor:pointer}
.emui-cm-pause:hover:not(:disabled){background:color-mix(in srgb,var(--mg-ink,#151515) 3%,transparent)}
.emui-cm-pause:focus-visible{outline:2px solid var(--brand-color,#cc8450);outline-offset:2px}
.emui-cm-pause:disabled{cursor:not-allowed;color:color-mix(in srgb,var(--mg-ink,#151515) 40%,transparent);border-color:color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent)}
.emui-cm-row{display:grid;grid-template-columns:minmax(0,2.2fr) repeat(4,minmax(0,1fr)) 132px;align-items:center;gap:20px;padding:18px 20px;color:var(--mg-ink,#18181b);text-decoration:none;box-sizing:border-box}
.emui-cm-item+.emui-cm-item{border-top:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent)}
.emui-cm-link{cursor:pointer;transition:background-color .15s ease}
.emui-cm-link:hover{color:var(--mg-ink,#18181b);background:color-mix(in srgb,var(--mg-ink,#151515) 2%,transparent)}
.emui-cm-link:focus-visible{outline:2px solid var(--brand-color,#cc8450);outline-offset:-2px}
.emui-cm-who{display:flex;align-items:center;gap:14px;min-width:0}
.emui-cm-av{width:40px;height:40px;border-radius:999px;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:14px;flex:none;object-fit:cover;background:color-mix(in srgb,var(--mg-ink,#151515) 6%,transparent);color:color-mix(in srgb,var(--mg-ink,#151515) 64%,transparent)}
.emui-cm-paused{margin-left:8px;font-size:12.5px;font-weight:500;color:var(--mg-warn,#b45309)}
.emui-cm-n{min-width:0}
.emui-cm-n b{display:block;font-size:20px;font-weight:600;letter-spacing:-.01em;line-height:1.2;font-variant-numeric:tabular-nums}
.emui-cm-n small{display:block;margin-top:3px;font-size:13px;color:var(--mg-ink2,#52525b);white-space:nowrap}
.emui-cm-given{color:color-mix(in srgb,var(--mg-ink,#151515) 44%,transparent)}
.emui-cm-end{display:flex;justify-content:flex-end}
.emui-cm-also{margin-top:20px}
.emui-cm-chips{list-style:none;margin:10px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:8px}
.emui-cm-chip{display:inline-flex;align-items:center;gap:8px;max-width:100%;min-height:44px;padding:0 14px 0 6px;border-radius:999px;background:var(--mg-paper,#fff);border:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent);font-size:14px;font-weight:500;color:var(--mg-ink,#18181b);box-sizing:border-box}
.emui-cm-chip-av{width:32px;height:32px;border-radius:999px;flex:none;object-fit:cover;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:600;background:color-mix(in srgb,var(--mg-ink,#151515) 6%,transparent);color:color-mix(in srgb,var(--mg-ink,#151515) 64%,transparent)}
@media (max-width:767px){
  /* Phones: the community with a chevron on its own line (the whole card is the
     link, so the "Manage listing" words go), then the four figures as one strip
     with thin dividers, so they read as a set instead of loose numbers. */
  .emui-cm-row{position:relative;grid-template-columns:repeat(4,minmax(0,1fr));gap:0;padding:16px}
  .emui-cm-who{grid-column:1/-1;padding-right:28px;margin-bottom:14px}
  .emui-cm-n{padding:12px 2px 2px;border-top:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent);text-align:center}
  .emui-cm-n+.emui-cm-n{border-left:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent)}
  .emui-cm-n b{font-size:17px}
  .emui-cm-n small{font-size:12px;white-space:normal}
  .emui-cm-end{position:absolute;top:24px;right:12px}
  .emui-cm-end .cbt-lh-cue{font-size:0;gap:0}
}
@media (prefers-reduced-motion:reduce){.emui-cm-link{transition:none}}
`;

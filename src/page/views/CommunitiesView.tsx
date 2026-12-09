"use client";

import * as React from "react";
import { useEventManagementConfig } from "../../config";
import { useEventT } from "../../create-wizard/i18n";
import { eventDateLocale } from "../helpers";
import { ListingsView } from "./ListingsView";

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
 * Only communities already associated (ACTIVE or PAUSED) are listed. Requests
 * waiting for an answer, and accept/decline, live on each listing's own page,
 * which a row opens (config.listingManageUrl).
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

interface Props {
  event: any;
  communityTag: string;
  onUpdate: () => void;
  showToast: (msg: string) => void;
  hubs?: React.ComponentProps<typeof ListingsView>["hubs"];
  /**
   * What "Add a community or review requests" opens. The host app's own
   * listing manager (the community app has one for a member's event: every
   * listing with its state, package and rate, and the communities it can still
   * ask). Omitted, the package's ListingsView.
   */
  manageSlot?: React.ReactNode;
  /**
   * A leader reviewing a PENDING request. The listing is not Active or Paused,
   * so the table would be empty and read as "nobody sells this"; and the
   * overview read is the host's, which the reviewer does not get. Say what is
   * actually true instead and point back at the request.
   */
  reviewerMode?: boolean;
  onReviewerBack?: () => void;
}

export function CommunitiesView({ event, communityTag, onUpdate, showToast, hubs, manageSlot, reviewerMode, onReviewerBack }: Props) {
  const t = useEventT("eventsUi.manageUi.communitiesView");
  const { apiBaseUrl, authHeaders, navigate, listingManageUrl } = useEventManagementConfig();
  const [data, setData] = React.useState<OverviewRead | null>(null);
  const [state, setState] = React.useState<"loading" | "ready" | "failed">("loading");
  const [managing, setManaging] = React.useState(false);

  React.useEffect(() => {
    if (!event?.id || reviewerMode) return;
    let cancelled = false;
    setState("loading");
    fetch(`${apiBaseUrl}/api/events/${event.id}/overview`, { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: OverviewRead) => { if (!cancelled) { setData(d); setState("ready"); } })
      .catch(() => { if (!cancelled) setState("failed"); });
    return () => { cancelled = true; };
  }, [apiBaseUrl, authHeaders, event?.id]);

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
  const hasGiven = rows.some((r) => typeof r.given === "number");
  const ownerName = rows.find((r) => r.communityId === ownerCommunityId)?.communityName ?? event?.hostCommunity?.name ?? "";

  const total = rows.reduce(
    (acc, r) => ({
      views: acc.views + (r.views ?? 0),
      signups: acc.signups + (r.signups ?? 0),
      sold: acc.sold + (r.sold ?? 0),
      given: acc.given + (r.given ?? 0),
      share: acc.share + (r.communityId === ownerCommunityId ? 0 : grossShareOf(r) ?? 0),
    }),
    { views: 0, signups: 0, sold: 0, given: 0, share: 0 },
  );

  const tickets = (sold: number, given?: number) => (
    <>
      <b>{t("sold", { count: num(sold) })}</b>
      {typeof given === "number" ? <small>{t("given", { count: num(given) })}</small> : null}
    </>
  );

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

  return (
    <div className="emui-cm">
      <style>{COMMUNITIES_CSS}</style>
      <h2 className="m-0 text-[20px] font-semibold text-zinc-900 md:text-[22px]">{t("title")}</h2>
      <p className="mt-1.5 text-[14px] text-zinc-600">
        {state === "ready" && rows.length > 0 ? t("subtitle", { count: rows.length }) : t("subtitleEmpty")}
      </p>

      {state === "loading" && <p className="mt-5 text-[14px] text-zinc-500">{t("loading")}</p>}
      {state === "failed" && <p role="alert" className="mt-5 text-[14px] text-red-700">{t("failed")}</p>}
      {state === "ready" && rows.length === 0 && <p className="mt-5 text-[14px] text-zinc-600">{t("empty")}</p>}

      {state === "ready" && rows.length > 0 && (
        <div className="mt-5" role="table" aria-label={t("title")}>
          <div className="emui-cm-row emui-cm-head" role="row">
            <span role="columnheader">{t("colCommunity")}</span>
            <span role="columnheader">{t("colViews")}</span>
            <span role="columnheader">{t("colSignups")}</span>
            <span role="columnheader">{t("colTickets")}</span>
            <span role="columnheader">{t("colCommission")}</span>
            <span role="columnheader">{t("colShare")}</span>
            <span aria-hidden="true" />
          </div>
          <div className="emui-cm-list" role="rowgroup">
            {rows.map((r) => {
              const isOwner = r.communityId === ownerCommunityId;
              const share = isOwner ? null : grossShareOf(r);
              const href = listingManageUrl?.({ eventId: event.id, eventSlug: event?.slug ?? null, listingId: r.listingId, communityTag: r.communityTag }) ?? null;
              const body = (
                <>
                  <span className="emui-cm-who" role="cell">
                    {r.communityIcon ? (
                      <img src={r.communityIcon} alt="" className="emui-cm-av" />
                    ) : (
                      <span className="emui-cm-av" aria-hidden="true">{initials(r.communityName)}</span>
                    )}
                    <span className="min-w-0">
                      <b className="block truncate text-[15px] font-semibold">{r.communityName}</b>
                      <span className="text-[13px] text-zinc-600">
                        {isOwner ? t("owner") : r.approvedAt ? t("listedSince", { date: date(r.approvedAt) }) : null}
                      </span>
                      {r.status === "PAUSED" ? <span className="emui-cm-pill">{t("paused")}</span> : null}
                    </span>
                  </span>
                  <span className="emui-cm-n" role="cell"><span className="emui-cm-k">{t("colViews")}</span><b>{num(r.views ?? 0)}</b></span>
                  <span className="emui-cm-n" role="cell"><span className="emui-cm-k">{t("colSignups")}</span><b>{typeof r.signups === "number" ? num(r.signups) : "—"}</b></span>
                  <span className="emui-cm-n" role="cell"><span className="emui-cm-k">{t("colTickets")}</span>{tickets(r.sold ?? 0, r.given)}</span>
                  <span className="emui-cm-n" role="cell">
                    <span className="emui-cm-k">{t("colCommission")}</span>
                    <b className={isOwner || r.commissionRate === null ? "text-zinc-500" : undefined}>
                      {isOwner || r.commissionRate === null ? t("none") : `${num(Number(r.commissionRate))}%`}
                    </b>
                  </span>
                  <span className="emui-cm-n" role="cell">
                    <span className="emui-cm-k">{t("colShare")}</span>
                    <b className={share === null ? "text-zinc-500" : undefined}>{share === null ? t("none") : money(share)}</b>
                  </span>
                  <span className="emui-cm-chev" aria-hidden="true">
                    {href ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8a6a52" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
                    ) : null}
                  </span>
                </>
              );
              return href ? (
                <a
                  key={r.listingId}
                  role="row"
                  href={href}
                  className="emui-cm-row emui-cm-card emui-cm-link"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                    e.preventDefault();
                    navigate(href);
                  }}
                >
                  {body}
                </a>
              ) : (
                <div key={r.listingId} role="row" className="emui-cm-row emui-cm-card">{body}</div>
              );
            })}
            {rows.length > 1 && (
              <div className="emui-cm-row emui-cm-total" role="row">
                <span role="cell" className="text-[14px] font-bold">{t("total")}</span>
                <span className="emui-cm-n" role="cell"><span className="emui-cm-k">{t("colViews")}</span><b>{num(total.views)}</b></span>
                <span className="emui-cm-n" role="cell"><span className="emui-cm-k">{t("colSignups")}</span><b>{num(total.signups)}</b></span>
                <span className="emui-cm-n" role="cell"><span className="emui-cm-k">{t("colTickets")}</span>{tickets(total.sold, hasGiven ? total.given : undefined)}</span>
                <span role="cell" />
                <span className="emui-cm-n" role="cell"><span className="emui-cm-k">{t("colShare")}</span><b>{money(total.share)}</b></span>
                <span aria-hidden="true" />
              </div>
            )}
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

          <div className="emui-cm-privacy">
            <span className="emui-cm-lock" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
            </span>
            <p className="m-0">{isCarrier ? t("privacyCarrier") : ownerName ? t("privacyOwner", { owner: ownerName }) : t("privacyGeneric")}</p>
          </div>
        </div>
      )}

      {/*
        * Adding a community, and the requests still waiting, are managed by the
        * listing manager the old Listings tab showed. Until each listing's own
        * page carries all of it, it stays one tap away here, folded.
        */}
      {!isCarrier && (
        <div className="mt-6">
          <button type="button" className="emui-cm-more" aria-expanded={managing} onClick={() => setManaging((m) => !m)}>
            {managing ? t("hideManageListings") : t("manageListings")}
          </button>
          {managing && (
            <div className="mt-4">
              {manageSlot ?? <ListingsView event={event} communityTag={communityTag} onUpdate={onUpdate} showToast={showToast} hubs={hubs} />}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export const COMMUNITIES_CSS = `
.emui-cm-list{display:flex;flex-direction:column;gap:10px}
.emui-cm-row{display:grid;grid-template-columns:minmax(220px,2.4fr) repeat(5,minmax(88px,1fr)) 24px;align-items:center;gap:12px;padding:16px 20px;color:#18181b;text-decoration:none;box-sizing:border-box}
.emui-cm-head{padding-top:0;padding-bottom:6px;font-size:12px;font-weight:600;color:#71717a}
.emui-cm-card{background:#fff;border:2px solid #efe6dd;border-bottom-width:4px;border-radius:18px}
.emui-cm-link{cursor:pointer;transition:transform .2s cubic-bezier(.3,1.6,.5,1),border-color .15s ease}
.emui-cm-link:hover{color:#18181b;transform:translateY(-2px);border-color:var(--brand-color,#cc8450)}
.emui-cm-link:focus-visible{outline:3px solid var(--brand-color,#cc8450);outline-offset:2px}
.emui-cm-total{border-top:2px solid #efe6dd;margin-top:4px;padding-top:18px}
.emui-cm-who{display:flex;align-items:center;gap:12px;min-width:0}
.emui-cm-av{width:44px;height:44px;border-radius:13px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:15px;flex:none;object-fit:cover;background:color-mix(in srgb,var(--brand-color,#cc8450) 12%,#fff);color:color-mix(in srgb,var(--brand-color,#cc8450) 78%,#000)}
.emui-cm-n b{display:block;font-size:15px;font-weight:600;font-variant-numeric:tabular-nums}
.emui-cm-n small{display:block;margin-top:2px;font-size:12px;font-weight:500;color:#52525b}
.emui-cm-k{display:none}
.emui-cm-pill{display:inline-flex;margin-left:8px;min-height:22px;align-items:center;padding:0 8px;border-radius:999px;background:#fdf0dc;color:#7c3a06;font-size:12px;font-weight:600}
.emui-cm-privacy{display:flex;align-items:center;gap:14px;margin-top:20px;padding:14px 18px;border-radius:16px;background:color-mix(in srgb,var(--brand-color,#cc8450) 7%,#fff);border:2px solid color-mix(in srgb,var(--brand-color,#cc8450) 14%,#fff);font-size:13.5px;line-height:1.5;color:#3f3f46}
.emui-cm-lock{width:36px;height:36px;border-radius:11px;background:#fff;color:color-mix(in srgb,var(--brand-color,#cc8450) 78%,#000);display:flex;align-items:center;justify-content:center;flex:none}
.emui-cm-also{margin-top:20px}
.emui-cm-chips{list-style:none;margin:10px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:8px}
.emui-cm-chip{display:inline-flex;align-items:center;gap:8px;max-width:100%;min-height:44px;padding:0 14px 0 6px;border-radius:14px;background:#fff;border:2px solid #efe6dd;font-size:14px;font-weight:600;color:#18181b;box-sizing:border-box}
.emui-cm-chip-av{width:32px;height:32px;border-radius:10px;flex:none;object-fit:cover;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;background:color-mix(in srgb,var(--brand-color,#cc8450) 12%,#fff);color:color-mix(in srgb,var(--brand-color,#cc8450) 78%,#000)}
.emui-cm-more{font:inherit;font-size:14px;font-weight:600;min-height:44px;padding:0 16px;border-radius:12px;background:#fff;border:2px solid #efe6dd;border-bottom-width:4px;color:#18181b;cursor:pointer}
.emui-cm-more:hover{border-color:var(--brand-color,#cc8450)}
@media (max-width:767px){
  .emui-cm-head{display:none}
  .emui-cm-row{grid-template-columns:repeat(3,minmax(0,1fr));gap:12px 10px;padding:16px}
  .emui-cm-who{grid-column:1/-1;padding-bottom:12px;border-bottom:2px solid #f4ede6}
  .emui-cm-chev{position:absolute;right:16px;top:28px}
  .emui-cm-card{position:relative}
  .emui-cm-k{display:block;font-size:12px;color:#52525b}
  .emui-cm-n b{margin-top:3px;font-size:16px}
  .emui-cm-total{background:color-mix(in srgb,var(--brand-color,#cc8450) 7%,#fff);border:2px solid color-mix(in srgb,var(--brand-color,#cc8450) 14%,#fff);border-radius:18px;margin-top:2px}
  .emui-cm-total>span:first-child{grid-column:1/-1}
}
@media (prefers-reduced-motion:reduce){.emui-cm-link{transition:none}}
`;

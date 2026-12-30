"use client";

import * as React from "react";
import { ManageOwnerMark } from "./ManageOwnerLine";
import type { ManageOwner } from "./manageOwner";
import type { HeaderMeta } from "./headerMeta";
import { useEventT } from "../create-wizard/i18n";
import { ManageAccessGrid, type ManageAccessInput } from "@cobuntu/management-ui-shared";
import type { ManageViewer } from "./manageOwner";

/**
 * The manage page's header — breadcrumbs, identity, Back and Preview.
 *
 * It was a SLOT, so each app supplied its own. Predictably they diverged: the
 * admin app used chevron separators, zinc-400 links and icon buttons; the
 * community app used a "/" separator and plain text buttons. Same page, two
 * headers, and the difference was visible the moment you put the screenshots
 * side by side.
 *
 * The slot still exists for anything genuinely app-specific, but this is the
 * default, so "consistent unless someone deliberately opts out" replaces
 * "consistent until someone forgets".
 *
 * The ROUTES stay injected — Back goes to /:tag/events in the admin app and
 * /events in the community app, and Preview opens an absolute URL from the
 * admin app and a relative one from the community app, which is the whole
 * reason a hardcoded <tag>.cobuntu.com broke preview on custom domains.
 *
 * Under the title (feat/manage-page-redesign): the owner and what kind of owner
 * it is ("Community-owned"), then one line with when and where. On the right,
 * the "Your access" card says why this viewer sees the page: their
 * relationship ("You manage this as a co-host"), or why it is read-only
 * ("This event ended"). It replaced both the relationship text on the owner
 * line and the read-only banner that sat under the header.
 *
 * Then the /manage header redesign (Dec 2026): /manage is the EVENT, listed in
 * any number of communities, so it wears none of them. The tile is neutral, not
 * the community's colour; the state and the kind sit over a large title; when
 * and where join the owner line; and the "Your access" card became the grid
 * under it (You / You can / Listed on, ManageAccessGrid from the shared
 * package), which EventManagePage fills from the event and the viewer.
 */

export interface EventManageHeaderProps {
  breadcrumbs: Array<{ label: string; onClick?: () => void }>;
  title: string;
  /**
   * WHOSE event this is, drawn under the title as a mark and a name: the
   * community's icon (a rounded square) for a community-owned event, else the
   * creator's avatar (a circle). `eventManageOwner(event)` builds it.
   */
  owner?: ManageOwner | null;
  /**
   * What the viewer is to it, already worded by the app, e.g. "You manage this
   * as a co-host". `eventManageRelationship(...)` says which case applies; the
   * words are the app's, like every other label on this header.
   */
  relationship?: string | null;
  /**
   * Free text under the title. The manage pages no longer pass one: it carried
   * "Live · 48 attendees · EUR 20", which the page's own bar and Overview
   * already say, in place of the owner and relationship above. Kept so a
   * caller on an older pattern still renders.
   */
  subtitle?: string;
  /**
   * When and where, from `eventHeaderMeta(event)`. No longer drawn (Dec 2026):
   * the Details tab shows both. Kept so callers that pass it still compile.
   */
  meta?: HeaderMeta | null;
  /**
   * The "Your access" card. Absent: the card shows `relationship` when there
   * is one. EventManagePage passes the read-only explanation here.
   */
  access?: { title?: string | null; body: string } | null;
  /**
   * The grid's three answers. EventManagePage fills it from the event, the
   * viewer and what the page enforces; when present it replaces the card.
   */
  accessGrid?: ManageAccessInput | null;
  /**
   * The page draws the grid at the top of its Overview tab (EventManagePage
   * does, since 10 Dec 2026): the header then draws neither the grid nor the
   * card it replaces, and stays who owns it and its state.
   */
  accessGridOnOverview?: boolean;
  /** Opens the Communities tab from the grid's "Listed on" count. */
  onOpenListings?: () => void;
  /**
   * Who is looking, so EventManagePage can tell which role they hold. The same
   * object the app gives eventManageRelationship. The header itself never
   * reads it.
   */
  viewer?: ManageViewer | null;
  /**
   * The state, drawn as a fact beside the owner (Dec 2026). EventManagePage fills
   * it from the event (eventManageState):
   *   draft        unfinished (the item is still a DRAFT)
   *   cancelled    the host cancelled it (T-517), until it ends or is reopened
   *   paused       finished, and no community lists it as active
   *   live         a community lists it as active (worded "Active")
   *   ended        its end time has passed
   */
  state?: EventManageState | null;
  onBack: () => void;
  backLabel: string;
  onPreview: () => void;
  previewLabel: string;
  /**
   * The app's own extra buttons, drawn before Preview on the breadcrumb row
   * (or beside Back and Preview without breadcrumbs). The admin app puts
   * "Manage listing" here for an event its community carries. Give them the
   * `emui-hd-btn h-11 px-4 text-[14px]` classes to match.
   */
  actions?: React.ReactNode;
}

export type EventManageState = "ended" | "live" | "draft" | "cancelled" | "paused";

/*
 * The kind, drawn two-tone in the community's colour (Dec 2026, the picked
 * header): a tinted page, a solid header band, and one day marked. A plain
 * grey outline read as a placeholder at this size.
 */
const CalendarArt = () => (
  <svg className="emui-hd-art" viewBox="0 0 48 48" fill="none" aria-hidden>
    <rect x="6" y="9" width="36" height="33" rx="6" fill="var(--emui-kind-tint)" stroke="var(--emui-kind)" strokeWidth="2.5" />
    <path d="M6 15a6 6 0 0 1 6-6h24a6 6 0 0 1 6 6v4H6z" fill="var(--emui-kind)" />
    <path d="M16 5v8M32 5v8" stroke="var(--emui-kind)" strokeWidth="2.5" strokeLinecap="round" />
    {[[15, 27], [24, 27], [33, 27], [15, 35], [33, 35]].map(([cx, cy]) => (
      <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="2.2" fill="var(--emui-kind)" opacity=".35" />
    ))}
    <circle cx="24" cy="35" r="2.2" fill="var(--emui-kind)" />
  </svg>
);

/*
 * One colour per state, drawn as a dot before its word (Dec 2026). The state
 * used to sit in a 44px tinted tile with an icon (a flag for Ended), which
 * looked like a button beside the quick actions; it is a fact, so it reads as
 * one. Ended also says the day it ended.
 */
const STATE_LOOK: Record<EventManageState, { color: string }> = {
  live: { color: "#16a34a" },
  draft: { color: "#d97706" },
  cancelled: { color: "var(--mg-danger,#b42318)" },
  paused: { color: "#a1a1aa" },
  ended: { color: "#a1a1aa" },
};
const ExternalIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    <polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" />
  </svg>
);
const ShieldIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
  </svg>
);

const HEADER_CSS = `
.emui-hd-badge{--emui-kind:var(--brand-color,#52525b);--emui-kind-tint:color-mix(in srgb,var(--emui-kind) 18%,var(--mg-paper,#fff));width:56px;height:56px;border-radius:15px;background:linear-gradient(180deg,color-mix(in srgb,var(--emui-kind) 9%,var(--mg-paper,#fff)),color-mix(in srgb,var(--emui-kind) 5%,var(--mg-paper,#fff)));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--emui-kind) 14%,transparent);display:flex;align-items:center;justify-content:center;flex:none}
.emui-hd-art{width:30px;height:30px}
/* Two rows tall from 768px: level with the title (56px) and the facts under
   it (20px gap + 44px tiles: the owner and the state), so it fills the space
   left of the facts. */
/* Phones drop the kind badge: beside the title it pushed the title, hosts and state into an indented column. */
@media (max-width:767px){.emui-hd-badge{display:none}}
@media (min-width:768px){.emui-hd-badge{width:120px;height:120px;border-radius:24px}.emui-hd-art{width:56px;height:56px}}
.emui-hd-title{margin:0;font-family:var(--font-bebas,'Bebas Neue'),'Bebas Neue',Oswald,ui-sans-serif,sans-serif;font-weight:400;font-size:38px;line-height:1;color:var(--mg-ink,#18181b);text-wrap:balance;overflow-wrap:anywhere}
@media (min-width:768px){.emui-hd-title{font-size:56px}}
.emui-hd-ico{color:color-mix(in srgb,var(--mg-ink,#151515) 44%,transparent)}
.emui-hd-card{background:var(--mg-paper,#fff);border:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent);border-radius:14px;box-shadow:0 1px 2px rgba(0,0,0,.04),0 1px 4px rgba(0,0,0,.03)}
.emui-hd-wash{background:color-mix(in srgb,var(--mg-ink,#151515) 6%,transparent);color:color-mix(in srgb,var(--mg-ink,#151515) 64%,transparent);border-radius:999px!important}
.emui-hd-lbl{font-size:12.5px;font-weight:500;color:color-mix(in srgb,var(--mg-ink,#151515) 44%,transparent)}
/* Unlayered: beats any Tailwind v4 utility (those live in @layer), so never switch a
   .emui-hd-btn on or off with width classes; draw one button that fits every width. */
.emui-hd-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;background:color-mix(in srgb,var(--mg-ink,#151515) 4%,transparent);color:var(--mg-ink,#151515);border:0;border-radius:10px;font-weight:500;cursor:pointer;transition:background-color .15s ease}
.emui-hd-btn:hover{background:color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent)}
/* The facts under the title: a 44px tile, then one or two short lines. */
.emui-hd-fact{display:flex;align-items:center;gap:12px;min-width:0}
.emui-hd-tile{width:44px;height:44px;flex:none;border-radius:12px;background:color-mix(in srgb,var(--mg-ink,#151515) 5%,transparent);color:var(--mg-ink,#27272a);display:flex;align-items:center;justify-content:center}
.emui-hd-tile svg{width:20px;height:20px}
/* The state: a dot in the state's colour and its word, no tile (green Active,
   amber Draft, red Cancelled, grey Paused and Ended). From 768px a hairline sets it off
   the owner. */
.emui-hd-state{display:inline-flex;align-items:center;gap:9px;align-self:flex-start;font-size:14.5px;font-weight:500;line-height:1.25;color:var(--mg-ink2,#3f3f46);white-space:nowrap}
.emui-hd-dot{width:8px;height:8px;flex:none;border-radius:999px;background:var(--emui-state)}
.emui-hd-state[data-state="live"] .emui-hd-dot{box-shadow:0 0 0 4px color-mix(in srgb,var(--emui-state) 18%,transparent)}
.emui-hd-when{font-weight:400;color:color-mix(in srgb,var(--mg-ink,#151515) 44%,transparent)}
/* The state reads as part of the owner's line: beside it, after a thin divider, on a phone too. */
.emui-hd-state{align-self:center;margin-left:-6px;padding-left:18px;border-left:1px solid color-mix(in srgb,var(--mg-ink,#151515) 10%,transparent);min-height:28px}
@media (min-width:768px){.emui-hd-state{align-self:center;margin-left:-16px;padding-left:24px;border-left:1px solid color-mix(in srgb,var(--mg-ink,#151515) 10%,transparent);min-height:28px}}
.emui-hd-f1{font-size:15px;font-weight:600;line-height:1.25;color:var(--mg-ink,#18181b);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.emui-hd-f2{font-size:13px;line-height:1.35;color:color-mix(in srgb,var(--mg-ink,#151515) 44%,transparent);margin-top:2px}
`;

export function EventManageHeader({
  breadcrumbs,
  title,
  owner,
  relationship,
  subtitle,
  access,
  accessGrid,
  accessGridOnOverview,
  onOpenListings,
  meta,
  state,
  onBack,
  backLabel,
  onPreview,
  previewLabel,
  actions,
}: EventManageHeaderProps) {
  const t = useEventT("eventsUi.manageUi.manageHeader");
  const look = state ? STATE_LOOK[state] : null;
  const hasCrumbs = breadcrumbs.length > 0;

  // The card says why this viewer is here; the owner line says what the event is.
  const card = access ?? (relationship ? { title: null, body: relationship } : null);
  const ownership = owner ? (owner.kind === "community" ? t("communityOwned") : t("memberOwned")) : null;

  return (
    <div className="mb-7">
      <style>{HEADER_CSS}</style>
      {hasCrumbs && (
        <div className="mb-5 flex items-center gap-3 md:mb-7">
          {/* Scrolls rather than wraps on a phone. The first crumb IS Back. */}
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto whitespace-nowrap text-[14px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {breadcrumbs.map((crumb, i) => (
              <span key={i} className="flex items-center gap-2">
                {i > 0 && <span aria-hidden className="text-zinc-300">/</span>}
                {crumb.onClick ? (
                  <button onClick={crumb.onClick} className="cursor-pointer text-zinc-500 transition-colors hover:text-zinc-800">
                    {i === 0 && (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="mr-1.5 inline -mt-0.5">
                        <polyline points="15 18 9 12 15 6" />
                      </svg>
                    )}
                    {crumb.label}
                  </button>
                ) : (
                  <span className="truncate font-medium text-zinc-800">{crumb.label}</span>
                )}
              </span>
            ))}
          </div>
          {/* One Preview, labelled, at every width. There used to be an icon-only one
              for phones beside it, switched by md:hidden / hidden md:inline-flex; in an
              app on Tailwind v4 those utilities sit in a cascade layer and this header's
              own (unlayered) <style> beats them, so both showed everywhere. */}
          {actions ? <div className="-my-1.5 flex shrink-0 items-center gap-2">{actions}</div> : null}
          <button onClick={onPreview} className="emui-hd-btn -my-1.5 h-11 shrink-0 px-4 text-[14px]">
            <ExternalIcon />
            {previewLabel}
          </button>
        </div>
      )}

      <div className="flex flex-col gap-5 md:flex-row md:items-start md:gap-6">
        <div className="flex min-w-0 flex-1 items-start gap-4 md:gap-5">
          {/* The kind, as a picture: the word is its accessible name. */}
          <span className="emui-hd-badge" role="img" aria-label={t("kind")} data-testid="header-kind"><CalendarArt /></span>
          <div className="min-w-0 flex-1">
            <h1 className="emui-hd-title">{title}</h1>
            {/*
              * The owner and the state as facts, each a tile and short lines:
              * side by side on a desktop, stacked on a phone. When and where
              * were facts here too until Dec 2026; the Details tab already
              * shows both, so the header no longer repeats them.
              */}
            {(owner || look) && (
              <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3 md:gap-x-10">
                {owner && (
                  <div className="emui-hd-fact" data-testid="manage-owner-line">
                    <ManageOwnerMark owner={owner} size={44} />
                    <div className="min-w-0">
                      <div className="emui-hd-f1">{owner.name}</div>
                      {ownership && <div className="emui-hd-f2">{ownership}</div>}
                    </div>
                  </div>
                )}
                {/*
                  * The state, a dot and a word (Dec 2026). It was a tile at the
                  * owner's size, which read as one more button. An ended event
                  * also says when it ended.
                  */}
                {state && look && (
                  <div className="emui-hd-state" data-testid="header-state" data-state={state}>
                    <span className="emui-hd-dot" style={{ "--emui-state": look.color } as React.CSSProperties} aria-hidden />
                    <span>{t("state", { state })}</span>
                    {state === "ended" && meta?.endedOn ? <span className="emui-hd-when" data-testid="header-state-when">{"· "}{meta.endedOn}</span> : null}
                  </div>
                )}
              </div>
            )}
            {subtitle && <p className="mt-1 text-sm text-zinc-500">{subtitle}</p>}
          </div>
        </div>

        {!accessGrid && card && (
          <aside className="emui-hd-card flex items-start gap-3 px-4 py-3.5 md:w-[340px] md:shrink-0" data-testid="header-access">
            <span className="emui-hd-wash flex h-9 w-9 flex-none items-center justify-center rounded-[11px]" aria-hidden><ShieldIcon /></span>
            <div className="min-w-0">
              <h2 className="emui-hd-lbl m-0">{t("yourAccess")}</h2>
              {card.title ? <p className="mt-1 text-[14px] font-semibold text-zinc-900">{card.title}</p> : null}
              <p className={`${card.title ? "mt-0.5 text-[13px] text-zinc-600" : "mt-1 text-[14px] text-zinc-800"} leading-relaxed`}>{card.body}</p>
            </div>
          </aside>
        )}

        {/* No breadcrumb row to carry Preview: the pair stays here at every width. */}
        {!hasCrumbs && (
          <div className="flex items-center gap-2 md:shrink-0 [&>*]:flex-1 md:[&>*]:flex-none">
            <button onClick={onBack} className="emui-hd-btn h-11 px-4 text-[14px]" title={backLabel}>
              {backLabel}
            </button>
            {actions}
            <button onClick={onPreview} className="emui-hd-btn h-11 px-4 text-[14px]">
              <ExternalIcon />
              {previewLabel}
            </button>
          </div>
        )}
      </div>

      {accessGrid && !accessGridOnOverview ? <ManageAccessGrid {...accessGrid} onOpenListings={onOpenListings} className="mt-5 md:mt-6" /> : null}
    </div>
  );
}

"use client";

import * as React from "react";
import { ManageOwnerLine } from "./ManageOwnerLine";
import type { ManageOwner } from "./manageOwner";
import type { HeaderMeta } from "./headerMeta";
import { useEventT } from "../create-wizard/i18n";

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
   * When and where, from `eventHeaderMeta(event)`. EventManagePage fills it in
   * from the event when the app does not, so the apps need not change.
   */
  meta?: HeaderMeta | null;
  /**
   * The "Your access" card. Absent: the card shows `relationship` when there
   * is one. EventManagePage passes the read-only explanation here.
   */
  access?: { title?: string | null; body: string } | null;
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

const CalendarIcon = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4" /><path d="M8 2v4" /><path d="M3 10h18" />
  </svg>
);
const ExternalIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    <polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" />
  </svg>
);
const ClockIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
  </svg>
);
const PinIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" />
  </svg>
);
const GlobeIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="12" r="10" /><line x1="2" y1="12" x2="22" y2="12" />
    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
  </svg>
);
const ShieldIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
  </svg>
);

const HEADER_CSS = `
.emui-hd-badge{width:48px;height:48px;border-radius:15px;background:var(--brand-color,#cc8450);color:var(--brand-contrast,#fff);box-shadow:0 4px 0 color-mix(in srgb,var(--brand-color,#cc8450) 70%,#000);transform:rotate(-6deg);display:flex;align-items:center;justify-content:center;flex:none}
@media (min-width:768px){.emui-hd-badge{width:60px;height:60px;border-radius:19px;box-shadow:0 5px 0 color-mix(in srgb,var(--brand-color,#cc8450) 70%,#000)}}
.emui-hd-card{background:#fff;border:2px solid #efe6dd;border-bottom-width:4px;border-radius:18px}
.emui-hd-wash{background:color-mix(in srgb,var(--brand-color,#cc8450) 10%,#fff);color:color-mix(in srgb,var(--brand-color,#cc8450) 78%,#000)}
.emui-hd-lbl{font-size:11px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#8a6a52}
/* Unlayered: beats any Tailwind v4 utility (those live in @layer), so never switch a
   .emui-hd-btn on or off with width classes; draw one button that fits every width. */
.emui-hd-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;background:#fff;color:#18181b;border:2px solid #efe6dd;border-bottom-width:4px;border-radius:12px;font-weight:600;cursor:pointer;transition:border-color .15s ease,transform .15s ease}
.emui-hd-btn:hover{border-color:var(--brand-color,#cc8450)}
.emui-hd-btn:active{transform:translateY(2px)}
.emui-hd-chip{display:inline-flex;align-items:center;min-height:28px;padding:0 10px;border-radius:999px;border:2px solid #efe6dd;background:#fff;font-size:12.5px;font-weight:600;color:color-mix(in srgb,var(--brand-color,#cc8450) 78%,#000);cursor:pointer}
.emui-hd-chip:hover{border-color:var(--brand-color,#cc8450)}
`;

export function EventManageHeader({
  breadcrumbs,
  title,
  owner,
  relationship,
  subtitle,
  meta,
  access,
  onBack,
  backLabel,
  onPreview,
  previewLabel,
  actions,
}: EventManageHeaderProps) {
  const t = useEventT("eventsUi.manageUi.manageHeader");
  const [placesOpen, setPlacesOpen] = React.useState(false);
  const placesId = React.useId();
  const hasCrumbs = breadcrumbs.length > 0;

  // The card says why this viewer is here; the owner line says what the event is.
  const card = access ?? (relationship ? { title: null, body: relationship } : null);
  const ownership = owner ? (owner.kind === "community" ? t("communityOwned") : t("memberOwned")) : null;
  const places = meta?.places ?? [];
  const first = places[0];
  const placeLabel = (p: { kind: string; label: string }) => (p.kind === "ONLINE" ? t("online") : p.label);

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
          <span className="emui-hd-badge mt-1" aria-hidden><CalendarIcon /></span>
          <div className="min-w-0 flex-1">
            <h1 className="text-[24px] font-semibold leading-tight text-zinc-900 md:text-[30px]">{title}</h1>
            <ManageOwnerLine owner={owner} relationship={ownership} className="mt-2" />
            {subtitle && <p className="mt-1 text-sm text-zinc-500">{subtitle}</p>}
            {(meta?.when || first) && (
              <div className="mt-2.5 flex flex-col gap-2 text-[14px] text-zinc-700 md:flex-row md:flex-wrap md:items-center md:gap-x-5">
                {meta?.when && (
                  <span className="inline-flex items-center gap-2" data-testid="header-when">
                    <span className="text-[#8a6a52]"><ClockIcon /></span>
                    {meta.when}
                  </span>
                )}
                {first && (
                  <span className="inline-flex min-w-0 flex-wrap items-center gap-2" data-testid="header-where">
                    <span className="text-[#8a6a52]">{first.kind === "ONLINE" ? <GlobeIcon /> : <PinIcon />}</span>
                    <span className="min-w-0">{placeLabel(first)}</span>
                    {places.length > 1 && (
                      <button
                        type="button"
                        className="emui-hd-chip"
                        aria-expanded={placesOpen}
                        aria-controls={placesId}
                        aria-label={t("showAllLocations", { count: places.length })}
                        onClick={() => setPlacesOpen((o) => !o)}
                      >
                        {t("moreLocations", { count: places.length - 1 })}
                      </button>
                    )}
                  </span>
                )}
              </div>
            )}
            {places.length > 1 && placesOpen && (
              <ul id={placesId} className="emui-hd-card mt-3 flex list-none flex-col gap-2 p-3 text-[14px] text-zinc-700">
                {places.map((p, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <span className="text-[#8a6a52]">{p.kind === "ONLINE" ? <GlobeIcon /> : <PinIcon />}</span>
                    {placeLabel(p)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {card && (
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
    </div>
  );
}

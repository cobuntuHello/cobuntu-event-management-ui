"use client";

import { useState, useRef, useEffect, type ReactNode } from "react";
import { CalendarClock } from "lucide-react";
import { eventDateLocale, formatEventDate, formatEventTime, getTimezoneAbbr, PencilIcon, missingRequirementLabel } from "../helpers";
import { useEventT } from "../../create-wizard/i18n";
import { dayZone, eventDay } from "../../shared/eventDay";
import { ListingCover, coverFromEvent } from "@cobuntu/management-ui-shared";

interface Props {
  event: any;
  communityTag: string;
  isPublished: boolean;
  isPast: boolean;
  isLive: boolean;
  isPaid: boolean;
  attendeeCount: number;
  missingRequirements: string[];
  onEditName: () => void;
  onEditDateTime: () => void;
  onEditLocation: () => void;
  onEditPrice: () => void;
  onEditSlug: () => void;
  onEditBanner: () => void;
  // feat/manage-event-restructure: Distribution moved from a quick-edit
  // row to a row inside the SettingsDrawer. The prop is gone; the parent
  // (OverviewView) no longer passes it.
  // Description + Tags moved IN from the legacy EditEventDrawer and are
  // now quick-edit cards alongside Name / Slug / Location / Date / Price.
  onEditTags: () => void;
  /**
   * The viewer cannot change this event (ended, or somebody else's). Every
   * field then reads as plain text: no pencil on hover, no click (T-370).
   */
  readOnly?: boolean;
  /**
   * The name, the pictures, the tags and the category: what the event is
   * called and how it is filed. They stay editable after it ends (Dec 2026),
   * so a host can tidy a past series; only the when, where and price freeze.
   * Default: the same as readOnly.
   */
  curateReadOnly?: boolean;
  /** The category and sub-category, already resolved to names. Absent: no row. */
  category?: { label: string | null } | null;
  onEditCategory?: () => void;
  /** Held elsewhere (a venue booking): the date and place rows lock, and this note says where they change. */
  dateAndPlaceHeld?: ReactNode;
  /**
   * The "Event is published" line. Default true. False drops only that line
   * (a host app whose header already says the event is live); "Not published
   * yet" and its list of what is missing still show, since they ask for work.
   */
  publishedNote?: boolean;
}

export function EventCard({
  event, communityTag, isPublished, isPast, isLive, isPaid, attendeeCount, missingRequirements,
  onEditName, onEditDateTime, onEditLocation, onEditPrice, onEditSlug, onEditBanner,
  onEditTags,
  readOnly = false,
  curateReadOnly,
  category,
  onEditCategory,
  dateAndPlaceHeld,
  publishedNote = true,
}: Props) {
  // A field that cannot change any more: past, or not this viewer's to change.
  const locked = readOnly || isPast;
  // The date and place also lock while something outside the page holds them.
  const whenWhereLocked = locked || !!dateAndPlaceHeld;
  // Name, pictures, tags, category: open after the end (see curateReadOnly).
  const curateLocked = curateReadOnly ?? readOnly;
  const [urlCopied, setUrlCopied] = useState(false);
  const t = useEventT("eventsUi.manageUi.eventCard");
  const tl = useEventT("eventsUi.manageUi.eventLocationsField");
  // Online, with the link still to be added.
  const linkToCome = !event.onlineUrl
    && !!event.locations?.some((l: { kind?: string; url?: string | null }) => l.kind === "ONLINE" && !(l.url || "").trim());
  const [imgSize, setImgSize] = useState(280);
  const rightRef = useRef<HTMLDivElement>(null);
  // The day on the badge: the event's own while it has no hour.
  const startDate = eventDay(event?.startDate, event);
  const endDate = event?.endDate ? new Date(event.endDate) : null;

  useEffect(() => {
    if (!rightRef.current) return;
    const observer = new ResizeObserver(([entry]) => { setImgSize(entry.contentRect.height); });
    observer.observe(rightRef.current);
    return () => observer.disconnect();
  }, []);

  async function copyEventLink() {
    const url = `https://${communityTag}.cobuntu.com/events/${event.slug || event.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setUrlCopied(true);
      setTimeout(() => setUrlCopied(false), 2000);
    } catch { /* */ }
  }


  return (
    <div className="rounded-2xl bg-white shadow-sm ring-1 ring-zinc-100 overflow-hidden">
      <div className="flex flex-col sm:flex-row p-4 sm:p-5 gap-4 sm:gap-5">

        {/* Left: Event Image — on desktop a 1:1 square sized to the
            info column's height (inline style below). On mobile that
            square is overridden to a full-width 16:9 banner so the
            image doesn't squeeze the info rows into nothing. The
            `max-sm:!*` utilities force-override the inline style at
            < 640px. */}
        <div className="shrink-0 overflow-hidden rounded-xl relative group max-sm:!w-full max-sm:!h-auto max-sm:aspect-[16/9]" style={{ width: imgSize, height: imgSize }}>
            {!curateLocked && (
              <button onClick={onEditBanner} className="absolute inset-0 w-full h-full z-10 cursor-pointer" style={{ bottom: "40px" }} />
            )}
            <ListingCover listing={coverFromEvent(event)} priority />
            {!curateLocked && (
              <div onClick={onEditBanner}
                className="absolute top-3 right-3 h-8 w-8 bg-black/60 backdrop-blur-sm rounded-full flex items-center justify-center cursor-pointer hover:bg-black/80 transition-all z-20 opacity-0 group-hover:opacity-100">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
              </div>
            )}
            <button onClick={copyEventLink}
              className={`absolute bottom-0 left-0 right-0 backdrop-blur-md px-4 py-2.5 flex items-center gap-3 cursor-pointer rounded-b-xl border-t border-white/10 transition-all z-20 ${
                urlCopied ? "bg-emerald-600/90" : "bg-black/70 hover:bg-black/80"
              }`}>
              <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${urlCopied ? "bg-white/20" : "bg-white/10"}`}>
                {urlCopied ? (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>
                ) : (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" className="opacity-80"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                )}
              </div>
              <span className="text-sm font-medium text-[rgba(255,255,255,.9)]">{urlCopied ? t("linkCopied") : t("copyLink")}</span>
            </button>
        </div>

        {/* Right: Info Rows */}
        <div ref={rightRef} className="flex-1 flex flex-col justify-between min-h-0">
          <div className="flex flex-col gap-1 flex-1">
            {/* Name */}
            <InfoRow onClick={!curateLocked ? onEditName : undefined} disabled={curateLocked}
              icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-zinc-400"><path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>}>
              <p className="text-sm font-medium text-zinc-900 truncate">{event.name || t("untitled")}</p>
            </InfoRow>

            {/* Slug. Locks once the event is published — changing the
                slug after publish breaks every shared link (DMs, emails,
                calendar entries, partner sites). Hosts can still rename
                while in Draft. */}
            <InfoRow onClick={!isPublished && !readOnly ? onEditSlug : undefined} disabled={isPublished || readOnly}
              icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-zinc-400"><path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z"/><path d="M7 7h.01"/></svg>}>
              <div className="flex-1 min-w-0">
                <p className="text-xs text-zinc-400">
                  {t("slug")}{isPublished && <span className="ml-1 text-zinc-300">{t("slugLocked")}</span>}
                </p>
                <p className="text-sm font-medium text-zinc-900 truncate">{event.slug || t("notSet")}</p>
              </div>
            </InfoRow>

            {/* Distribution moved to SettingsDrawer (feat/manage-event-restructure). */}

            {/* Location */}
            <InfoRow onClick={!whenWhereLocked ? onEditLocation : undefined} disabled={whenWhereLocked}
              icon={(event.onlineUrl || linkToCome) && !event.physicalLocation
                ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-zinc-400"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>
                : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-zinc-400"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
              }>
              {event.physicalLocation && <p className="text-sm font-medium text-zinc-900">{event.physicalLocation}</p>}
              {event.onlineUrl && <p className="text-sm font-medium text-zinc-900 truncate">{event.onlineUrl}</p>}
              {linkToCome && <p className="text-sm font-medium text-zinc-900">{tl("linkToCome")}</p>}
              {!event.physicalLocation && !event.onlineUrl && !linkToCome && (
                <p className="text-sm text-zinc-400 italic">{isPast ? t("locationNeverSet") : t("locationTba")}</p>
              )}
            </InfoRow>

            {/* Date */}
            <InfoRow onClick={!whenWhereLocked ? onEditDateTime : undefined} disabled={whenWhereLocked}
              customIcon={
                <div className="shrink-0 w-11 h-11 rounded-lg border border-zinc-200 overflow-hidden flex flex-col relative">
                  {startDate ? (
                    <div className={`flex flex-col w-full h-full ${whenWhereLocked ? "" : "group-hover:opacity-0 transition-opacity"}`}>
                      <div className="bg-zinc-100 px-1.5 py-0.5 flex items-center justify-center">
                        <span className="text-[9px] font-medium text-zinc-500">
                          {startDate.toLocaleDateString(eventDateLocale(), { month: "short" })}
                        </span>
                      </div>
                      <div className="flex-1 flex items-center justify-center bg-white">
                        <span className="text-lg font-bold text-zinc-900 leading-none">{startDate.getDate()}</span>
                      </div>
                    </div>
                  ) : (
                    /* "Date to be announced" (T-320): an icon, not "---" over
                       "?", which read as a broken badge on a normal state. */
                    <div className={`flex w-full h-full items-center justify-center bg-white ${whenWhereLocked ? "" : "group-hover:opacity-0 transition-opacity"}`}>
                      <CalendarClock className="h-5 w-5 text-zinc-400" strokeWidth={2} />
                    </div>
                  )}
                  {!whenWhereLocked && (
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-zinc-100"><PencilIcon /></div>
                  )}
                </div>
              }>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium text-zinc-900">{startDate ? formatEventDate(event.startDate, dayZone(event)) : t("noDate")}</p>
                  {isLive && <span className="text-[12.5px] font-medium px-1.5 py-0.5 rounded-full bg-orange-100 text-orange-600">{t("live")}</span>}
                  {isPast && <span className="text-[12.5px] font-medium text-zinc-500">{t("ended")}</span>}
                </div>
                {startDate && endDate && (
                  <p className="text-sm text-zinc-500">
                    {event.timeToBeAnnounced ? t("noTime") : <>{formatEventTime(event.startDate)} - {formatEventTime(event.endDate)}</>}
                    {!event.timeToBeAnnounced && event.timezone && ` · ${getTimezoneAbbr(event.timezone)}`}
                  </p>
                )}
              </div>
            </InfoRow>

            {dateAndPlaceHeld && (
              <p className="px-1 text-xs text-zinc-500" data-testid="date-place-held">{dateAndPlaceHeld}</p>
            )}

            {/* No price row.
                Pricing has its own tab now, where the tier list and the
                donations sidecar live. A row here showed one number for an
                event that can carry several ticket types, and opened the same
                editor by a second route -- two entry points to one thing, one
                of which could only ever tell half the story.

                `onEditPrice` stays: it is still what the "publish at least one
                ticket tier" requirement links to, which is a fix-it shortcut
                rather than a second home for pricing. */}

            {/* Category and sub-category: the community's own taxonomy, where
                the event is filed. Shown only when the community has one. */}
            {category && (
              <InfoRow onClick={!curateLocked ? onEditCategory : undefined} disabled={curateLocked}
                icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-zinc-400"><path d="M20 10a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2.5a1 1 0 0 1-.8-.4l-.9-1.2A1 1 0 0 0 15 3h-2a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1Z"/><path d="M20 21a1 1 0 0 0 1-1v-3a1 1 0 0 0-1-1h-2.9a1 1 0 0 1-.88-.55l-.42-.85a1 1 0 0 0-.92-.6H13a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1Z"/><path d="M3 5a2 2 0 0 0 2 2h3"/><path d="M3 3v13a2 2 0 0 0 2 2h3"/></svg>}>
                <div className="flex-1 min-w-0" data-testid="details-category">
                  <p className="text-xs text-zinc-400">{t("category")}</p>
                  <p className="text-sm font-medium text-zinc-900 truncate">
                    {category.label ?? (curateLocked ? t("notSet") : t("addCategory"))}
                  </p>
                </div>
              </InfoRow>
            )}

            {/* Tags */}
            <InfoRow onClick={!curateLocked ? onEditTags : undefined} disabled={curateLocked}
              icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-zinc-400"><path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z"/><path d="M7 7h.01"/></svg>}>
              <div className="flex-1 min-w-0">
                <p className="text-xs text-zinc-400">{t("tags")}</p>
                <p className="text-sm font-medium text-zinc-900 truncate">
                  {event.tags && event.tags.length > 0
                    ? event.tags.map((t: any) => t.name || t.tag?.name).filter(Boolean).join(", ")
                    : curateLocked ? t("notSet") : t("addTags")}
                </p>
              </div>
            </InfoRow>

            {/* Publish status. Nothing once the event has ended: the header's
                state already says Ended, and a greyed eye repeating it read as
                one more field (Dec 2026). A published event also drops it
                when the host turns publishedNote off. */}
            {!isPast && (!isPublished || publishedNote) && (
            <div className="flex items-start gap-3 rounded-lg py-1" data-testid="event-publish-status">
              <div className="shrink-0 w-11 h-11 rounded-full flex items-center justify-center bg-black/[.06]">
                {isPublished ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-black/[.64]"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-amber-600"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                )}
              </div>
              <div className="flex-1 min-w-0 flex flex-col justify-center min-h-[2.75rem]">
                {isPublished ? (
                  <p className="text-sm font-medium text-emerald-600">{t("eventPublished")}</p>
                ) : missingRequirements.length > 0 ? (
                  // 2026-06-15 (feat/publish-tier-requirement): each missing
                  // requirement now renders as a clickable row that opens
                  // the matching edit modal — buyers go from "I don't know
                  // what's wrong" to "one click and I'm at the fix".
                  <>
                    <p className="text-sm font-medium text-amber-600 mb-1">{t("notPublishedYet")}</p>
                    <ul className="space-y-0.5">
                      {missingRequirements.map((req) => {
                        const action = readOnly ? null : resolveMissingRequirementAction(req, {
                          onEditName, onEditDateTime, onEditLocation, onEditPrice,
                        });
                        return (
                          <li key={req}>
                            {action ? (
                              <button
                                type="button"
                                onClick={action}
                                className="text-xs text-zinc-500 hover:text-zinc-900 cursor-pointer text-left flex items-start gap-1.5 group"
                              >
                                <span className="text-zinc-300 group-hover:text-amber-500 mt-0.5" aria-hidden>•</span>
                                <span className="group-hover:underline decoration-amber-300 underline-offset-2">
                                  {capitalize(missingRequirementLabel(req))}
                                </span>
                              </button>
                            ) : (
                              <span className="text-xs text-zinc-500 flex items-start gap-1.5">
                                <span className="text-zinc-300 mt-0.5" aria-hidden>•</span>
                                <span>{capitalize(missingRequirementLabel(req))}</span>
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </>
                ) : (
                  <p className="text-sm font-medium text-zinc-900">{t("readyToPublish")}</p>
                )}
              </div>
            </div>
            )}

          </div>

        </div>
      </div>
    </div>
  );
}

// Reusable clickable info row
function InfoRow({ children, onClick, disabled, icon, customIcon }: {
  children: React.ReactNode; onClick?: () => void; disabled?: boolean;
  icon?: React.ReactNode; customIcon?: React.ReactNode;
}) {
  const Component = onClick ? "button" : "div";
  return (
    <Component onClick={onClick} disabled={disabled} aria-disabled={disabled || undefined}
      className={`w-full flex items-center gap-3 rounded-lg transition-all text-left group py-1 ${
        onClick ? "hover:bg-zinc-50 cursor-pointer" : ""
      } ${disabled ? "opacity-50 cursor-not-allowed" : ""}`}>
      {customIcon || (
        <div className="shrink-0 w-11 h-11 rounded-lg border border-zinc-200 bg-white flex items-center justify-center relative overflow-hidden">
          {/* The pencil promises an edit: only on a row that opens one. */}
          <div className={onClick ? "group-hover:opacity-0 transition-opacity" : ""}>{icon}</div>
          {onClick && (
            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-zinc-100"><PencilIcon /></div>
          )}
        </div>
      )}
      {children}
    </Component>
  );
}

// 2026-06-15 (feat/publish-tier-requirement): map a missingRequirements
// string to the matching edit-modal opener. Keep the strings in sync
// with the producer in helpers.tsx — any new requirement that doesn't
// map here renders as plain text (no CTA), which is the safe fallback.
function resolveMissingRequirementAction(
  req: string,
  handlers: {
    onEditName: () => void;
    onEditDateTime: () => void;
    onEditLocation: () => void;
    onEditPrice: () => void;
  },
): (() => void) | null {
  if (req === "add a title") return handlers.onEditName;
  if (req === "set a valid start date" || req === "set a valid end date") return handlers.onEditDateTime;
  if (req === "add a location") return handlers.onEditLocation;
  if (req === "publish at least one ticket tier") return handlers.onEditPrice;
  return null;
}

// Strip HTML tags + decode common entities for a short inline preview of
// the description (rich-text field). Sufficient for a single-line truncated
// preview; the full editor opens in the modal.
//
// Capped at PREVIEW_MAX chars before CSS truncate so the row doesn't visually
// eat the whole card when descriptions are long — the CSS truncate (max-w
// from `truncate` class) still finishes the job per viewport width.
//
// Decodes both named entities (&amp; &lt; &gt; &nbsp; &quot;) and numeric
// entities (&#39; &#8217; etc) — the underlying TipTap output emits both
// depending on the character. Numeric entities used to leak through as
// literal `&#39;` in the preview.
const PREVIEW_MAX = 80;
function htmlStripPreview(html: string): string {
  if (!html) return "";
  const stripped = html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(parseInt(code, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
    .replace(/\s+/g, " ")
    .trim();
  if (stripped.length <= PREVIEW_MAX) return stripped;
  return stripped.slice(0, PREVIEW_MAX).trimEnd() + "…";
}

function capitalize(s: string): string {
  if (!s) return s;
  return s[0].toUpperCase() + s.slice(1);
}

"use client";

import type { CSSProperties } from "react";
import { ScanLine, UserCheck, ChevronRight } from "lucide-react";
import { useEventT } from "../create-wizard/i18n";
import { PAGE_BG, pill, tone, TEXT } from "../components/manageTable";
import { doorPhase, isIn, liveTickets, timeOf, type CheckIn } from "./checkInRules";

/**
 * The card wears the same soft fill as the "You / You can / Listed on" grid
 * right above it (ManageAccessGrid in management-ui-shared: 2.5% of the text
 * colour, 14px corners, no border), so it reads as part of the page's summary.
 * A white bordered box with a grey icon square looked like a loading skeleton.
 */
const panelStyle: CSSProperties = { background: tone(2.5), borderRadius: 14 };
/** The header's "Live" green (EventManageHeader), for "Tonight". */
const LIVE_GREEN = "#16a34a";

/**
 * The Overview's Check-in card (T-516, mock board 12; styled as option B,
 * "Panel", of board 14): between the
 * "You / You can / Listed on" strip and the numbers.
 *
 * Always there for whoever may check people in, so a co-host finds it any
 * day, but it only asks for attention on the day: before, one quiet button;
 * on the day, the count and Start check-in (brand colour) plus Scan tickets;
 * after, who came and who missed it.
 *
 * Counts come from the event's own attendee rows (live tickets, the same as
 * Attending), so the card needs no request of its own.
 */
export function CheckInCard({
  event,
  onStart,
  onScan,
  onSeeWhoCame,
  now = new Date(),
}: {
  event: any;
  onStart: () => void;
  onScan: () => void;
  onSeeWhoCame: () => void;
  now?: Date;
}) {
  const t = useEventT("eventsUi.manageUi.door");
  const phase = doorPhase(event, now);
  const tickets = liveTickets<{ status?: string; checkIn?: CheckIn | null }>(event?.attendees || []);
  const total = tickets.length;
  const inCount = tickets.filter(isIn).length;
  const tz = event?.timezone || undefined;
  const dateOf = (d: string | Date) => {
    try {
      return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: tz }).format(new Date(d));
    } catch {
      return new Date(d).toDateString();
    }
  };
  const start = event?.startDate ? new Date(event.startDate) : null;

  let sub = "";
  const noHour = event?.timeToBeAnnounced === true;
  if (phase === "before" && start && noHour) sub = t("cardBeforeNoTime", { date: dateOf(start), tickets: total });
  else if (phase === "day" && start && noHour) sub = t("cardTodayNoTime", { date: dateOf(start) });
  else if (phase === "before" && start) sub = t("cardBefore", { date: dateOf(start), time: timeOf(start, tz), tickets: total });
  else if (phase === "day" && start) sub = t("cardTonight", { date: dateOf(start), time: timeOf(start, tz) });
  else if (phase === "after") {
    const times = tickets.map((a) => a.checkIn?.at).filter(Boolean).map((s) => new Date(s as string).getTime()).sort((a, b) => a - b);
    const ended = event?.endDate ?? event?.startDate;
    sub = times.length
      ? t("cardEnded", { date: ended ? dateOf(ended) : "", from: timeOf(new Date(times[0]), tz), to: timeOf(new Date(times[times.length - 1]), tz) })
      : t("cardEndedNone", { date: ended ? dateOf(ended) : "" });
  }

  const outline = pill("outline");
  const primary = pill("primary");
  const numbers: Array<{ big: string; of?: string; label: string; testId: string }> =
    phase === "day"
      ? [
          { big: String(inCount), of: t("ofTickets", { count: total }), label: t("checkedInLabel"), testId: "checkin-card-in" },
          { big: String(Math.max(0, total - inCount)), label: t("toComeLabel"), testId: "checkin-card-tocome" },
        ]
      : phase === "after"
        ? [
            { big: String(inCount), of: t("ofTickets", { count: total }), label: t("cameLabel"), testId: "checkin-card-came" },
            { big: String(Math.max(0, total - inCount)), label: t("missedLabel"), testId: "checkin-card-missed" },
          ]
        : [];

  // Tonight: green, the same green as the header's "Live". Ended: a grey dot.
  // Before the day there is nothing live to mark, so no dot.
  const dot = phase === "day" ? LIVE_GREEN : phase === "after" ? tone(35) : null;

  return (
    <section
      data-testid="checkin-card"
      data-phase={phase}
      className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:gap-0 sm:px-6 sm:py-[18px]"
      style={panelStyle}
      aria-label={t("cardTitle")}
    >
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
          style={{ background: PAGE_BG, boxShadow: `inset 0 0 0 1px ${tone(8)}`, color: TEXT }}
          aria-hidden="true"
        >
          <UserCheck size={20} strokeWidth={1.75} />
        </span>
        <div className="min-w-0">
          <div className="text-[16px] font-semibold" style={{ color: TEXT }}>{t("cardTitle")}</div>
          {sub && (
            <div className="mt-1 flex items-center gap-[7px] text-[13.5px]" style={{ color: tone(62) }}>
              {dot && <span data-testid="checkin-card-dot" data-dot={phase === "day" ? "live" : "ended"} className="h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: dot }} aria-hidden="true" />}
              <span className="min-w-0">{sub}</span>
            </div>
          )}
        </div>
      </div>

      {numbers.length > 0 && (
        <div className="flex">
          {numbers.map((n, i) => (
            <div
              key={n.testId}
              data-testid={n.testId}
              className={`min-w-[96px] pr-6 sm:px-7 ${i > 0 ? "pl-6 border-l" : "sm:border-l"}`}
              style={{ borderColor: tone(8) }}
            >
              <div className="text-[12.5px] font-medium" style={{ color: tone(44) }}>{n.label}</div>
              <div className="mt-1 text-[22px] font-semibold leading-tight tabular-nums" style={{ color: TEXT }}>
                {n.big}
                {n.of && <span className="ml-1 text-[14px] font-medium" style={{ color: tone(55) }}>{n.of}</span>}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex shrink-0 gap-2.5 sm:pl-6">
        {phase === "before" && (
          <button type="button" onClick={onStart} className={outline.className} style={outline.style}>
            <UserCheck size={17} strokeWidth={1.75} aria-hidden="true" />{t("openCheckIn")}
          </button>
        )}
        {phase === "day" && (
          <>
            <button type="button" onClick={onScan} className={outline.className} style={outline.style}>
              <ScanLine size={17} strokeWidth={1.75} aria-hidden="true" />{t("scanTickets")}
            </button>
            <button type="button" onClick={onStart} className={primary.className} style={primary.style}>
              <UserCheck size={17} strokeWidth={1.75} aria-hidden="true" />{t("startCheckIn")}
            </button>
          </>
        )}
        {phase === "after" && (
          <button type="button" onClick={onSeeWhoCame} className={outline.className} style={outline.style}>
            {t("seeWhoCame")}<ChevronRight size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    </section>
  );
}

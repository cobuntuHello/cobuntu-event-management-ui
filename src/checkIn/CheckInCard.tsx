"use client";

import { ScanLine, UserCheck, ChevronRight } from "lucide-react";
import { useEventT } from "../create-wizard/i18n";
import { cardStyle, pill, tone, TEXT } from "../components/manageTable";
import { doorPhase, isIn, liveTickets, timeOf, type CheckIn } from "./checkInRules";

/**
 * The Overview's Check-in card (T-516, mock board 12): between the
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
  if (phase === "before" && start) sub = t("cardBefore", { date: dateOf(start), time: timeOf(start, tz), tickets: total });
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

  return (
    <section
      data-testid="checkin-card"
      data-phase={phase}
      className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:gap-5 sm:px-6 sm:py-5"
      style={cardStyle}
      aria-label={t("cardTitle")}
    >
      <div className="flex min-w-0 items-center gap-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ background: tone(5), color: TEXT }} aria-hidden="true">
          <UserCheck size={20} strokeWidth={1.75} />
        </span>
        <div className="min-w-0">
          <div className="text-[16px] font-semibold" style={{ color: TEXT }}>{t("cardTitle")}</div>
          {sub && <div className="mt-0.5 text-[13px]" style={{ color: tone(55) }}>{sub}</div>}
        </div>
      </div>

      {numbers.length > 0 && (
        <div className="flex gap-7 sm:ml-auto sm:pr-2">
          {numbers.map((n) => (
            <div key={n.testId} data-testid={n.testId}>
              <div className="text-[26px] font-medium leading-none tabular-nums" style={{ color: TEXT }}>
                {n.big}
                {n.of && <span className="ml-1 text-[15px]" style={{ color: tone(55) }}>{n.of}</span>}
              </div>
              <div className="mt-1 text-[12.5px]" style={{ color: tone(55) }}>{n.label}</div>
            </div>
          ))}
        </div>
      )}

      <div className={`flex shrink-0 gap-2.5 ${numbers.length ? "" : "sm:ml-auto"}`}>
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

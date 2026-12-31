import { zonedInstant } from "../ui/event-timestamps";

/**
 * "Time to be announced" (events.timeToBeAnnounced): the event has its day
 * while its hour is still open. The server keeps such an event as the whole
 * day in the event's own time zone, so its start is a midnight nobody should
 * read as an hour. Before printing an event's hour, or asking whether it has
 * started, ask here.
 */
export interface EventTimes {
  startDate?: string | Date | null;
  endDate?: string | Date | null;
  timezone?: string | null;
  timeToBeAnnounced?: boolean | null;
}

const at = (value: string | Date | null | undefined): Date | null => {
  if (!value) return null;
  const date = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(date.getTime()) ? null : date;
};

/**
 * The calendar date `timezone` is on at this instant, returned as a Date at
 * LOCAL midnight so a date picker (which reads local getters) shows the
 * event-zone day.
 *
 * Without this the picker showed the BROWSER's day: an event at 23:00Z is
 * July 2nd in Lisbon but July 1st in New York, so a NY organiser opening it saw
 * the 1st and saving moved the event back a day.
 */
export function dateInTimezone(value: Date | string | null | undefined, timezone: string): Date | null {
  const date = at(value);
  if (!date) return null;
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: timezone })
    .format(date)
    .match(/\d+/g)!
    .map(Number);
  return new Date(y!, m! - 1, d!);
}

/** The zone an event's day is read in while it has no hour; undefined (the host's own) once it has one. */
export function dayZone(event: EventTimes | null | undefined): string | undefined {
  return event?.timeToBeAnnounced ? event.timezone || undefined : undefined;
}

/**
 * The event's start as the host's calendar shows it. With no hour the day is
 * the event's own, wherever the host is.
 */
export function eventDay(value: string | Date | null | undefined, event: EventTimes | null | undefined): Date | null {
  const zone = dayZone(event);
  return zone ? dateInTimezone(value, zone) : at(value);
}

/** Has it started? With no hour, once its first day is over: midnight is not when it starts. */
export function hasStarted(event: EventTimes | null | undefined, now: Date = new Date()): boolean {
  const start = at(event?.startDate);
  if (!start) return false;
  if (!event?.timeToBeAnnounced) return start <= now;
  const zone = event.timezone || "UTC";
  return dateInTimezone(start, zone)! < dateInTimezone(now, zone)!;
}

/**
 * What a save sends for days with no hour. The server keeps the whole days
 * whatever the hours are; these sit in the middle of the day because a clock
 * change can skip midnight and land on the day before.
 */
export function daysWithoutAnHour(startDate: Date, endDate: Date, timezone: string) {
  return {
    startDate: new Date(zonedInstant(startDate, "12:00", timezone)).toISOString(),
    endDate: new Date(zonedInstant(endDate, "13:00", timezone)).toISOString(),
    timeToBeAnnounced: true as const,
  };
}

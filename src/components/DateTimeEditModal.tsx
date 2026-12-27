"use client";

import { useState } from "react";
import { ModalShell } from "../ui/modal-shell";
import { EventTimestamps } from "../ui/event-timestamps";
import { useEventT } from "../create-wizard/i18n";
import { useUpdateEvent } from "../config";
import { UndatedTermsWindow } from "../signup/UndatedTermsWindow";
import { NotifyAttendeesStep, NOTIFY_STEP_WIDTH, useSaveWithNotify } from "./NotifyAttendeesStep";
import { CalendarClock } from "lucide-react";
import { ModalHeading, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";

/**
 * Event times are stored UTC with the intended wall-clock timezone alongside
 * (`events.timezone`). Everything the organiser sees and edits in this modal is
 * wall clock IN THAT ZONE, never the browser's. The browser's own zone must not
 * appear in any calculation here: an organiser in New York editing a Lisbon
 * event has to see and save Lisbon time.
 *
 * The helpers below therefore route every conversion through
 * `Intl.DateTimeFormat` with an explicit `timeZone` and `Date.UTC`, and never
 * through the local-time `Date` getters/constructor. The one exception is the
 * `Date` handed to the date picker, which is deliberately built at LOCAL
 * midnight carrying the event-zone calendar date, so the picker (which reads
 * local getters) displays the right day. `dateTimeToUTC` reads the same local
 * getters back, so the pair stays consistent.
 */

/** Wall-clock HH:MM that `timeZone` shows at this instant. */
function formatTimeInTimezone(
  utcDate: Date | string | null | undefined,
  timezone: string
): string {
  if (!utcDate) return "15:00";
  const date = typeof utcDate === "string" ? new Date(utcDate) : utcDate;
  if (Number.isNaN(date.getTime())) return "15:00";
  // hourCycle h23 rather than hour12:false — some ICU builds render midnight as
  // "24:00" under hour12:false, which would round-trip to the wrong day.
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: timezone,
  }).format(date);
}

/**
 * The calendar date `timeZone` is on at this instant, returned as a Date at
 * LOCAL midnight so the date picker renders the event-zone day.
 *
 * Without this the picker showed the BROWSER's day: an event at 23:00Z is
 * July 2nd in Lisbon but July 1st in New York, so a NY organiser opening it saw
 * the 1st and saving moved the event back a day.
 */
function dateInTimezone(
  utcDate: Date | string | null | undefined,
  timezone: string
): Date | null {
  if (!utcDate) return null;
  const date = typeof utcDate === "string" ? new Date(utcDate) : utcDate;
  if (Number.isNaN(date.getTime())) return null;
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: timezone,
  })
    .format(date)
    .match(/\d+/g)!
    .map(Number);
  return new Date(y!, m! - 1, d!);
}

/**
 * `timeZone`'s offset from UTC at a given instant, in ms. Positive east of
 * Greenwich. Derived by reading the zone's wall clock back as if it were UTC.
 */
function tzOffsetMs(instant: Date, timeZone: string): number {
  const [y, mo, d, h, mi, s] = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZone,
  })
    .format(instant)
    .match(/\d+/g)!
    .map(Number);
  return Date.UTC(y!, mo! - 1, d!, h!, mi!, s!) - instant.getTime();
}

/**
 * Wall clock (`date`'s calendar day + `timeStr`) in `timezone` → UTC ISO string.
 *
 * Two passes: the offset depends on the instant, and the instant depends on the
 * offset. The first pass guesses using the offset at the wall time read as UTC;
 * the second re-reads the offset at that guess, which lands the DST-transition
 * days correctly.
 */
function dateTimeToUTC(date: Date, timeStr: string, timezone: string): string {
  const [hours, minutes] = timeStr.split(":").map(Number);
  const wallAsUTC = Date.UTC(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    hours || 0,
    minutes || 0,
    0
  );
  let ms = wallAsUTC - tzOffsetMs(new Date(wallAsUTC), timezone);
  ms = wallAsUTC - tzOffsetMs(new Date(ms), timezone);
  return new Date(ms).toISOString();
}

interface Props {
  event: any;
  communityTag: string;
  onClose: () => void;
  onSaved: () => void;
  showToast: (msg: string) => void;
}

export function DateTimeEditModal({ event, communityTag, onClose, onSaved, showToast }: Props) {
  const t = useEventT("eventsUi.manageUi.dateTimeEditModal");
  const tn = useEventT("eventsUi.manageUi.notifyAttendees");
  const flow = useSaveWithNotify(communityTag, event.id);
  const tc = useEventT("eventsUi.manageUi.overviewCommon");
  const tz = event.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;

  // Both halves of the picker are seeded in the EVENT's zone, not the browser's
  // — see the helper block above.
  const [startDate, setStartDate] = useState<Date | null>(dateInTimezone(event.startDate, tz));
  const [endDate, setEndDate] = useState<Date | null>(dateInTimezone(event.endDate, tz));
  const [startTime, setStartTime] = useState(formatTimeInTimezone(event.startDate, tz));
  const [endTime, setEndTime] = useState(formatTimeInTimezone(event.endDate, tz));
  const [timezone, setTimezone] = useState(tz);
  const [saving, setSaving] = useState(false);
  // "Date to be announced" (T-320): on when the event has no start date yet.
  const [tba, setTba] = useState<boolean>(!event.startDate);
  /*
   * Taking the date off an event that takes payments: the server asks for the
   * terms first (UNDATED_TERMS_REQUIRED). Holds that save, to send it again
   * with the agreement once the host gives it.
   */
  const [termsFor, setTermsFor] = useState<Record<string, unknown> | null>(null);
  const [termsError, setTermsError] = useState<string | null>(null);
  const updateEvent = useUpdateEvent();

  function failed(err: any, body: Record<string, unknown>) {
    if (err?.code !== "UNDATED_TERMS_REQUIRED") { showToast(err.message); return; }
    setTermsError(null);
    setTermsFor(body);
  }

  async function agree() {
    if (!termsFor || saving) return;
    setSaving(true);
    try {
      await updateEvent(communityTag, event.id, { ...termsFor, acceptUndatedTerms: true });
      showToast(t("updated"));
      onSaved();
    } catch (err: any) {
      setTermsError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function save() {
    if (!tba && (!startDate || !endDate)) return;
    setSaving(true);
    let body: Record<string, unknown> = {};
    try {
      /*
       * BOTH dates as null is the server's "clear the schedule" signal; a single
       * null still means "no change" there. The server refuses the clear while
       * people hold places on an event with paid tickets or donations, and that
       * message is shown as-is.
       */
      const schedule = tba
        ? { startDate: null, endDate: null }
        : {
            startDate: dateTimeToUTC(startDate!, startTime, timezone),
            endDate: dateTimeToUTC(endDate!, endTime, timezone),
          };
      // Asks "tell your attendees?" first when people are registered: a new
      // date or time is exactly what they need to hear about.
      body = { ...schedule, timezone };
      const outcome = await flow.save(body);
      if (outcome === "saved") {
        showToast(t("updated"));
        onSaved();
      }
    } catch (err: any) {
      failed(err, body);
    } finally {
      setSaving(false);
    }
  }

  async function confirm(notify: boolean) {
    const count = flow.pending?.preview.recipients.total ?? 0;
    setSaving(true);
    try {
      await flow.confirm(notify);
      showToast(notify ? tn("savedAndEmailing", { count }) : t("updated"));
      onSaved();
    } catch (err: any) {
      failed(err, { ...flow.pending?.body, notifyAttendees: notify });
    } finally {
      setSaving(false);
    }
  }

  if (termsFor) {
    return <UndatedTermsWindow removesDate onAgree={agree} onClose={() => setTermsFor(null)} saving={saving} error={termsError} />;
  }

  if (flow.pending) {
    return (
      <ModalShell onClose={onClose} width={NOTIFY_STEP_WIDTH}>
        {/* The first date, and taking the date back, are always emailed to the people signed up. */}
        <NotifyAttendeesStep preview={flow.pending.preview} saving={saving} onBack={flow.back} onConfirm={confirm} alwaysEmails={tba !== !event.startDate} />
      </ModalShell>
    );
  }

  return (
    <ModalShell onClose={onClose} width="w-full sm:w-[540px]">
      <ModalHeading onClose={onClose} icon={<CalendarClock />} title={t("title")} className="mb-4" />
      <EventTimestamps
        startDate={startDate}
        endDate={endDate}
        startTime={startTime}
        endTime={endTime}
        timezone={timezone}
        onStartDateChange={setStartDate}
        onEndDateChange={setEndDate}
        onStartTimeChange={setStartTime}
        onEndTimeChange={setEndTime}
        onTimezoneChange={setTimezone}
        tba={tba}
        onTbaChange={setTba}
      />
      <div className="flex justify-end gap-2 mt-5">
        <button onClick={onClose} className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}>{tc("cancel")}</button>
        <button
          onClick={save}
          disabled={saving || (!tba && (!startDate || !endDate))}
          className={MODAL_BUTTON_PRIMARY} style={MODAL_BUTTON_PRIMARY_STYLE}
        >
          {saving ? tc("savingDots") : tc("save")}
        </button>
      </div>
    </ModalShell>
  );
}

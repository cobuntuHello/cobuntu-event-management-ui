"use client";

import React, { useState, useEffect } from "react";
import { Globe, Search, Calendar as CalendarIcon, Clock, Check } from "lucide-react";
import { Button } from "./button";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { Calendar } from "./calendar";
import { cn } from "./utils";
import { format } from "date-fns";
import { useEventT } from "../create-wizard/i18n";
import { useDateFnsLocale } from "./date-locale";

interface EventTimestampsProps {
  startDate: Date | null;
  endDate: Date | null;
  startTime: string;
  endTime: string;
  timezone: string;
  onStartDateChange: (date: Date | null) => void;
  onEndDateChange: (date: Date | null) => void;
  onStartTimeChange: (time: string) => void;
  onEndTimeChange: (time: string) => void;
  onTimezoneChange: (timezone: string) => void;
  className?: string;
  disabled?: boolean;
  errors?: { startDate?: string; endDate?: string; startTime?: string; endTime?: string };
  /**
   * Match the surrounding detail rows instead of looking like form controls.
   *
   * On the create page these sit inside a zinc-50 card next to "Add location"
   * / "Add description", and the default outlined buttons read as a different
   * kind of thing entirely — hard borders and white fills against flat tinted
   * rows. Opt-in rather than global: DateTimeEditModal and EditEventDrawer
   * render this on white, where a bordered control is the right call.
   */
  flat?: boolean;
  /**
   * "Date to be announced" (T-320). Opt-in: pass `onTbaChange` and the choice
   * above the pickers offers "Add date later". While `tba` is on, the pickers are hidden and a
   * note says the event is display only until it has a date (the server
   * refuses every place on a dateless event, EVENT_NOT_SCHEDULED). The caller
   * decides what "on" sends: the create wizard omits both dates, the manage
   * modal sends both as null.
   */
  tba?: boolean;
  onTbaChange?: (tba: boolean) => void;
  /**
   * "Time to be announced" (events.timeToBeAnnounced). Opt-in like `tba`: pass
   * `onTimeTbaChange` and the choice offers "Add time later". While it is on the
   * days stay and the hours are hidden. It is never on together with `tba`.
   */
  timeTba?: boolean;
  onTimeTbaChange?: (timeTba: boolean) => void;
  /**
   * Creation wizard v2's calendar-page layout (approved 28 Nov 2026): the
   * start day as a tear-off calendar page (tappable: it opens the start date),
   * then Starts and Ends each with their date and time, how long it runs, and
   * the timezone. Same pickers and rules as the default layout.
   */
  calendar?: boolean;
  /**
   * The creation wizard's picker design (T-532, approved 17 Dec 2026): one
   * raised calendar with a footer that says when the event ends (or starts), a
   * grey band over a multi-day range, an End time list that shows how long each
   * choice makes it, and a timezone picker that opens under its tile with the
   * city first and the offset and time there on every row. Phones get bottom
   * sheets. Same fields, rules and data as the default; opt-in so the manage
   * modal and drawer, which render this on white, keep what they have.
   */
  clean?: boolean;
}

/** Offset of `tz` from UTC at the instant `ms`, in minutes (Paris in winter: 60). */
export function tzOffsetMinutes(tz: string, ms: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(ms));
  const n = (type: string) => Number(parts.find((x) => x.type === type)?.value);
  const asUtc = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
}

/** The instant a wall-clock date and "HH:mm" is, when read in `tz` (twice, so a DST edge settles). */
export function zonedInstant(date: Date, hm: string, tz: string): number {
  const [h, m] = hm.split(":").map(Number);
  const guess = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), h, m);
  const first = guess - tzOffsetMinutes(tz, guess) * 60000;
  return guess - tzOffsetMinutes(tz, first) * 60000;
}

/** "UTC+0", "UTC+5:30", "UTC−5". */
export function formatUtcOffset(minutes: number): string {
  if (minutes === 0) return "UTC+0";
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `UTC${minutes < 0 ? "\u2212" : "+"}${h}${m ? ":" + String(m).padStart(2, "0") : ""}`;
}

/** "15:30" on the clock in `tz` at the instant `ms`. */
export function clockIn(tz: string, ms: number): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms));
}

/** "Europe" for "Europe/Lisbon": the one line of context the list has without a country table. */
function zoneArea(value: string): string {
  return (value.split("/")[0] || value).replace(/_/g, " ");
}

/** The browser's own timezone, or null when it will not say. */
function detectedZone(): string | null {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch { return null; }
}

/** The clean wizard's calendar: round raised arrows, ink for the chosen day, an ink ring for today, no blue. */
const CLEAN_CALENDAR_CLASSES = {
  months: "flex flex-col",
  month: "relative space-y-2",
  month_caption: "flex h-9 items-center justify-center",
  caption_label: "text-[15px] font-semibold text-zinc-900",
  nav: "absolute inset-x-0 top-0 z-10 flex h-9 items-center justify-between",
  button_previous: "cw2-raised inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-zinc-700",
  button_next: "cw2-raised inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-zinc-700",
  month_grid: "w-full border-collapse",
  weekdays: "flex",
  weekday: "flex h-7 w-10 items-center justify-center text-[11px] font-semibold uppercase tracking-[.06em] text-zinc-500",
  week: "flex w-full",
  day: "relative h-10 w-10 p-0 text-center text-sm",
  day_button: "inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full p-0 text-sm font-normal text-zinc-900 transition-colors hover:bg-zinc-100",
  selected: "[&>button]:bg-zinc-900 [&>button]:font-semibold [&>button]:text-white [&>button]:hover:bg-zinc-900",
  today: "[&>button]:font-semibold [&>button]:shadow-[inset_0_0_0_1.5px_#18181b]",
  outside: "invisible",
  disabled: "[&>button]:pointer-events-none [&>button]:text-zinc-300 [&>button]:hover:bg-transparent",
  hidden: "invisible",
};
const CLEAN_RANGE_CLASSES = {
  rangeStart: "bg-[linear-gradient(90deg,transparent_50%,#f4f4f5_50%)]",
  rangeEnd: "bg-[linear-gradient(90deg,#f4f4f5_50%,transparent_50%)]",
  rangeMid: "bg-zinc-100",
};

// 30-min time slots
const TIME_OPTIONS: string[] = [];
for (let h = 0; h < 24; h++) {
  for (let m = 0; m < 60; m += 30) {
    TIME_OPTIONS.push(`${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`);
  }
}

// Common timezones
const TIMEZONE_OPTIONS = [
  { value: "Europe/Lisbon", label: "Lisbon", labelKey: "tzLisbon", offset: "UTC+0/+1" },
  { value: "Europe/London", label: "London", labelKey: "tzLondon", offset: "UTC+0/+1" },
  { value: "Europe/Paris", label: "Paris", labelKey: "tzParis", offset: "UTC+1/+2" },
  { value: "Europe/Berlin", label: "Berlin", labelKey: "tzBerlin", offset: "UTC+1/+2" },
  { value: "Europe/Madrid", label: "Madrid", labelKey: "tzMadrid", offset: "UTC+1/+2" },
  { value: "Europe/Rome", label: "Rome", labelKey: "tzRome", offset: "UTC+1/+2" },
  { value: "America/New_York", label: "New York", labelKey: "tzNewYork", offset: "UTC-5/-4" },
  { value: "America/Chicago", label: "Chicago", labelKey: "tzChicago", offset: "UTC-6/-5" },
  { value: "America/Denver", label: "Denver", labelKey: "tzDenver", offset: "UTC-7/-6" },
  { value: "America/Los_Angeles", label: "Los Angeles", labelKey: "tzLosAngeles", offset: "UTC-8/-7" },
  { value: "America/Sao_Paulo", label: "São Paulo", labelKey: "tzSaoPaulo", offset: "UTC-3" },
  { value: "Asia/Tokyo", label: "Tokyo", labelKey: "tzTokyo", offset: "UTC+9" },
  { value: "Asia/Shanghai", label: "Shanghai", labelKey: "tzShanghai", offset: "UTC+8" },
  { value: "Asia/Dubai", label: "Dubai", labelKey: "tzDubai", offset: "UTC+4" },
  { value: "Asia/Singapore", label: "Singapore", labelKey: "tzSingapore", offset: "UTC+8" },
  { value: "Asia/Kolkata", label: "Kolkata", labelKey: "tzKolkata", offset: "UTC+5:30" },
  { value: "Australia/Sydney", label: "Sydney", labelKey: "tzSydney", offset: "UTC+10/+11" },
  { value: "Pacific/Auckland", label: "Auckland", labelKey: "tzAuckland", offset: "UTC+12/+13" },
  { value: "Africa/Johannesburg", label: "Johannesburg", labelKey: "tzJohannesburg", offset: "UTC+2" },
  { value: "Africa/Lagos", label: "Lagos", labelKey: "tzLagos", offset: "UTC+1" },
];

export function EventTimestamps({
  startDate, endDate, startTime, endTime, timezone,
  onStartDateChange, onEndDateChange, onStartTimeChange, onEndTimeChange, onTimezoneChange,
  className, disabled = false, errors, flat = false, tba = false, onTbaChange, timeTba = false, onTimeTbaChange, calendar = false, clean = false,
}: EventTimestampsProps) {
  const [isStartDateOpen, setIsStartDateOpen] = useState(false);
  const [isEndDateOpen, setIsEndDateOpen] = useState(false);
  const [isStartTimeOpen, setIsStartTimeOpen] = useState(false);
  const [isEndTimeOpen, setIsEndTimeOpen] = useState(false);
  const [isTimezoneOpen, setIsTimezoneOpen] = useState(false);
  const [timezoneSearch, setTimezoneSearch] = useState("");
  const t = useEventT("eventsUi.manageUi.eventTimestamps");
  const dateLocale = useDateFnsLocale();
  const TIMEZONES = TIMEZONE_OPTIONS.map((tz) => ({ ...tz, label: t(tz.labelKey) }));

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Auto-update end date when start date changes
  useEffect(() => {
    if (startDate && endDate && endDate < startDate) onEndDateChange(startDate);
  }, [startDate, endDate, onEndDateChange]);

  // Auto-update end time when same day
  useEffect(() => {
    // The hours are hidden, and moving them could move the end to the next day.
    if (timeTba) return;
    if (startDate && endDate && startTime && endTime && startDate.getTime() === endDate.getTime()) {
      const [sh, sm] = startTime.split(":").map(Number);
      const [eh, em] = endTime.split(":").map(Number);
      const startMin = sh * 60 + sm;
      const endMin = eh * 60 + em;
      if (endMin <= startMin + 30) {
        const newEnd = startMin + 30;
        if (newEnd >= 1440) {
          const nextDay = new Date(startDate);
          nextDay.setDate(nextDay.getDate() + 1);
          onEndDateChange(nextDay);
          onEndTimeChange("00:00");
        } else {
          onEndTimeChange(`${Math.floor(newEnd / 60).toString().padStart(2, "0")}:${(newEnd % 60).toString().padStart(2, "0")}`);
        }
      }
    }
  }, [startDate, endDate, startTime, endTime, timeTba, onEndDateChange, onEndTimeChange]);

  const formatDateDisplay = (date: Date | null) => {
    if (!date) return t("selectDate");
    return format(date, "EEE, d MMM", { locale: dateLocale });
  };

  /**
   * Weekday is dropped below `sm` so the date trigger fits beside the time
   * trigger and the timezone box in a single row instead of the whole
   * Start/End block wrapping onto its own line under the date picker (the
   * layout used to switch to `flex-col` below `sm` for exactly this reason —
   * see the row wrapper below). "22 Sep" instead of "Tue, 22 Sep" is enough
   * to disambiguate on a form you're actively editing.
   */
  const formatDateDisplayCompact = (date: Date | null) => {
    if (!date) return t("select");
    return format(date, "d MMM", { locale: dateLocale });
  };

  const getAvailableTimeOptions = (selectedDate: Date | null, isEnd: boolean = false) => {
    let minTime = 0;
    if (isEnd && startDate && startTime && selectedDate && selectedDate.getTime() === startDate.getTime()) {
      const [sh, sm] = startTime.split(":").map(Number);
      minTime = sh * 60 + sm + 30;
    }
    return TIME_OPTIONS.filter(opt => {
      const [h, m] = opt.split(":").map(Number);
      return h * 60 + m > minTime;
    });
  };

  /*
   * Flat treatment — same language as the "Add location" detail rows: no
   * border, zinc-50 fill, a ring that only appears on hover, the 0.5px lift
   * and the same soft shadow. Kept as strings so the trigger buttons below
   * stay readable.
   */
  const flatTrigger = flat
    ? "border-0 bg-zinc-50 ring-1 ring-zinc-100/0 rounded-xl shadow-none transition-all duration-150 hover:bg-zinc-50 hover:ring-zinc-200 hover:shadow-[0_10px_22px_-16px_rgba(60,40,30,0.5)] text-zinc-800"
    : "";
  const flatIcon = flat ? "text-zinc-400 transition-colors group-hover:text-zinc-500" : "text-zinc-400";

  const selectedTz = TIMEZONES.find(tz => tz.value === timezone) || { label: timezone.split("/").pop()?.replace(/_/g, " ") || timezone, offset: "" };
  const filteredTimezones = timezoneSearch
    ? TIMEZONES.filter(tz => tz.label.toLowerCase().includes(timezoneSearch.toLowerCase()) || tz.value.toLowerCase().includes(timezoneSearch.toLowerCase()))
    : TIMEZONES;

  /** The timezone search and list, shared by both layouts. */
  const timezoneList = () => (
    <>
      <div className="p-3 border-b border-zinc-100">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-zinc-400" />
          <input type="text" placeholder={t("searchTimezone")} value={timezoneSearch} onChange={e => setTimezoneSearch(e.target.value)}
            className="w-full pl-10 pr-3 py-2 bg-transparent border border-zinc-200 rounded-md focus:outline-none focus:border-zinc-400 text-sm" />
        </div>
      </div>
      <div className="p-2">
        <div className="text-xs font-medium text-zinc-400 mb-2">
          {timezoneSearch ? t("searchResults") : t("allTimezones")}
        </div>
        <div className="max-h-60 overflow-y-auto">
          {filteredTimezones.map(tz => (
            <Button key={tz.value} variant="ghost"
              className={cn("w-full justify-start text-left font-normal h-auto p-3", timezone === tz.value && "bg-zinc-900 text-white hover:bg-zinc-900 hover:text-white")}
              onClick={() => { onTimezoneChange(tz.value); setIsTimezoneOpen(false); setTimezoneSearch(""); }}>
              <div className="flex flex-col items-start">
                <span className="text-sm">{tz.label}</span>
                <span className={cn("text-xs", timezone === tz.value ? "text-zinc-300" : "text-zinc-400")}>{tz.offset}</span>
              </div>
            </Button>
          ))}
          {filteredTimezones.length === 0 && (
            <div className="text-center py-4 text-zinc-400 text-sm">{t("noTimezones")}</div>
          )}
        </div>
      </div>
    </>
  );

  /*
   * Clean picker design (T-532). Everything below is only reached with
   * `clean`; the default layout and the calendar-page layout never call it.
   *
   * Offsets and clocks are read on the EVENT'S start (falling back to now when
   * there is none yet), so "UTC+1" and "16:30" are always the same moment:
   * what the event's start time is on that city's clock.
   */
  const zoneRefMs = (() => {
    try { return startDate && startTime ? zonedInstant(startDate, startTime, timezone) : Date.now(); } catch { return Date.now(); }
  })();
  const zoneInfo = (tz: string) => {
    try { return { offset: formatUtcOffset(tzOffsetMinutes(tz, zoneRefMs)), clock: clockIn(tz, zoneRefMs) }; } catch { return { offset: "", clock: "" }; }
  };

  const cleanCalendar = (kind: "start" | "end") => {
    const isStart = kind === "start";
    const selected = isStart ? startDate : endDate;
    const isOff = (d: Date) => (isStart ? d < today : d < (startDate || today));
    const when = (d: Date | null, hm: string) => (d ? `${format(d, "EEE, d MMM", { locale: dateLocale })}${hm && !timeTba ? `, ${hm}` : ""}` : "");
    const note = isStart
      ? (endDate ? t("calendarEnds", { when: when(endDate, endTime) }) : "")
      : (startDate ? t("calendarStarts", { when: when(startDate, startTime) }) : "");
    const pick = (d: Date | null) => {
      if (isStart) { onStartDateChange(d); setIsStartDateOpen(false); } else { onEndDateChange(d); setIsEndDateOpen(false); }
    };
    const range = startDate && endDate && endDate > startDate ? { from: startDate, to: endDate } : null;
    return (
      <>
        <Calendar mode="single" selected={selected || undefined} defaultMonth={selected || undefined}
          onSelect={(d) => pick(d || null)} disabled={isOff} showOutsideDays={false}
          className="p-0" classNames={CLEAN_CALENDAR_CLASSES}
          modifiers={range ? { rangeStart: range.from, rangeEnd: range.to, rangeMid: { after: range.from, before: range.to } } : undefined}
          modifiersClassNames={CLEAN_RANGE_CLASSES} />
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-zinc-100 pt-3">
          <button type="button" disabled={isOff(today)} onClick={() => pick(today)}
            className="cursor-pointer text-[13px] font-semibold text-zinc-900 disabled:cursor-default disabled:text-zinc-300">{t("calendarToday")}</button>
          {note && <span className="text-right text-xs text-zinc-500">{note}</span>}
        </div>
      </>
    );
  };

  /** A time list with the picked row greyed and checked; the End list also says how long each choice makes it. */
  const cleanTimes = (options: string[], selected: string, pick: (v: string) => void, withDuration: boolean) => (
    <div className="max-h-[320px] overflow-y-auto" role="listbox">
      {options.map((opt) => {
        const on = opt === selected;
        return (
          <button key={opt} type="button" role="option" aria-selected={on} onClick={() => pick(opt)}
            ref={on ? (el) => { el?.scrollIntoView?.({ block: "nearest" }); } : undefined}
            className={cn("my-0.5 flex h-11 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 text-left text-[15px]", on ? "bg-zinc-100 font-semibold" : "font-medium hover:bg-zinc-50")}>
            <span className="flex w-[18px] shrink-0 text-zinc-900">{on && <Check className="h-4 w-4" />}</span>
            <span>{opt}</span>
            {withDuration && <span className="ml-auto text-[13px] font-normal text-zinc-500">{durationLabel(startDate, startTime, endDate, opt, t) ?? ""}</span>}
          </button>
        );
      })}
      {options.length === 0 && <div className="p-2 text-center text-sm text-zinc-400">{t("noTimes")}</div>}
    </div>
  );

  /** Timezone picker: your own zone first, then the common ones, or the search results. */
  const cleanTimezoneList = () => {
    const pickZone = (value: string) => { onTimezoneChange(value); setIsTimezoneOpen(false); setTimezoneSearch(""); };
    const row = (tz: { value: string; label: string }) => {
      const on = timezone === tz.value;
      const info = zoneInfo(tz.value);
      return (
        <button key={tz.value} type="button" role="option" aria-selected={on} onClick={() => pickZone(tz.value)}
          className={cn("my-0.5 flex min-h-[56px] w-full cursor-pointer items-center gap-3 rounded-[10px] px-3 py-2 text-left", on ? "bg-zinc-100" : "hover:bg-zinc-50")}>
          <span className="flex w-[18px] shrink-0 text-zinc-900">{on && <Check className="h-4 w-4" />}</span>
          <span className="min-w-0 flex-1">
            <span className={cn("block truncate text-[15px]", on ? "font-semibold" : "font-medium")}>{tz.label}</span>
            <span className="block truncate text-xs text-zinc-500">{zoneArea(tz.value)}</span>
          </span>
          <span className="shrink-0 text-right">
            <span className="block text-sm font-medium">{info.offset}</span>
            <span className="block text-xs text-zinc-500">{info.clock}</span>
          </span>
        </button>
      );
    };
    const here = detectedZone();
    const hereZone = here ? (TIMEZONES.find((z) => z.value === here) ?? { value: here, label: here.split("/").pop()?.replace(/_/g, " ") || here }) : null;
    const heading = "px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[.07em] text-zinc-500";
    return (
      <>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input type="text" placeholder={t("searchTimezone")} value={timezoneSearch} onChange={(e) => setTimezoneSearch(e.target.value)}
            className="cw2-raised h-[46px] w-full rounded-xl pl-10 pr-3 text-[15px] outline-none focus:border-zinc-900" />
        </div>
        <div className="mt-1 max-h-[360px] overflow-y-auto" role="listbox">
          {timezoneSearch ? (
            <>
              <div className={heading}>{t("searchResults")}</div>
              {filteredTimezones.map(row)}
              {filteredTimezones.length === 0 && <div className="py-4 text-center text-sm text-zinc-400">{t("noTimezones")}</div>}
            </>
          ) : (
            <>
              {hereZone && (<><div className={heading}>{t("yourTimezone")}</div>{row(hereZone)}</>)}
              <div className={heading}>{t("commonTimezones")}</div>
              {TIMEZONES.filter((z) => z.value !== hereZone?.value).map(row)}
            </>
          )}
        </div>
      </>
    );
  };

  /**
   * How much of the date the host knows: all of it, the day without its hour,
   * or nothing yet. One question, so one choice: as two switches it read as two
   * settings, and the second made the first meaningless. Only what the caller
   * can store is offered, and with one option left there is nothing to ask.
   */
  const known: WhenKnown = tba ? "none" : timeTba ? "day" : "all";
  const choices: { value: WhenKnown; label: string }[] = [
    { value: "all", label: t("whenAll") },
    ...(onTimeTbaChange ? [{ value: "day" as const, label: t("whenTimeLater") }] : []),
    ...(onTbaChange ? [{ value: "none" as const, label: t("whenDateLater") }] : []),
  ];
  const choose = (next: WhenKnown) => {
    if ((next === "none") !== tba) onTbaChange?.(next === "none");
    if ((next === "day") !== timeTba) onTimeTbaChange?.(next === "day");
  };
  const whenChoice = choices.length > 1 && (
    <WhenChoice label={t("whenLabel")} options={choices} value={known} onChange={choose} disabled={disabled} className={tba ? undefined : "mb-3.5"} />
  );
  // Said only while it is true, under a line of its own: it explains the choice, not the dates.
  const whenNote = known !== "all" && (
    <p className={cn("text-[13px] leading-relaxed text-zinc-500", tba ? "mt-3" : "mt-3.5 border-t pt-3")} style={{ borderColor: "color-mix(in srgb, var(--mg-ink, #151515) 9%, transparent)" }}>
      {t(tba ? "tbaHint" : "timeTbaHint")}
    </p>
  );
  // With no hour beside it, the date takes the hour's width too: the box keeps its outline.
  const dateWidth = timeTba ? "sm:w-[282px]" : "sm:w-[160px]";

  if (calendar) {
    const pill = "group inline-flex h-11 items-center gap-2 rounded-xl px-3.5 text-[15px] font-semibold text-zinc-900 transition-transform duration-200 disabled:opacity-50";
    const datePill = { background: "color-mix(in srgb, var(--brand-color, #cc8450) 9%, var(--mg-paper,#fff))" };
    // --cw2-pill: the clean wizard sets a neutral grey here (white label); everywhere else keeps the warm tone.
    const timePill = { background: "var(--cw2-pill, #f6f2ee)" };
    // Accent-coloured icons on the pale pills: --brand-text when the host set one (TJ-090).
    const accentIcon = { color: "var(--brand-text, color-mix(in srgb, var(--brand-color, #cc8450) 78%, #000))" };
    const runs = timeTba ? null : durationLabel(startDate, startTime, endDate, endTime, t);
    const timeList = (options: string[], pick: (v: string) => void) => (
      <div className="max-h-60 overflow-y-auto">
        {options.map((opt) => (
          <Button key={opt} variant="ghost" className="w-full justify-start text-left font-normal h-8" onClick={() => pick(opt)}>{opt}</Button>
        ))}
        {options.length === 0 && <div className="p-2 text-sm text-zinc-400 text-center">{t("noTimes")}</div>}
      </div>
    );
    return (
      <div className={cn("cw2-datepanel rounded-[14px] border border-black/[.08] bg-white px-[18px] pb-4 pt-4", className)}>
        {whenChoice}
        {!tba && (
          <div className="flex flex-wrap items-center gap-5">
            {/* The page opens the start date (anchored to the Starts date pill). */}
            <button
              type="button"
              disabled={disabled}
              onClick={() => setIsStartDateOpen(true)}
              aria-label={t("changeStartDate")}
              className="cw2-cal-page relative w-[124px] shrink-0 cursor-pointer text-left"
            >
              <span aria-hidden className="absolute -top-[7px] left-7 z-[2] h-4 w-2.5 rounded-md bg-zinc-700" />
              <span aria-hidden className="absolute -top-[7px] right-7 z-[2] h-4 w-2.5 rounded-md bg-zinc-700" />
              <span className="block overflow-hidden rounded-2xl border border-black/[.08] bg-white">
                <span className="block py-2 text-center text-[13px] font-semibold uppercase tracking-[.1em]" style={{ background: "var(--brand-color, #cc8450)", color: "var(--brand-on, #fff)" }}>
                  {startDate ? format(startDate, "MMM", { locale: dateLocale }) : "–"}
                </span>
                <span className="block pb-2.5 pt-1.5 text-center">
                  <span className="block text-[52px] font-semibold leading-none text-zinc-900" style={{ fontFamily: "var(--heading-font, inherit)" }}>
                    {startDate ? format(startDate, "d", { locale: dateLocale }) : "?"}
                  </span>
                  <span className="mt-1 block text-[13px] font-semibold text-zinc-500">
                    {startDate ? format(startDate, "EEEE", { locale: dateLocale }) : t("selectDate")}
                  </span>
                </span>
              </span>
            </button>
            <div className="flex min-w-[240px] flex-1 flex-col gap-2.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="w-12 text-sm text-zinc-600">{t("starts")}</span>
                <Popover open={isStartDateOpen} onOpenChange={setIsStartDateOpen}>
                  <PopoverTrigger asChild>
                    <button type="button" disabled={disabled} className={cn(pill, errors?.startDate && "ring-1 ring-red-300")} style={datePill}>
                      <CalendarIcon className="h-4 w-4" style={accentIcon} />{formatDateDisplay(startDate)}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar mode="single" selected={startDate || undefined}
                      onSelect={(date) => { onStartDateChange(date || null); setIsStartDateOpen(false); }}
                      disabled={(date) => date < today} />
                  </PopoverContent>
                </Popover>
                {!timeTba && (<Popover open={isStartTimeOpen} onOpenChange={setIsStartTimeOpen}>
                  <PopoverTrigger asChild>
                    <button type="button" disabled={disabled} className={pill} style={timePill}>
                      <ClockFace time={startTime || "15:00"} />{startTime || "15:00"}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-32 p-0">
                    {timeList(getAvailableTimeOptions(startDate), (v) => { onStartTimeChange(v); setIsStartTimeOpen(false); })}
                  </PopoverContent>
                </Popover>)}
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="w-12 text-sm text-zinc-600">{t("ends")}</span>
                <Popover open={isEndDateOpen} onOpenChange={setIsEndDateOpen}>
                  <PopoverTrigger asChild>
                    <button type="button" disabled={disabled} className={cn(pill, errors?.endDate && "ring-1 ring-red-300")} style={datePill}>
                      <CalendarIcon className="h-4 w-4" style={accentIcon} />{formatDateDisplay(endDate)}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar mode="single" selected={endDate || undefined}
                      onSelect={(date) => { onEndDateChange(date || null); setIsEndDateOpen(false); }}
                      disabled={(date) => date < (startDate || today)} />
                  </PopoverContent>
                </Popover>
                {!timeTba && (<Popover open={isEndTimeOpen} onOpenChange={setIsEndTimeOpen}>
                  <PopoverTrigger asChild>
                    <button type="button" disabled={disabled} className={pill} style={timePill}>
                      <ClockFace time={endTime || "16:00"} />{endTime || "16:00"}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-32 p-0">
                    {timeList(getAvailableTimeOptions(endDate, true), (v) => { onEndTimeChange(v); setIsEndTimeOpen(false); })}
                  </PopoverContent>
                </Popover>)}
                {runs && <span className="text-[13px] text-zinc-500">{runs}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="w-12 text-sm text-zinc-600">{t("where")}</span>
                <Popover open={isTimezoneOpen} onOpenChange={(open) => { setIsTimezoneOpen(open); if (!open) setTimezoneSearch(""); }}>
                  <PopoverTrigger asChild>
                    <button type="button" disabled={disabled} className={pill} style={timePill}>
                      <Globe className="h-4 w-4" style={accentIcon} />{selectedTz.label}
                      <span className="font-medium text-zinc-500">{selectedTz.offset}</span>
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-80 p-0" align="start">
                    {timezoneList()}
                  </PopoverContent>
                </Popover>
              </div>
              {(errors?.startDate || errors?.startTime || errors?.endDate || errors?.endTime) && (
                <p className="text-xs text-red-500">{errors?.startDate || errors?.startTime || errors?.endDate || errors?.endTime}</p>
              )}
            </div>
          </div>
        )}
        {whenNote}
        <style>{".cw2-cal-page{transform-origin:50% 0;animation:cw2-swing 4s ease-in-out infinite}@keyframes cw2-swing{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(-1deg)}}@media (prefers-reduced-motion:reduce){.cw2-cal-page{animation:none}}"}</style>
      </div>
    );
  }

  return (
    <div className={cn("cw2-datepanel bg-zinc-50/30 rounded-lg px-2 py-2 sm:px-4 sm:py-3", className)}>
      {/* Always a row — Start/End + timezone used to stack below `sm`
          (flex-col), which is what dropped the timezone box onto its own
          line under the date/time inputs. Desktop's single-row layout is
          the target on every width now; the trigger widths/gaps below
          shrink responsively instead so the row actually fits a phone. */}
      {whenChoice}
      {!tba && (
      <div className="flex flex-row items-start gap-1.5 sm:gap-3">
        {/* Date/Time Inputs */}
        <div className="flex flex-col gap-2 sm:gap-2 flex-grow min-w-0 sm:w-auto">
          {/* Start */}
          <div className="space-y-1">
            <div className="flex items-center gap-2 sm:gap-3">
              <span className="text-sm font-medium text-zinc-700 w-9 sm:w-12 shrink-0">{t("start")}</span>
              <Popover open={isStartDateOpen} onOpenChange={setIsStartDateOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" disabled={disabled}
                    className={cn("group flex-1 min-w-0 sm:flex-none h-10 justify-start text-left font-normal px-2.5 sm:px-3 text-sm", dateWidth, flatTrigger, errors?.startDate && "border-red-300")}>
                    <CalendarIcon className={cn("h-4 w-4 mr-1.5 sm:h-[18px] sm:w-[18px] sm:mr-2", flatIcon)} />
                    <span className="sm:hidden">{formatDateDisplayCompact(startDate)}</span>
                    <span className="hidden sm:inline">{formatDateDisplay(startDate)}</span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent className={clean ? "cw2-pop cw2-sheet w-[324px] max-w-[calc(100vw-24px)] p-4" : "w-auto p-0"} align="start">
                  {clean ? cleanCalendar("start") : (
                  <Calendar mode="single" selected={startDate || undefined}
                    onSelect={(date) => { onStartDateChange(date || null); setIsStartDateOpen(false); }}
                    disabled={(date) => date < today} />
                  )}
                </PopoverContent>
              </Popover>
              {!timeTba && (<Popover open={isStartTimeOpen} onOpenChange={setIsStartTimeOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" disabled={disabled} className={cn("group flex-1 min-w-0 sm:flex-none sm:w-[110px] h-10 justify-start text-left font-normal px-2.5 sm:px-3 text-sm", flatTrigger)}>
                    <Clock className={cn("h-4 w-4 mr-1.5 sm:h-[18px] sm:w-[18px] sm:mr-2", flatIcon)} />
                    {startTime || "15:00"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className={clean ? "cw2-pop cw2-sheet w-[210px] max-w-[calc(100vw-24px)] p-1.5" : "w-32 p-0"}>
                  {clean ? cleanTimes(getAvailableTimeOptions(startDate), startTime || "15:00", (v) => { onStartTimeChange(v); setIsStartTimeOpen(false); }, false) : (
                  <div className="max-h-60 overflow-y-auto">
                    {getAvailableTimeOptions(startDate).map(opt => (
                      <Button key={opt} variant="ghost" className="w-full justify-start text-left font-normal h-8"
                        onClick={() => { onStartTimeChange(opt); setIsStartTimeOpen(false); }}>
                        {opt}
                      </Button>
                    ))}
                  </div>
                  )}
                </PopoverContent>
              </Popover>)}
            </div>
            {(errors?.startDate || errors?.startTime) && (
              <p className="text-xs text-red-500 ml-11 sm:ml-[60px]">{errors.startDate || errors.startTime}</p>
            )}
          </div>

          {/* End */}
          <div className="space-y-1">
            <div className="flex items-center gap-2 sm:gap-3">
              <span className="text-sm font-medium text-zinc-700 w-9 sm:w-12 shrink-0">{t("end")}</span>
              <Popover open={isEndDateOpen} onOpenChange={setIsEndDateOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" disabled={disabled}
                    className={cn("group flex-1 min-w-0 sm:flex-none h-10 justify-start text-left font-normal px-2.5 sm:px-3 text-sm", dateWidth, flatTrigger, errors?.endDate && "border-red-300")}>
                    <CalendarIcon className={cn("h-4 w-4 mr-1.5 sm:h-[18px] sm:w-[18px] sm:mr-2", flatIcon)} />
                    <span className="sm:hidden">{formatDateDisplayCompact(endDate)}</span>
                    <span className="hidden sm:inline">{formatDateDisplay(endDate)}</span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent className={clean ? "cw2-pop cw2-sheet w-[324px] max-w-[calc(100vw-24px)] p-4" : "w-auto p-0"} align="start">
                  {clean ? cleanCalendar("end") : (
                  <Calendar mode="single" selected={endDate || undefined}
                    onSelect={(date) => { onEndDateChange(date || null); setIsEndDateOpen(false); }}
                    disabled={(date) => date < (startDate || today)} />
                  )}
                </PopoverContent>
              </Popover>
              {!timeTba && (<Popover open={isEndTimeOpen} onOpenChange={setIsEndTimeOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" disabled={disabled} className={cn("group flex-1 min-w-0 sm:flex-none sm:w-[110px] h-10 justify-start text-left font-normal px-2.5 sm:px-3 text-sm", flatTrigger)}>
                    <Clock className={cn("h-4 w-4 mr-1.5 sm:h-[18px] sm:w-[18px] sm:mr-2", flatIcon)} />
                    {endTime || "16:00"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className={clean ? "cw2-pop cw2-sheet w-[210px] max-w-[calc(100vw-24px)] p-1.5" : "w-32 p-0"}>
                  {clean ? cleanTimes(getAvailableTimeOptions(endDate, true), endTime || "16:00", (v) => { onEndTimeChange(v); setIsEndTimeOpen(false); }, true) : (
                  <div className="max-h-60 overflow-y-auto">
                    {getAvailableTimeOptions(endDate, true).map(opt => (
                      <Button key={opt} variant="ghost" className="w-full justify-start text-left font-normal h-8"
                        onClick={() => { onEndTimeChange(opt); setIsEndTimeOpen(false); }}>
                        {opt}
                      </Button>
                    ))}
                    {getAvailableTimeOptions(endDate, true).length === 0 && (
                      <div className="p-2 text-sm text-zinc-400 text-center">{t("noTimes")}</div>
                    )}
                  </div>
                  )}
                </PopoverContent>
              </Popover>)}
            </div>
            {(errors?.endDate || errors?.endTime) && (
              <p className="text-xs text-red-500 ml-11 sm:ml-[60px]">{errors.endDate || errors.endTime}</p>
            )}
          </div>
        </div>

        {/* Timezone */}
        <Popover open={isTimezoneOpen} onOpenChange={(open) => { setIsTimezoneOpen(open); if (!open) setTimezoneSearch(""); }}>
          <PopoverTrigger asChild>
            <div className={cn(
              "group shrink-0 self-stretch cursor-pointer flex flex-col items-center justify-center gap-0.5 py-2",
              clean ? "w-[72px] sm:w-[112px]" : "w-[64px] sm:w-[80px]",
              flat
                ? "border-0 bg-zinc-50 ring-1 ring-zinc-100/0 rounded-xl transition-all duration-150 hover:ring-zinc-200 hover:shadow-[0_10px_22px_-16px_rgba(60,40,30,0.5)]"
                : "border border-zinc-200 rounded-lg bg-white hover:bg-zinc-50",
              disabled && "opacity-50 cursor-not-allowed pointer-events-none"
            )}>
              <Globe className={cn("h-3.5 w-3.5 mb-0.5", flatIcon)} />
              {clean ? (
                <>
                  <div className="max-w-full truncate px-1 text-[12px] font-semibold leading-tight text-zinc-900 sm:text-[15px]">{selectedTz.label}</div>
                  <div className="text-[10px] leading-tight text-zinc-500 sm:text-xs">{zoneInfo(timezone).offset}</div>
                </>
              ) : (
                <>
                  <div className="text-[10px] sm:text-[11px] text-zinc-800 font-medium leading-tight">{selectedTz.offset}</div>
                  <div className="text-[9px] sm:text-[10px] text-zinc-400 leading-tight truncate max-w-full px-0.5">{selectedTz.label}</div>
                </>
              )}
            </div>
          </PopoverTrigger>
          <PopoverContent className={clean ? "cw2-pop cw2-sheet w-[340px] max-w-[calc(100vw-24px)] p-2.5" : "w-80 p-0"} align={clean ? "end" : "start"}>
            {clean ? cleanTimezoneList() : timezoneList()}
          </PopoverContent>
        </Popover>
      </div>
      )}

      {whenNote}
    </div>
  );
}

type WhenKnown = "all" | "day" | "none";

/**
 * One choice out of two or three, side by side. Arrow keys move it, as in any
 * radio group. The picked one is the paper with white mixed in: still white on
 * a light community, and lifted off the track on a dark one.
 */
function WhenChoice({ label, options, value, onChange, disabled, className }: {
  label: string; options: { value: WhenKnown; label: string }[]; value: WhenKnown;
  onChange: (v: WhenKnown) => void; disabled?: boolean; className?: string;
}) {
  const step = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const by = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!by || disabled) return;
    e.preventDefault();
    const at = (options.findIndex((o) => o.value === value) + by + options.length) % options.length;
    onChange(options[at].value);
    (e.currentTarget.children[at] as HTMLElement | undefined)?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={step}
      className={cn("grid auto-cols-fr grid-flow-col gap-1 rounded-xl p-1", disabled && "opacity-50", className)}
      style={{ background: "color-mix(in srgb, var(--mg-ink, #151515) 5%, transparent)" }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} disabled={disabled} onClick={() => onChange(o.value)}
            className={cn("min-h-11 cursor-pointer rounded-[9px] px-1.5 py-1 text-[13px] leading-tight transition-colors sm:min-h-9", on ? "font-semibold" : "font-medium")}
            style={on
              ? { background: "color-mix(in srgb, #fff 16%, var(--mg-paper, #fff))", color: "var(--mg-ink, #18181b)", boxShadow: "0 1px 2px rgba(0,0,0,.10), 0 1px 4px rgba(0,0,0,.05)" }
              : { color: "color-mix(in srgb, var(--mg-ink, #151515) 64%, transparent)" }}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** A small clock face showing the real time, for the calendar layout's time pills. */
function ClockFace({ time }: { time: string }) {
  const [h, m] = time.split(":").map(Number);
  const ha = (((h % 12) + m / 60) * 30 - 90) * (Math.PI / 180);
  const ma = (m * 6 - 90) * (Math.PI / 180);
  const color = "var(--brand-text, color-mix(in srgb, var(--brand-color, #cc8450) 78%, #000))";
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" aria-hidden style={{ flex: "none" }}>
      <circle cx={12} cy={12} r={9.5} fill="#fff" stroke={color} strokeWidth={2} />
      <line x1={12} y1={12} x2={12 + 4.6 * Math.cos(ha)} y2={12 + 4.6 * Math.sin(ha)} stroke={color} strokeWidth={2.4} strokeLinecap="round" />
      <line x1={12} y1={12} x2={12 + 6.8 * Math.cos(ma)} y2={12 + 6.8 * Math.sin(ma)} stroke={color} strokeWidth={1.8} strokeLinecap="round" />
      <circle cx={12} cy={12} r={1.4} fill={color} />
    </svg>
  );
}

/** "3 hours", "2 days": how long the event runs, or null when it can't be said. */
function durationLabel(
  startDate: Date | null, startTime: string, endDate: Date | null, endTime: string,
  t: (key: string, values?: Record<string, string | number>) => string,
): string | null {
  if (!startDate || !endDate || !startTime || !endTime) return null;
  const at = (d: Date, hm: string) => {
    const [h, m] = hm.split(":").map(Number);
    const x = new Date(d);
    x.setHours(h, m, 0, 0);
    return x.getTime();
  };
  const minutes = Math.round((at(endDate, endTime) - at(startDate, startTime)) / 60000);
  if (!(minutes > 0)) return null;
  if (minutes < 60) return t("durationMinutes", { count: minutes });
  if (minutes < 24 * 60) {
    const hours = Math.round((minutes / 60) * 2) / 2;
    return Number.isInteger(hours) ? t("durationHours", { count: hours }) : t("durationHoursHalf", { count: Math.floor(hours) });
  }
  return t("durationDays", { count: Math.round(minutes / (24 * 60)) });
}

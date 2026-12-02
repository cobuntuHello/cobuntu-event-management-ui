"use client";

import React, { useState, useEffect } from "react";
import { Globe, Search, Calendar as CalendarIcon, Clock } from "lucide-react";
import { Button } from "./button";
import { Switch } from "./switch";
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
   * "Date to be announced" (T-320). Opt-in: pass `onTbaChange` and a switch
   * appears under the pickers. While `tba` is on, the pickers are hidden and a
   * note says the event is display only until it has a date (the server
   * refuses every place on a dateless event, EVENT_NOT_SCHEDULED). The caller
   * decides what "on" sends: the create wizard omits both dates, the manage
   * modal sends both as null.
   */
  tba?: boolean;
  onTbaChange?: (tba: boolean) => void;
  /**
   * Creation wizard v2's calendar-page layout (approved 28 Nov 2026): the
   * start day as a tear-off calendar page (tappable: it opens the start date),
   * then Starts and Ends each with their date and time, how long it runs, and
   * the timezone. Same pickers and rules as the default layout.
   */
  calendar?: boolean;
}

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
  className, disabled = false, errors, flat = false, tba = false, onTbaChange, calendar = false,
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
  }, [startDate, endDate, startTime, endTime, onEndDateChange, onEndTimeChange]);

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
    ? "border-0 bg-zinc-50 ring-1 ring-zinc-100/0 rounded-xl shadow-none transition-all duration-150 hover:bg-zinc-50 hover:-translate-y-0.5 hover:ring-zinc-200 hover:shadow-[0_10px_22px_-16px_rgba(60,40,30,0.5)] active:translate-y-0 text-zinc-800"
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
        <div className="text-xs font-semibold text-zinc-400 uppercase tracking-wide mb-2">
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

  if (calendar) {
    const pill = "group inline-flex h-11 items-center gap-2 rounded-xl px-3.5 text-[15px] font-semibold text-zinc-900 transition-transform duration-200 hover:-translate-y-0.5 disabled:opacity-50";
    const datePill = { background: "color-mix(in srgb, var(--brand-color, #cc8450) 9%, #fff)" };
    const timePill = { background: "#f6f2ee" };
    // Accent-coloured icons on the pale pills: --brand-text when the host set one (TJ-090).
    const accentIcon = { color: "var(--brand-text, color-mix(in srgb, var(--brand-color, #cc8450) 78%, #000))" };
    const runs = durationLabel(startDate, startTime, endDate, endTime, t);
    const timeList = (options: string[], pick: (v: string) => void) => (
      <div className="max-h-60 overflow-y-auto">
        {options.map((opt) => (
          <Button key={opt} variant="ghost" className="w-full justify-start text-left font-normal h-8" onClick={() => pick(opt)}>{opt}</Button>
        ))}
        {options.length === 0 && <div className="p-2 text-sm text-zinc-400 text-center">{t("noTimes")}</div>}
      </div>
    );
    return (
      <div className={cn("rounded-[20px] border-2 border-b-4 border-[#efe6dd] bg-white px-[18px] pb-3 pt-4", className)}>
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
              <span className="block overflow-hidden rounded-2xl border-2 border-b-[5px] border-[#efe6dd] bg-white">
                <span className="block py-2 text-center text-[13px] font-bold uppercase tracking-[.14em]" style={{ background: "var(--brand-color, #cc8450)", color: "var(--brand-on, #fff)" }}>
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
                <Popover open={isStartTimeOpen} onOpenChange={setIsStartTimeOpen}>
                  <PopoverTrigger asChild>
                    <button type="button" disabled={disabled} className={pill} style={timePill}>
                      <ClockFace time={startTime || "15:00"} />{startTime || "15:00"}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-32 p-0">
                    {timeList(getAvailableTimeOptions(startDate), (v) => { onStartTimeChange(v); setIsStartTimeOpen(false); })}
                  </PopoverContent>
                </Popover>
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
                <Popover open={isEndTimeOpen} onOpenChange={setIsEndTimeOpen}>
                  <PopoverTrigger asChild>
                    <button type="button" disabled={disabled} className={pill} style={timePill}>
                      <ClockFace time={endTime || "16:00"} />{endTime || "16:00"}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-32 p-0">
                    {timeList(getAvailableTimeOptions(endDate, true), (v) => { onEndTimeChange(v); setIsEndTimeOpen(false); })}
                  </PopoverContent>
                </Popover>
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
        {onTbaChange && (
          <div className={cn(!tba && "mt-3.5 border-t-2 border-dashed border-[#f1e8df] pt-3.5")}>
            <label className={cn("flex items-center justify-between gap-3 cursor-pointer select-none", disabled && "opacity-50 cursor-not-allowed")}>
              <span className="text-sm font-semibold text-zinc-800">{t("tbaLabel")}</span>
              <Switch checked={tba} onCheckedChange={(v) => onTbaChange(!!v)} disabled={disabled} aria-label={t("tbaLabel")} />
            </label>
            {tba && <p className="mt-1.5 text-xs leading-relaxed text-zinc-500">{t("tbaHint")}</p>}
          </div>
        )}
        <style>{".cw2-cal-page{transform-origin:50% 0;animation:cw2-swing 4s ease-in-out infinite}@keyframes cw2-swing{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(-1deg)}}@media (prefers-reduced-motion:reduce){.cw2-cal-page{animation:none}}"}</style>
      </div>
    );
  }

  return (
    <div className={cn("bg-zinc-50/30 rounded-lg px-2 py-2 sm:px-4 sm:py-3", className)}>
      {/* Always a row — Start/End + timezone used to stack below `sm`
          (flex-col), which is what dropped the timezone box onto its own
          line under the date/time inputs. Desktop's single-row layout is
          the target on every width now; the trigger widths/gaps below
          shrink responsively instead so the row actually fits a phone. */}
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
                    className={cn("group flex-1 min-w-0 sm:flex-none sm:w-[160px] h-10 justify-start text-left font-normal px-2.5 sm:px-3 text-sm", flatTrigger, errors?.startDate && "border-red-300")}>
                    <CalendarIcon className={cn("h-4 w-4 mr-1.5 sm:h-[18px] sm:w-[18px] sm:mr-2", flatIcon)} />
                    <span className="sm:hidden">{formatDateDisplayCompact(startDate)}</span>
                    <span className="hidden sm:inline">{formatDateDisplay(startDate)}</span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={startDate || undefined}
                    onSelect={(date) => { onStartDateChange(date || null); setIsStartDateOpen(false); }}
                    disabled={(date) => date < today} />
                </PopoverContent>
              </Popover>
              <Popover open={isStartTimeOpen} onOpenChange={setIsStartTimeOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" disabled={disabled} className={cn("group flex-1 min-w-0 sm:flex-none sm:w-[110px] h-10 justify-start text-left font-normal px-2.5 sm:px-3 text-sm", flatTrigger)}>
                    <Clock className={cn("h-4 w-4 mr-1.5 sm:h-[18px] sm:w-[18px] sm:mr-2", flatIcon)} />
                    {startTime || "15:00"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-32 p-0">
                  <div className="max-h-60 overflow-y-auto">
                    {getAvailableTimeOptions(startDate).map(opt => (
                      <Button key={opt} variant="ghost" className="w-full justify-start text-left font-normal h-8"
                        onClick={() => { onStartTimeChange(opt); setIsStartTimeOpen(false); }}>
                        {opt}
                      </Button>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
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
                    className={cn("group flex-1 min-w-0 sm:flex-none sm:w-[160px] h-10 justify-start text-left font-normal px-2.5 sm:px-3 text-sm", flatTrigger, errors?.endDate && "border-red-300")}>
                    <CalendarIcon className={cn("h-4 w-4 mr-1.5 sm:h-[18px] sm:w-[18px] sm:mr-2", flatIcon)} />
                    <span className="sm:hidden">{formatDateDisplayCompact(endDate)}</span>
                    <span className="hidden sm:inline">{formatDateDisplay(endDate)}</span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={endDate || undefined}
                    onSelect={(date) => { onEndDateChange(date || null); setIsEndDateOpen(false); }}
                    disabled={(date) => date < (startDate || today)} />
                </PopoverContent>
              </Popover>
              <Popover open={isEndTimeOpen} onOpenChange={setIsEndTimeOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" disabled={disabled} className={cn("group flex-1 min-w-0 sm:flex-none sm:w-[110px] h-10 justify-start text-left font-normal px-2.5 sm:px-3 text-sm", flatTrigger)}>
                    <Clock className={cn("h-4 w-4 mr-1.5 sm:h-[18px] sm:w-[18px] sm:mr-2", flatIcon)} />
                    {endTime || "16:00"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-32 p-0">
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
                </PopoverContent>
              </Popover>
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
              "group w-[64px] sm:w-[80px] shrink-0 self-stretch cursor-pointer flex flex-col items-center justify-center gap-0.5 py-2",
              flat
                ? "border-0 bg-zinc-50 ring-1 ring-zinc-100/0 rounded-xl transition-all duration-150 hover:-translate-y-0.5 hover:ring-zinc-200 hover:shadow-[0_10px_22px_-16px_rgba(60,40,30,0.5)] active:translate-y-0"
                : "border border-zinc-200 rounded-lg bg-white hover:bg-zinc-50",
              disabled && "opacity-50 cursor-not-allowed pointer-events-none"
            )}>
              <Globe className={cn("h-3.5 w-3.5 mb-0.5", flatIcon)} />
              <div className="text-[10px] sm:text-[11px] text-zinc-800 font-medium leading-tight">{selectedTz.offset}</div>
              <div className="text-[9px] sm:text-[10px] text-zinc-400 leading-tight truncate max-w-full px-0.5">{selectedTz.label}</div>
            </div>
          </PopoverTrigger>
          <PopoverContent className="w-80 p-0" align="start">
            {timezoneList()}
          </PopoverContent>
        </Popover>
      </div>
      )}

      {/* "Date to be announced" (T-320). A label wrapping the switch, so the
          whole row is the tap target; the note only shows while it is on,
          because that is when it is true. */}
      {onTbaChange && (
        <div className={cn(!tba && "mt-2.5 pt-2.5")}>
          <label className={cn("flex items-center justify-between gap-3 cursor-pointer select-none", disabled && "opacity-50 cursor-not-allowed")}>
            <span className="text-sm font-medium text-zinc-700">{t("tbaLabel")}</span>
            <Switch checked={tba} onCheckedChange={(v) => onTbaChange(!!v)} disabled={disabled} aria-label={t("tbaLabel")} />
          </label>
          {tba && <p className="mt-1.5 text-xs leading-relaxed text-zinc-500">{t("tbaHint")}</p>}
        </div>
      )}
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

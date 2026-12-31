"use client";

import * as React from "react";
import { Check, Globe, MapPin, Plus, Search, Video, X } from "lucide-react";
import { useEventT } from "../create-wizard/i18n";
import { isGoogleMapsConfigured } from "../lib/google-maps";
import {
  LinkLater, OnlineInput, PhysicalInput, addLocation, locationHasContent, withOnePrimary, type EventLocationValue,
} from "./event-locations-field";
import { cn } from "./utils";

type Kind = EventLocationValue["kind"];

const INK2 = "text-[color:color-mix(in_srgb,var(--mg-ink,#151515)_64%,transparent)]";
const QUIET_BUTTON = cn(
  "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-[8px] text-[13px] font-medium transition-colors sm:min-h-8",
  INK2, "hover:text-[color:var(--mg-ink,#151515)] disabled:cursor-not-allowed disabled:opacity-50",
);

/**
 * Where an event is: in person, online, or both. The content of the create and
 * the edit location windows, so the two cannot drift apart [ENG-009].
 *
 * Each way is a card, and what it needs opens INSIDE it: the address under "In
 * person", the link under "Online". Picking a card puts a check where its icon
 * was. Picking it again takes it off, and keeps what was typed in case it was a
 * slip.
 *
 * Which one is the main place is asked once two of them say something.
 *
 * Colours are the management packages' named ones, so it follows a community's
 * brand and its dark theme, and reads neutral where none is set (the admin).
 */
export function LocationChoices({ value, onChange, disabled = false, errors }: {
  value: EventLocationValue[];
  onChange: (next: EventLocationValue[]) => void;
  disabled?: boolean;
  /** Messages by row key (`locationErrors`). The caller decides when to show them. */
  errors?: Record<string, string>;
}) {
  const t = useEventT("eventsUi.manageUi.eventForm");
  const tf = useEventT("eventsUi.manageUi.eventLocationsField");
  const taken = React.useRef<Record<Kind, EventLocationValue[]>>({ PHYSICAL: [], ONLINE: [] });
  const [opened, setOpened] = React.useState<Kind | null>(null);
  const several = value.filter(locationHasContent).length > 1;

  const toggle = (kind: Kind) => {
    const mine = value.filter((r) => r.kind === kind);
    if (mine.length > 0) {
      taken.current[kind] = mine.filter(locationHasContent);
      onChange(withOnePrimary(value.filter((r) => r.kind !== kind)));
      return;
    }
    setOpened(kind);
    const back = taken.current[kind];
    onChange(back.length > 0
      ? withOnePrimary([...value, ...back.map((r) => ({ ...r, isPrimary: false }))])
      : addLocation(value, kind));
  };

  /** Which place cards and emails show first. Nothing to say until two of them say something. */
  const main = (row: EventLocationValue) => {
    if (!several || !locationHasContent(row)) return null;
    return row.isPrimary
      ? <span className="text-[13px] font-medium text-[color:var(--mg-ink,#151515)]">{tf("primary")}</span>
      : <button type="button" disabled={disabled} onClick={() => onChange(value.map((r) => ({ ...r, isPrimary: r.key === row.key })))} className={QUIET_BUTTON}>{tf("makePrimary")}</button>;
  };

  const card = (kind: Kind, icon: React.ReactNode, title: string, hint: string) => {
    const rows = value.filter((r) => r.kind === kind);
    const on = rows.length > 0;
    return (
      <div
        data-testid={`location-card-${kind.toLowerCase()}`}
        className={cn(
          "rounded-[14px] border bg-[var(--mg-paper,#fff)] transition-colors",
          on
            ? "border-[color:var(--mg-edge,#18181b)]"
            : "border-[color-mix(in_srgb,var(--mg-ink,#151515)_12%,transparent)] hover:border-[color-mix(in_srgb,var(--mg-ink,#151515)_28%,transparent)]",
        )}
      >
        <button
          type="button"
          role="checkbox"
          aria-checked={on}
          disabled={disabled}
          data-testid={`location-tile-${kind.toLowerCase()}`}
          onClick={() => toggle(kind)}
          className="flex w-full cursor-pointer items-center gap-3 rounded-[14px] p-3.5 text-left disabled:cursor-not-allowed"
        >
          <span
            aria-hidden
            className={cn(
              "flex h-10 w-10 flex-none items-center justify-center rounded-full transition-colors [&_svg]:h-5 [&_svg]:w-5",
              on
                ? "bg-[var(--mg-accent,#18181b)] text-[color:var(--mg-on-accent,#fff)]"
                : cn("bg-[color-mix(in_srgb,var(--mg-ink,#151515)_6%,transparent)]", INK2),
            )}
          >
            {on ? <Check strokeWidth={2.5} /> : icon}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-medium leading-5 text-[color:var(--mg-ink,#151515)]">{title}</span>
            <span className={cn("block text-[13px] leading-[18px]", INK2)}>{hint}</span>
          </span>
        </button>
        {on && (
          <div className="flex flex-col gap-3 px-3.5 pb-3.5 transition-[opacity,translate] duration-200 motion-reduce:transition-none starting:-translate-y-1 starting:opacity-0">
            {rows.map((row, i) => (
              <Place
                key={row.key}
                row={row}
                disabled={disabled}
                autoFocus={i === rows.length - 1 && opened === kind && !locationHasContent(row)}
                error={errors?.[row.key]}
                main={rows.length > 1 ? main(row) : undefined}
                onPatch={(patch) => onChange(withOnePrimary(value.map((r) => (r.key === row.key ? { ...r, ...patch } : r))))}
                onRemove={rows.length > 1 || row.address || row.url ? () => onChange(withOnePrimary(value.filter((r) => r.key !== row.key))) : undefined}
              />
            ))}
            {rows.every((r) => locationHasContent(r) && !r.linkLater) && (
              <div className="-my-1.5 flex items-center justify-between gap-3">
                <button type="button" disabled={disabled} onClick={() => { setOpened(kind); onChange(addLocation(value, kind)); }} className={QUIET_BUTTON}>
                  <Plus className="h-4 w-4" aria-hidden /> {tf("addAnother")}
                </button>
                {rows.length === 1 && main(rows[0]!)}
              </div>
            )}
            {kind === "PHYSICAL" && !isGoogleMapsConfigured() && (
              <p className={cn("flex items-center gap-1.5 text-[12px]", INK2)}>
                <Search className="h-3 w-3 flex-none" aria-hidden /> {tf("mapsNotConfigured")}
              </p>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div data-testid="location-choices" className="flex flex-col gap-3">
      {card("PHYSICAL", <MapPin />, tf("inPerson"), t("locationInPersonHint"))}
      {card("ONLINE", <Globe />, tf("online"), t("locationOnlineHint"))}
    </div>
  );
}

/** One address or one link: a single framed line, and what there is to say about it underneath. */
function Place({ row, disabled, autoFocus, error, main, onPatch, onRemove }: {
  row: EventLocationValue;
  disabled: boolean;
  autoFocus: boolean;
  error?: string;
  /** Which one is the main place, when this card holds more than one. */
  main?: React.ReactNode;
  onPatch: (patch: Partial<EventLocationValue>) => void;
  /** Once there is something to take out. */
  onRemove?: () => void;
}) {
  const t = useEventT("eventsUi.manageUi.eventLocationsField");
  const id = React.useId();
  const isPhysical = row.kind === "PHYSICAL";
  const box = React.useRef<HTMLDivElement>(null);
  // "Later" is a question for someone without a link. Decided when the window
  // opens, so the row does not come and go under the pointer while they type.
  const [hadLink] = React.useState(() => !!row.url.trim());

  // The card was just picked: straight to typing. Not on a touch screen, where
  // the keyboard would cover the rest of the drawer before it is read.
  React.useEffect(() => {
    if (autoFocus && window.matchMedia?.("(pointer: fine)").matches) box.current?.querySelector("input")?.focus();
  }, [autoFocus]);

  const frame = (field: React.ReactNode) => (
    <div
      data-testid="location-row-frame"
      className={cn(
        "flex h-11 items-center gap-2.5 rounded-[10px] border pl-3 pr-1.5 transition-colors",
        "bg-[color-mix(in_srgb,var(--mg-ink,#151515)_3%,transparent)] focus-within:bg-transparent",
        error
          ? "border-red-300"
          : "border-[color-mix(in_srgb,var(--mg-ink,#151515)_12%,transparent)] focus-within:border-[color-mix(in_srgb,var(--mg-ink,#151515)_44%,transparent)]",
      )}
    >
      <span aria-hidden className={cn("flex-none [&_svg]:h-[18px] [&_svg]:w-[18px]", INK2)}>{isPhysical ? <MapPin /> : <Video />}</span>
      {field}
      {onRemove && (
        <button
          type="button" aria-label={t("removeLocation")} onClick={onRemove} disabled={disabled}
          className={cn("flex h-9 w-9 flex-none cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-[color-mix(in_srgb,var(--mg-ink,#151515)_6%,transparent)]", INK2)}
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );

  const pinned = isPhysical && row.latitude != null && row.longitude != null;
  return (
    <div ref={box} data-testid="location-row">
      {isPhysical
        ? <PhysicalInput row={row} disabled={disabled} onPatch={onPatch} id={id} frame={frame} />
        : <OnlineInput row={row} disabled={disabled} onPatch={onPatch} id={id} quiet={!!error} frame={frame} />}
      {error && <p role="alert" className="mt-1.5 text-[12px] text-red-600">{error}</p>}
      {(pinned || main) && (
        <div className={cn("mt-1 flex min-h-6 items-center justify-between gap-3 text-[12px]", INK2)}>
          <span>{pinned ? t("pinnedOnMap") : null}</span>
          {main}
        </div>
      )}
      {!isPhysical && !(hadLink && row.url.trim()) && <LinkLater row={row} disabled={disabled} onPatch={onPatch} />}
    </div>
  );
}

"use client";

import React, { useState, useEffect, useRef } from "react";
import { MapPin, Video, X, Plus, Search } from "lucide-react";
import { Input } from "./input";
import { cn } from "./utils";
import {
  searchLocations,
  getLocationDetails,
  placeAddress,
  isValidUrl,
  isGoogleMapsConfigured,
  type LocationSuggestion,
} from "../lib/google-maps";
import { useEventT, getEventT } from "../create-wizard/i18n";

const NS = "eventsUi.manageUi.eventLocationsField";

/**
 * One location on the wire (Phase 2 event-locations). Mirrors the backend
 * EventLocationInput. A PHYSICAL row carries address (+ optional pin); an
 * ONLINE row carries url. Exactly one row is primary.
 */
export interface EventLocationValue {
  /** Stable key for React while editing; not sent to the server. */
  key: string;
  kind: "PHYSICAL" | "ONLINE";
  address: string;
  latitude: number | null;
  longitude: number | null;
  url: string;
  isPrimary: boolean;
}

let seq = 0;
const nextKey = () => `loc-${Date.now()}-${seq++}`;

export function makeLocation(kind: "PHYSICAL" | "ONLINE", isPrimary = false): EventLocationValue {
  return { key: nextKey(), kind, address: "", latitude: null, longitude: null, url: "", isPrimary };
}

/**
 * Does this row actually say anything yet?
 *
 * Used to decide whether the primary toggle is worth showing. An empty row is a
 * placeholder the host is about to fill, not a candidate to feature on the card
 * and in the emails, and offering "Make primary" between two blank fields asks
 * a question neither answer to means anything yet.
 */
export function locationHasContent(row: EventLocationValue): boolean {
  return row.kind === "PHYSICAL"
    ? !!row.address.trim() || (row.latitude != null && row.longitude != null)
    : !!row.url.trim();
}

/**
 * Is this a link we are willing to send someone to?
 *
 * Non-empty is not enough. "zoom" and "meet.google.com/abc" both look like
 * someone tried, and both produce a dead link on the event page, so the check
 * is the SHAPE: an absolute http(s) URL with a host that has a dot in it.
 *
 * Deliberately not a strict allowlist of providers. Communities use Zoom,
 * Meet, Teams, Whereby, Jitsi, their own webinar tooling, and a plain
 * "unrecognised provider" rejection would be wrong far more often than right.
 */
export function isValidOnlineUrl(raw: string): boolean {
  const v = raw.trim();
  if (!v) return false;
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return false;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  return u.hostname.includes(".") && !u.hostname.startsWith(".") && !u.hostname.endsWith(".");
}

/**
 * What is wrong with this row, or null when it is fine.
 *
 * Returned as a message rather than a boolean because the caller shows it on
 * the row itself; a generic "something is invalid" on a modal with four rows
 * leaves the reader hunting.
 *
 * An EMPTY row is an error, not something to quietly skip. The save path used
 * to filter contentless rows out of the payload, so adding an online link,
 * leaving it blank and pressing Done made the row disappear with no word said.
 * Discarding what someone deliberately added is worse than refusing to save.
 */
export function locationRowError(row: EventLocationValue): string | null {
  const t = getEventT("eventsUi.manageUi.eventLocationsField");
  if (row.kind === "PHYSICAL") {
    return locationHasContent(row) ? null : t("errAddAddress");
  }
  if (!row.url.trim()) return t("errAddLink");
  return isValidOnlineUrl(row.url) ? null : t("errNotALink");
}

/** Every row's error, keyed by row key. Empty object = the set is saveable. */
export function locationErrors(rows: EventLocationValue[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of rows) {
    const err = locationRowError(r);
    if (err) out[r.key] = err;
  }
  return out;
}

/** Ensure exactly one primary — the current one, else the first row. */
function withOnePrimary(rows: EventLocationValue[]): EventLocationValue[] {
  if (rows.length === 0) return rows;
  let idx = rows.findIndex((r) => r.isPrimary);
  if (idx === -1) idx = 0;
  return rows.map((r, i) => ({ ...r, isPrimary: i === idx }));
}

/**
 * Append a row of `kind`, keeping exactly one primary.
 *
 * Pure and exported so the add CONTROLS can live somewhere other than the
 * field — the location modal hosts them in its fixed header, above the
 * scrolling list — without either copy of the logic drifting from the other.
 */
export function addLocation(
  rows: EventLocationValue[],
  kind: "PHYSICAL" | "ONLINE",
): EventLocationValue[] {
  return withOnePrimary([...rows, makeLocation(kind, rows.length === 0)]);
}

/**
 * The two add buttons.
 *
 * Rendered by the field itself by default, and separately by a caller that
 * wants them pinned. They sat UNDER the list, which is fine at two rows and
 * useless at eight: the control that adds row nine was the one thing you had
 * to scroll past nine rows to reach.
 */
export function LocationAddButtons({
  onAdd,
  disabled = false,
  className,
  compact = false,
}: {
  onAdd: (kind: "PHYSICAL" | "ONLINE") => void;
  disabled?: boolean;
  className?: string;
  /** The edit-location window's look: hairline outline, no grey block. */
  compact?: boolean;
}) {
  const t = useEventT(NS);
  const base = compact
    ? "inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[color-mix(in_srgb,var(--mg-ink,#151515)_12%,transparent)] bg-transparent px-3 text-[13px] font-medium text-[color:color-mix(in_srgb,var(--mg-ink,#151515)_64%,transparent)] transition-colors hover:bg-[color-mix(in_srgb,var(--mg-ink,#151515)_4%,transparent)] hover:text-[color:var(--mg-ink,#151515)] cursor-pointer disabled:opacity-50"
    : "inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-3 py-2 text-[13px] font-medium text-zinc-700 transition-colors hover:bg-zinc-200 cursor-pointer disabled:opacity-50";
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      <button type="button" disabled={disabled} onClick={() => onAdd("PHYSICAL")} className={base}>
        <Plus className="h-3.5 w-3.5" /> {t("addPlace")}
      </button>
      <button type="button" disabled={disabled} onClick={() => onAdd("ONLINE")} className={base}>
        <Plus className="h-3.5 w-3.5" /> {t("addOnlineLink")}
      </button>
    </div>
  );
}

interface Props {
  value: EventLocationValue[];
  onChange: (next: EventLocationValue[]) => void;
  disabled?: boolean;
  /**
   * Don't render the add buttons — the caller is rendering `LocationAddButtons`
   * itself, somewhere that stays put while this list scrolls.
   */
  hideAddButtons?: boolean;
  /**
   * Validation messages by row key, from `locationErrors`. The caller owns
   * WHEN to show them -- typically only after someone presses Done -- so this
   * field does not scold anyone for a row they are still filling in.
   */
  errors?: Record<string, string>;
  /**
   * For a caller that already names the kind and says "nothing yet" itself (the
   * creation wizard's location window, whose tiles do both): no empty-state
   * line, and each row loses its own frame and its repeated "In person" /
   * "Online" heading, keeping the field and the primary / remove controls.
   */
  bare?: boolean;
  /**
   * The manage page's Edit location window. Each row is ONE line: the kind's
   * glyph, the field, and its controls. The window's header already says
   * "location" with a pin, so the row drops its own "In person" heading and
   * icon plate, and the add buttons become hairline outlines instead of grey
   * blocks. Off by default so the classic create form's dialog is unchanged.
   */
  compact?: boolean;
}

/**
 * Repeatable location editor: any number of physical and/or online locations,
 * with one marked primary (the one cards/emails feature). Physical rows get
 * Google Places autocomplete; online rows a validated URL field.
 */
export function EventLocationsField({ value, onChange, disabled = false, hideAddButtons = false, errors, bare = false, compact = false }: Props) {
  const t = useEventT(NS);
  const rows = value;

  /*
   * The primary toggle appears once there is a real choice to make: TWO rows
   * with something in them. It used to key off `rows.length`, so adding a
   * second empty row put "Primary" / "Make primary" between two blank fields,
   * before either could be the thing a card features.
   */
  const filledCount = rows.filter(locationHasContent).length;

  const update = (key: string, patch: Partial<EventLocationValue>) =>
    onChange(withOnePrimary(rows.map((r) => (r.key === key ? { ...r, ...patch } : r))));

  const add = (kind: "PHYSICAL" | "ONLINE") => onChange(addLocation(rows, kind));

  const remove = (key: string) =>
    onChange(withOnePrimary(rows.filter((r) => r.key !== key)));

  const setPrimary = (key: string) =>
    onChange(rows.map((r) => ({ ...r, isPrimary: r.key === key })));

  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      {rows.length === 0 && !bare && (
        <p className="text-[13px] text-zinc-500">{t("noLocationYet")}</p>
      )}

      <div className={compact ? "space-y-2" : "space-y-3"}>
        {rows.map((row) => (
          <LocationRow
            key={row.key}
            row={row}
            disabled={disabled}
            canRemove={rows.length > 0}
            showPrimary={filledCount > 1}
            bare={bare}
            compact={compact}
            onPatch={(patch) => update(row.key, patch)}
            onRemove={() => remove(row.key)}
            onMakePrimary={() => setPrimary(row.key)}
            error={errors?.[row.key]}
          />
        ))}
      </div>

      {!hideAddButtons && <LocationAddButtons onAdd={add} disabled={disabled} compact={compact} />}

      {!isGoogleMapsConfigured() && (
        <div className="text-xs text-zinc-500 flex items-center gap-1">
          <Search className="h-3 w-3" />
          <span>{t("mapsNotConfigured")}</span>
        </div>
      )}
    </div>
  );
}

function LocationRow({
  row, disabled, canRemove, showPrimary, onPatch, onRemove, onMakePrimary, error, bare = false, compact = false,
}: {
  row: EventLocationValue;
  disabled: boolean;
  canRemove: boolean;
  showPrimary: boolean;
  onPatch: (patch: Partial<EventLocationValue>) => void;
  onRemove: () => void;
  onMakePrimary: () => void;
  error?: string;
  bare?: boolean;
  compact?: boolean;
}) {
  const t = useEventT(NS);
  const isPhysical = row.kind === "PHYSICAL";
  const controls = (
    <div className="flex flex-none items-center gap-1.5">
      {showPrimary && (
        <button type="button" onClick={onMakePrimary} disabled={disabled}
          className={cn("text-[11.5px] font-semibold rounded-full px-2.5 py-1 transition-colors cursor-pointer",
            row.isPrimary
              ? "bg-zinc-900 text-white"
              : "bg-zinc-100 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-700")}>
          {row.isPrimary ? t("primary") : t("makePrimary")}
        </button>
      )}
      {canRemove && (
        <button type="button" aria-label={t("removeLocation")} onClick={onRemove} disabled={disabled}
          className="h-7 w-7 rounded-full flex items-center justify-center text-zinc-400 transition-colors hover:bg-red-50 hover:text-red-600 cursor-pointer">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
  // In the wizard's location window the tile above already names the kind, so
  // the row is just its field and its controls: no second frame, no repeated
  // heading (the box-in-a-box the window was meant to get rid of).
  if (compact) {
    return (
      <div data-testid="location-row-compact">
        <div
          className={cn(
            "flex items-start gap-3 rounded-[10px] border bg-white py-1.5 pl-3 pr-1.5 transition-colors",
            "focus-within:border-[color-mix(in_srgb,var(--mg-ink,#151515)_32%,transparent)]",
            error ? "border-red-300" : "border-[color-mix(in_srgb,var(--mg-ink,#151515)_12%,transparent)]",
          )}
        >
          {/* The kind, as a quiet glyph on the field's own line: the window's
              header already carries the pin in a well, so a plate and an
              "In person" heading here only repeated it. */}
          <span className="mt-2 flex-none text-[color:color-mix(in_srgb,var(--mg-ink,#151515)_44%,transparent)]" aria-hidden>
            {isPhysical ? <MapPin className="h-4 w-4" /> : <Video className="h-4 w-4" />}
          </span>
          <div className="min-w-0 flex-1">
            {isPhysical ? (
              <PhysicalInput row={row} disabled={disabled} onPatch={onPatch} compact />
            ) : (
              <OnlineInput row={row} disabled={disabled} onPatch={onPatch} />
            )}
          </div>
          {controls}
        </div>
        {error && <p role="alert" className="mt-1.5 text-[12px] text-red-600">{error}</p>}
      </div>
    );
  }
  if (bare) {
    return (
      <div data-testid="location-row-bare">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            {isPhysical ? (
              <PhysicalInput row={row} disabled={disabled} onPatch={onPatch} />
            ) : (
              <OnlineInput row={row} disabled={disabled} onPatch={onPatch} />
            )}
          </div>
          {controls}
        </div>
        {error && <p role="alert" className="mt-1.5 text-[12px] text-red-600">{error}</p>}
      </div>
    );
  }
  return (
    /*
      ONE frame per row, not two.
      
      This was a bordered card wrapping a bordered input: a box inside a box,
      both the same grey, for a single text field. Nothing had a hierarchy, so
      the list read as a wireframe of itself.
      
      Now the CARD is the frame and the input is borderless inside it. The
      whole row responds to focus, which is also what tells you which one you
      are typing in -- with two identical frames per row and eight rows, that
      was genuinely hard to see.
    */
    <div
      className={cn(
        "group rounded-xl border bg-white p-3 transition-all",
        "focus-within:border-zinc-400 focus-within:shadow-[0_1px_2px_rgba(0,0,0,0.04),0_0_0_3px_rgba(24,24,27,0.05)]",
        // The primary row is the one the card and the emails feature, so it
        // carries a little more weight than the rest of the list.
        error ? "border-red-300" : row.isPrimary && showPrimary ? "border-zinc-300" : "border-zinc-200"
      )}
    >
      <div className="flex items-center gap-2">
        {/*
          The kind, as a plate rather than a bare outline glyph. At 14px with
          no fill, the two icons were the only thing distinguishing an address
          row from a link row, and they read as decoration.
        */}
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-500">
          {isPhysical ? <MapPin className="h-3.5 w-3.5" /> : <Video className="h-3.5 w-3.5" />}
        </span>
        <span className="text-[13px] font-semibold text-zinc-900">
          {isPhysical ? t("inPerson") : t("online")}
        </span>

        <div className="ml-auto flex items-center gap-1.5">
          {showPrimary && (
            <button type="button" onClick={onMakePrimary} disabled={disabled}
              className={cn("text-[11.5px] font-semibold rounded-full px-2.5 py-1 transition-colors cursor-pointer",
                row.isPrimary
                  ? "bg-zinc-900 text-white"
                  : "bg-zinc-100 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-700")}>
              {row.isPrimary ? t("primary") : t("makePrimary")}
            </button>
          )}
          {canRemove && (
            <button type="button" aria-label={t("removeLocation")} onClick={onRemove} disabled={disabled}
              className="h-7 w-7 rounded-full flex items-center justify-center text-zinc-400 transition-colors hover:bg-red-50 hover:text-red-600 cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/*
        The field sits in the card's frame, indented to the label's text so the
        row reads as one column rather than two stacked boxes.
      */}
      <div className="mt-1.5 pl-9">
        {isPhysical ? (
          <PhysicalInput row={row} disabled={disabled} onPatch={onPatch} />
        ) : (
          <OnlineInput row={row} disabled={disabled} onPatch={onPatch} />
        )}
        {/*
          On the ROW, not the modal. A single "something is invalid" on a sheet
          with four locations leaves the reader hunting for which one.
          role="alert" so it is announced when it appears after pressing Done.
        */}
        {error && (
          <p role="alert" className="mt-1.5 text-[12px] text-red-600">{error}</p>
        )}
      </div>
    </div>
  );
}

function PhysicalInput({ row, disabled, onPatch, compact = false }: { row: EventLocationValue; disabled: boolean; onPatch: (p: Partial<EventLocationValue>) => void; compact?: boolean }) {
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const debounce = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [lookupFailed, setLookupFailed] = useState(false);
  const t = useEventT(NS);
  /*
   * Search only once the person has TYPED here. Opening an event that already
   * has a saved address used to run the lookup on mount and open the list
   * unasked, so the window showed the address twice: once in the field and
   * again as the one suggestion under it. Picking a suggestion clears it too,
   * so the picked address does not reopen its own list.
   */
  const typed = useRef(false);

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    if (typed.current && row.address.trim() && isGoogleMapsConfigured()) {
      debounce.current = setTimeout(async () => {
        setLoading(true);
        try {
          setSuggestions(await searchLocations(row.address));
          setLookupFailed(false);
          setOpen(true);
        } catch {
          /*
           * A failed lookup is NOT "no such place". Rendering nothing for both
           * is what let a completely broken autocomplete look like a working
           * one with nothing to say, in a console with no errors in it.
           *
           * The address the user typed is still perfectly valid to save -- it
           * just has no map pin -- so this is a note, not a blocking error.
           */
          setSuggestions([]);
          setLookupFailed(true);
          setOpen(false);
        } finally { setLoading(false); }
      }, 300);
    } else { setSuggestions([]); setOpen(false); setLookupFailed(false); }
    return () => { if (debounce.current) clearTimeout(debounce.current); };
  }, [row.address]);

  /*
   * In flow, the list can open below the fold of the modal's scrolling body --
   * it is not floating over anything, so it only exists where there is room.
   * Bring it into view rather than leaving the reader to discover it.
   */
  useEffect(() => {
    if (!open || !suggestions.length) return;
    const el = listRef.current;
    if (!el) return;
    const id = requestAnimationFrame(() => el.scrollIntoView({ block: "nearest", behavior: "smooth" }));
    return () => cancelAnimationFrame(id);
  }, [open, suggestions.length]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const pick = async (s: LocationSuggestion) => {
    try {
      const d = await getLocationDetails(s.place_id);
      if (d) onPatch({ address: placeAddress(d), latitude: d.geometry.location.lat, longitude: d.geometry.location.lng });
      else onPatch({ address: s.description, latitude: null, longitude: null });
    } catch { onPatch({ address: s.description, latitude: null, longitude: null }); }
    typed.current = false;
    setOpen(false);
  };

  return (
    <div className="relative" ref={boxRef}>
      <Input type="text" value={row.address} disabled={disabled}
        placeholder={t("searchPlacePlaceholder")}
        // Any hand-edit drops the pin — it's only valid for the picked address.
        onChange={(e) => { typed.current = true; onPatch({ address: e.target.value, latitude: null, longitude: null }); }}
        className="w-full pr-8 h-8 rounded-none border-0 bg-transparent px-0 text-[14px] focus:border-0 focus:ring-0" />
      {loading && <div className="absolute right-3 top-1/2 -translate-y-1/2"><div className="animate-spin rounded-full h-4 w-4 border-b-2 border-zinc-400" /></div>}
      {row.latitude != null && row.longitude != null && (
        compact ? (
          <span className="-mt-0.5 mb-1 block text-[12px] text-[color:color-mix(in_srgb,var(--mg-ink,#151515)_44%,transparent)]">{t("pinnedOnMap")}</span>
        ) : (
          <span className="mt-1 inline-flex items-center gap-1 text-[11.5px] text-zinc-400"><MapPin className="h-3 w-3" /> {t("pinnedOnMap")}</span>
        )
      )}
      {/*
        * The suggestion list sits IN FLOW, not absolutely positioned.
        *
        * This field lives inside a modal whose body is a scroll container
        * (EventForm renders <DialogContent ... scrollBody>), and a scroll
        * container CLIPS its descendants no matter their z-index -- clipping
        * is not a stacking question, so the z-50 this used to carry never did
        * anything. The list was cut off at the body's edge.
        *
        * Making the modal taller only moves the problem: the list is 240px and
        * the field can sit anywhere in the body, so it clips again as soon as
        * the field is near the bottom, and on a phone the keyboard eats the
        * space that was supposed to hold it.
        *
        * In flow, the list simply makes the body taller and the body's own
        * scrolling handles it. Nothing to clip, nothing to reposition on
        * scroll, and on a phone the list pushes content down instead of
        * floating under the keyboard.
        */}
      {lookupFailed && (
        <span className="mt-1 block text-[11.5px] text-amber-600">
          {t("placeSearchUnavailable")}
        </span>
      )}
      {open && suggestions.length > 0 && (
        <div
          ref={listRef}
          className="mt-1 w-full bg-white border border-zinc-200 rounded-lg shadow-sm max-h-60 overflow-y-auto">
          {suggestions.map((s) => (
            <button key={s.place_id} type="button" onClick={() => pick(s)}
              className="w-full px-4 py-3 text-left transition-colors border-b border-zinc-100 last:border-b-0 cursor-pointer hover:bg-zinc-50">
              <div className="flex items-center gap-3">
                <MapPin className="h-4 w-4 flex-shrink-0 text-zinc-400" />
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-sm truncate text-zinc-800">{s.main_text}</div>
                  <div className="text-xs truncate text-zinc-400">{s.secondary_text}</div>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function OnlineInput({ row, disabled, onPatch }: { row: EventLocationValue; disabled: boolean; onPatch: (p: Partial<EventLocationValue>) => void }) {
  const t = useEventT(NS);
  const valid = !row.url || isValidUrl(row.url);
  return (
    <div>
      <Input type="url" value={row.url} disabled={disabled}
        placeholder="https://zoom.us/j/... or https://meet.google.com/..."
        onChange={(e) => onPatch({ url: e.target.value })} className="w-full h-8 rounded-none border-0 bg-transparent px-0 text-[14px] focus:border-0 focus:ring-0" />
      {row.url && !valid && <p className="mt-1 text-[12px] text-red-600">{t("invalidUrl")}</p>}
    </div>
  );
}

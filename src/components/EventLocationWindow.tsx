"use client";

import * as React from "react";
import { Globe, MapPin, Plus } from "lucide-react";
import { ModalShell as SharedModalShell } from "@cobuntu/management-ui-shared";
import { useEventT } from "../create-wizard/i18n";
import { EventLocationsField, addLocation, locationErrors, type EventLocationValue } from "../ui/event-locations-field";

/**
 * Where the event is, as a window of its own in the creation wizard (v2).
 *
 * It was the plain dialog every other form uses: a title, two small pills to
 * add a place or an online link, a box inside a box for the field, and two
 * buttons that did the same thing (an X, Close and Done). Beside the capacity,
 * form and ticket windows it read as a different product. This gives it the
 * same window: a pin badge, a title and a line under it, the two ways to hold
 * an event as choice tiles, the rows themselves, and a footer with one Save.
 *
 * The rows are the field's own (Google Places autocomplete for a place, a
 * validated link for an online row, one marked primary), unchanged. They write
 * through `onChange` as they are edited, exactly as before, so closing with the
 * X leaves whatever was typed. Save is the way to say "this is right": it
 * refuses an empty or malformed row rather than dropping it, and shows why.
 */
export function EventLocationWindow({
  value,
  onChange,
  onSave,
  onClose,
}: {
  value: EventLocationValue[];
  onChange: (next: EventLocationValue[]) => void;
  /** Called only when every row is valid. */
  onSave: () => void;
  onClose: () => void;
}) {
  const t = useEventT("eventsUi.manageUi.eventForm");
  const [submitted, setSubmitted] = React.useState(false);
  const errors = submitted ? locationErrors(value) : undefined;
  const count = (kind: "PHYSICAL" | "ONLINE") => value.filter((r) => r.kind === kind).length;

  const tile = (kind: "PHYSICAL" | "ONLINE", icon: React.ReactNode, title: string, hint: string) => {
    const n = count(kind);
    return (
      <button
        type="button"
        className="cw2-tile"
        aria-checked={n > 0}
        data-testid={`location-tile-${kind.toLowerCase()}`}
        onClick={() => onChange(addLocation(value, kind))}
      >
        <span className="cw2-ico" aria-hidden>{icon}</span>
        <span className="cw2-tt"><b>{title}</b><span>{hint}</span></span>
        <span className="cw2-st" aria-label={n > 0 ? t("locationTileCount", { count: n }) : undefined}>
          {n > 0 ? n : <Plus className="h-4 w-4" aria-hidden />}
        </span>
      </button>
    );
  };

  return (
    <SharedModalShell
      onClose={onClose}
      width="w-full sm:w-[560px]"
      icon={<MapPin />}
      title={t("locationWindowTitle")}
      subtitle={t("locationWindowHelp")}
      maxHeight="90vh"
      footer={
        <div className="flex items-center gap-3">
          <span className="flex-1 text-xs text-zinc-500">{t("locationWindowFoot")}</span>
          <button
            type="button"
            className="cw2-pribtn"
            data-testid="location-window-save"
            onClick={() => {
              setSubmitted(true);
              if (Object.keys(locationErrors(value)).length > 0) return;
              setSubmitted(false);
              onSave();
            }}
          >
            {t("save")}
          </button>
        </div>
      }
    >
      <div data-testid="location-window-v2" className="cw2-wrise">
        <div className="mt-5 flex flex-col gap-2.5">
          {tile("PHYSICAL", <MapPin className="h-5 w-5" />, t("locationInPersonTitle"), t("locationInPersonHint"))}
          {tile("ONLINE", <Globe className="h-5 w-5" />, t("locationOnlineTitle"), t("locationOnlineHint"))}
        </div>
        <div className="mt-5">
          <EventLocationsField value={value} onChange={onChange} hideAddButtons bare errors={errors} />
        </div>
      </div>
    </SharedModalShell>
  );
}

"use client";

import * as React from "react";
import { MapPin } from "lucide-react";
import { ModalShell as SharedModalShell } from "@cobuntu/management-ui-shared";
import { useEventT } from "../create-wizard/i18n";
import { locationErrors, type EventLocationValue } from "../ui/event-locations-field";
import { LocationChoices } from "../ui/location-choices";

/**
 * Where the event is, as a window of its own in the creation wizard (v2), a
 * drawer on a phone. The content is LocationChoices, the same as the edit
 * window's.
 *
 * It writes through `onChange` as it is edited, so closing with the X leaves
 * whatever was typed. Save is the way to say "this is right": it refuses an
 * empty or malformed place rather than dropping it, and shows why.
 */
export function EventLocationWindow({
  value,
  onChange,
  onSave,
  onClose,
}: {
  value: EventLocationValue[];
  onChange: (next: EventLocationValue[]) => void;
  /** Called only when every place is valid. */
  onSave: () => void;
  onClose: () => void;
}) {
  const t = useEventT("eventsUi.manageUi.eventForm");
  const [submitted, setSubmitted] = React.useState(false);

  return (
    <SharedModalShell
      onClose={onClose}
      sheetOnPhone
      width="w-full max-w-full sm:w-[520px]"
      className="max-sm:rounded-b-none max-sm:[&>footer]:rounded-b-none"
      icon={<MapPin />}
      title={t("locationWindowTitle")}
      subtitle={t("locationWindowHelp")}
      maxHeight="90dvh"
      footer={
        <div className="flex justify-end pb-[env(safe-area-inset-bottom)] sm:pb-0">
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
      <div data-testid="location-window-v2">
        <LocationChoices value={value} onChange={onChange} errors={submitted ? locationErrors(value) : undefined} />
      </div>
    </SharedModalShell>
  );
}

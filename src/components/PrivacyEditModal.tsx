"use client";

import { useState } from "react";
import { Check, Eye, MapPin } from "lucide-react";
import { ModalShell } from "../ui/modal-shell";
import { useUpdateEvent } from "../config";
import { useEventT } from "../create-wizard/i18n";
import {
  ATTENDEE_VISIBILITY_OPTIONS,
  LOCATION_VISIBILITY_OPTIONS,
  type AttendeeVisibility,
  type LocationVisibility,
} from "./EventForm";
import { ModalHeading, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";

/**
 * Who can see the guest list, or the location (the Settings drawer's Privacy group).
 *
 * These two settings used to be asked at creation, on the wizard's Access and
 * privacy step. That step is gone for events (16 Dec 2026): a new event starts
 * with everyone able to see both, and a host who cares changes them here, from
 * Manage. The options, their order and their wording are the form's own
 * (`ATTENDEE_VISIBILITY_OPTIONS`, `LOCATION_VISIBILITY_OPTIONS` and the
 * `eventForm` copy), so the window says the same thing wherever it opens.
 *
 * Picking only selects; Save writes `attendeeVisibility` / `locationVisibility`
 * through the same `event.update` every other drawer window uses, so nothing
 * new is needed on the server. Cancel leaves the event as it was.
 */

export type PrivacyAxis = "guests" | "location";

export interface PrivacyEditModalProps {
  event: any;
  communityTag: string;
  axis: PrivacyAxis;
  onClose: () => void;
  onSaved: () => void;
  showToast: (msg: string) => void;
}

export function PrivacyEditModal({ event, communityTag, axis, onClose, onSaved, showToast }: PrivacyEditModalProps) {
  const tf = useEventT("eventsUi.manageUi.eventForm");
  const t = useEventT("eventsUi.manageUi.privacyEditModal");
  const tc = useEventT("eventsUi.manageUi.overviewCommon");
  const updateEvent = useUpdateEvent();

  const guests = axis === "guests";
  const options = (guests ? ATTENDEE_VISIBILITY_OPTIONS : LOCATION_VISIBILITY_OPTIONS) as readonly {
    value: AttendeeVisibility | LocationVisibility; labelKey: string; hintKey: string;
  }[];
  const current = (guests ? event?.attendeeVisibility : event?.locationVisibility) || "PUBLIC";
  const [value, setValue] = useState<string>(current);
  const [saving, setSaving] = useState(false);
  const title = tf(guests ? "guestListTitle" : "locationVisTitle");

  async function save() {
    setSaving(true);
    try {
      await updateEvent(communityTag, event.id, guests ? { attendeeVisibility: value } : { locationVisibility: value });
      showToast(t(guests ? "guestListUpdated" : "locationUpdated"));
      onSaved();
    } catch (e) {
      // useUpdateEvent throws with the server's own message.
      showToast(e instanceof Error && e.message ? e.message : tc("failedToUpdate"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell onClose={onClose} width="w-full sm:w-[560px]">
      <ModalHeading
        onClose={onClose}
        icon={guests ? <Eye /> : <MapPin />}
        title={title}
        subtitle={tf(guests ? "guestListDescription" : "locationVisDescription")}
        className="mb-4"
      />

      {/* Radio semantics: these are mutually exclusive answers to one question. */}
      <div role="radiogroup" aria-label={title} className="grid grid-cols-1 gap-2">
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setValue(o.value)}
              className="flex w-full cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors"
              style={{
                borderColor: selected ? "var(--text-color, #18181b)" : "color-mix(in srgb, var(--text-color, #18181b) 14%, transparent)",
                borderWidth: selected ? 2 : 1,
              }}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold text-zinc-900">{tf(o.labelKey)}</span>
                <span className="mt-0.5 block text-[11.5px] leading-snug text-zinc-500">{tf(o.hintKey)}</span>
              </span>
              {/* A picked choice turns its leading mark into a check; the others stay an empty ring. */}
              <span
                aria-hidden
                className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full"
                style={selected
                  ? { background: "var(--text-color, #18181b)", color: "var(--bg-color, #fff)" }
                  : { border: "1.5px solid color-mix(in srgb, var(--text-color, #18181b) 25%, transparent)" }}
              >
                {selected ? <Check className="h-3 w-3" strokeWidth={3.5} /> : null}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={onClose} className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}>{tc("cancel")}</button>
        <button
          type="button"
          onClick={save}
          disabled={saving || value === current}
          className={MODAL_BUTTON_PRIMARY}
          style={MODAL_BUTTON_PRIMARY_STYLE}
        >
          {saving ? tc("savingDots") : tc("save")}
        </button>
      </div>
    </ModalShell>
  );
}

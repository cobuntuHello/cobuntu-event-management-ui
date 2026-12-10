"use client";

import { useState } from "react";
import { ModalShell } from "../ui/modal-shell";
import { EventLocationsField, makeLocation, locationErrors, type EventLocationValue } from "../ui/event-locations-field";
import { useEventT } from "../create-wizard/i18n";
import { NotifyAttendeesStep, NOTIFY_STEP_WIDTH, useSaveWithNotify } from "./NotifyAttendeesStep";
import { MapPin } from "lucide-react";
import { ModalHeading, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";

interface Props {
  event: any;
  communityTag: string;
  onClose: () => void;
  onSaved: () => void;
  showToast: (msg: string) => void;
}

/** Seed the editor from event.locations[] (Phase 2) or the legacy flat fields. */
function seedLocations(event: any): EventLocationValue[] {
  const seed = event.locations as any[] | undefined;
  if (seed && seed.length) {
    return seed.map((l, i) => ({
      key: `seed-${i}`,
      kind: l.kind,
      address: l.address || "",
      latitude: l.latitude ?? null,
      longitude: l.longitude ?? null,
      url: l.url || "",
      isPrimary: !!l.isPrimary,
    }));
  }
  const rows: EventLocationValue[] = [];
  if ((event.physicalLocation || "").trim() || (event.physicalLatitude != null && event.physicalLongitude != null)) {
    rows.push({ ...makeLocation("PHYSICAL", true), address: event.physicalLocation || "", latitude: event.physicalLatitude ?? null, longitude: event.physicalLongitude ?? null });
  }
  if ((event.onlineUrl || "").trim()) {
    rows.push({ ...makeLocation("ONLINE", rows.length === 0), url: event.onlineUrl || "" });
  }
  return rows;
}

export function LocationEditModal({ event, communityTag, onClose, onSaved, showToast }: Props) {
  const t = useEventT("eventsUi.manageUi.locationEditModal");
  const tn = useEventT("eventsUi.manageUi.notifyAttendees");
  const flow = useSaveWithNotify(communityTag, event.id);
  const tc = useEventT("eventsUi.manageUi.overviewCommon");
  const [locations, setLocations] = useState<EventLocationValue[]>(() => seedLocations(event));
  const [saving, setSaving] = useState(false);
  /* Shown only after Save is pressed, so a row being typed into is not marked
     red while someone is still filling it in. */
  const [submitted, setSubmitted] = useState(false);

  async function save() {
    /*
     * Refuse an empty or malformed row rather than dropping it. The payload
     * below FILTERS contentless locations out, so before this an online row
     * left blank disappeared on save with nothing said about it (T-270).
     */
    setSubmitted(true);
    if (Object.keys(locationErrors(locations)).length > 0) return;
    setSaving(true);
    try {
      // Send the full set (Phase 2). The server persists locations[] as the
      // source of truth and mirrors the primary to the legacy columns, so
      // editing here never drops the event's other locations.
      const payload = locations
        .map((l, i) => ({
          kind: l.kind,
          address: l.kind === "PHYSICAL" ? (l.address.trim() || null) : null,
          latitude: l.kind === "PHYSICAL" ? l.latitude : null,
          longitude: l.kind === "PHYSICAL" ? l.longitude : null,
          url: l.kind === "ONLINE" ? (l.url.trim() || null) : null,
          isPrimary: l.isPrimary,
          sortOrder: i,
        }))
        .filter((l) => l.kind === "PHYSICAL" ? (!!l.address || (l.latitude != null && l.longitude != null)) : !!l.url);
      // Asks "tell your attendees?" first when people are registered: a new
      // meeting link or venue is exactly what they need to hear about.
      const outcome = await flow.save({ locations: payload });
      if (outcome === "saved") {
        showToast(t("updated"));
        onSaved();
      }
    } catch (e: any) {
      showToast(e.message);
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
    } catch (e: any) {
      showToast(e.message);
    } finally {
      setSaving(false);
    }
  }

  if (flow.pending) {
    return (
      <ModalShell onClose={onClose} width={NOTIFY_STEP_WIDTH}>
        <NotifyAttendeesStep preview={flow.pending.preview} saving={saving} onBack={flow.back} onConfirm={confirm} />
      </ModalShell>
    );
  }

  return (
    <ModalShell onClose={onClose} width="w-full sm:w-[480px]">
      <ModalHeading onClose={onClose} icon={<MapPin />} title={t("title")} className="mb-5" />
      <EventLocationsField
        compact
        value={locations}
        onChange={setLocations}
        errors={submitted ? locationErrors(locations) : undefined}
      />
      <div className="flex justify-end gap-2 mt-6">
        <button onClick={onClose} className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}>{tc("cancel")}</button>
        <button
          onClick={save}
          disabled={saving}
          className={MODAL_BUTTON_PRIMARY} style={MODAL_BUTTON_PRIMARY_STYLE}
        >
          {saving ? tc("savingDots") : tc("save")}
        </button>
      </div>
    </ModalShell>
  );
}

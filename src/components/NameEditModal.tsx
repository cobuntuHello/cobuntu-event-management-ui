"use client";

import { useState } from "react";
import { ModalShell } from "../ui/modal-shell";
import { useEventT } from "../create-wizard/i18n";
import { NotifyAttendeesStep, NOTIFY_STEP_WIDTH, useSaveWithNotify } from "./NotifyAttendeesStep";
import { PenLine } from "lucide-react";
import { ModalHeading, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";

interface Props {
  event: any;
  communityTag: string;
  onClose: () => void;
  onSaved: () => void;
  showToast: (msg: string) => void;
}

export function NameEditModal({ event, communityTag, onClose, onSaved, showToast }: Props) {
  const t = useEventT("eventsUi.manageUi.nameEditModal");
  const tc = useEventT("eventsUi.manageUi.overviewCommon");
  const tn = useEventT("eventsUi.manageUi.notifyAttendees");
  // An ended event's rename is tidying: no "tell your attendees?" step.
  const ended = !!event?.endDate && new Date(event.endDate).getTime() < Date.now();
  const flow = useSaveWithNotify(communityTag, event.id, { ended });
  const [name, setName] = useState(event.name || "");
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!name.trim()) return;
    setSaving(true);
    try {
      // Asks "tell your attendees?" first when people are registered.
      const outcome = await flow.save({ name: name.trim() });
      if (outcome === "saved") {
        showToast(t("nameUpdated"));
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
      showToast(notify ? tn("savedAndEmailing", { count }) : t("nameUpdated"));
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
    <ModalShell onClose={onClose}>
      <ModalHeading onClose={onClose} icon={<PenLine />} title={t("title")} className="mb-4" />
      <input
        type="text"
        value={name}
        onChange={e => setName(e.target.value)}
        maxLength={100}
        autoFocus
        className="w-full px-3 py-2.5 text-sm text-zinc-900 border border-zinc-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-400 placeholder:text-zinc-400"
      />
      <p className="text-[11px] text-zinc-400 text-right mt-1">{name.length}/100</p>
      <div className="flex justify-end gap-2 mt-3">
        <button onClick={onClose} className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}>{tc("cancel")}</button>
        <button
          onClick={save}
          disabled={saving || !name.trim()}
          className={MODAL_BUTTON_PRIMARY} style={MODAL_BUTTON_PRIMARY_STYLE}
        >
          {saving ? tc("savingDots") : tc("save")}
        </button>
      </div>
    </ModalShell>
  );
}

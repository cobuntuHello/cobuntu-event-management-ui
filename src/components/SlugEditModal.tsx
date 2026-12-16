"use client";

import { useState } from "react";
import { ModalShell } from "../ui/modal-shell";
import { useEventManagementConfig, useJsonHeaders, useEventManageClient } from "../config";
import { useEventT } from "../create-wizard/i18n";
import { Link2 } from "lucide-react";
import { ModalHeading, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";

export interface SlugEditModalProps {
  event: any;
  communityTag: string;
  onClose: () => void;
  onSaved: () => void;
  showToast: (msg: string) => void;
  /**
   * Called when the slug successfully changes. The consumer should
   * navigate to the new URL — admin app uses
   * `/${communityTag}/events/${newSlug}`; the community-app uses
   * `/manage/${newSlug}` or similar. The component does NOT navigate
   * itself.
   */
  onSlugChanged?: (newSlug: string) => void;
}

export function SlugEditModal({ event, communityTag, onClose, onSaved, showToast, onSlugChanged }: SlugEditModalProps) {
  const client = useEventManageClient();
  const { apiBaseUrl } = useEventManagementConfig();
  const jsonHeaders = useJsonHeaders();
  const t = useEventT("eventsUi.manageUi.slugEditModal");
  const tc = useEventT("eventsUi.manageUi.overviewCommon");
  const [slug, setSlug] = useState(event.slug || "");
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!slug.trim()) return;
    const normalizedSlug = slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-");
    setSaving(true);
    try {
      const res = await client.fetch("event.setSlug", { communityTag, eventId: event.id }, {
        method: "PATCH",
        headers: jsonHeaders(),
        body: JSON.stringify({ slug: normalizedSlug }),
      });
      if (res.ok) {
        const data = await res.json();
        const newSlug = data.slug || normalizedSlug;
        showToast(t("slugUpdated"));
        onSlugChanged?.(newSlug);
        onSaved();
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || t("failedToUpdateSlug"));
      }
    } catch {
      showToast(tc("failedToUpdate"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell onClose={onClose}>
      <ModalHeading onClose={onClose} icon={<Link2 />} title={t("title")} subtitle={t("subtitle")} className="mb-4" />
      <input
        type="text"
        value={slug}
        onChange={e => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))}
        autoFocus
        className="w-full px-3 py-2.5 text-sm text-zinc-900 border border-zinc-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-400 placeholder:text-zinc-400 font-mono"
      />
      <div className="flex justify-end gap-2 mt-4">
        <button onClick={onClose} className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}>{tc("cancel")}</button>
        <button
          onClick={save}
          disabled={saving || !slug.trim()}
          className={MODAL_BUTTON_PRIMARY} style={MODAL_BUTTON_PRIMARY_STYLE}
        >
          {saving ? tc("savingDots") : tc("save")}
        </button>
      </div>
    </ModalShell>
  );
}

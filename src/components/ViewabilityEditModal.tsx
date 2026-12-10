"use client";

import { useState } from "react";
import { ModalShell } from "../ui/modal-shell";
import { useUpdateEvent } from "../config";
import { useEventT } from "../create-wizard/i18n";
import {
    AccessAxisControl,
    toTierAccessValue,
    fromTierAccessValue,
    type TierAccessValue,
} from "@cobuntu/management-ui-shared";
import { Eye } from "lucide-react";
import { ModalHeading, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";

/**
 * Edit `events.viewability` — who can SEE the event detail page.
 *
 *   PUBLIC       → anyone can land on /events/:slug
 *   MEMBERS_ONLY → non-members 404 (the page is hidden entirely)
 *
 * Paired with AccessibilityEditModal (the RSVP gate, separate axis).
 *
 * Carved out of the legacy EditEventDrawer sub-modal so the row can
 * live as a quick-edit on the new SettingsDrawer + so this modal can
 * be opened independently from quick-edit cards if a consumer wants.
 */

interface Props {
    event: any;
    /** The community's membership tiers, for the picker. */
    membershipTiers?: { id: string; name: string }[];
    /** Tier ids currently granted this axis. */
    initialTierIds?: string[];
    communityTag: string;
    onClose: () => void;
    onSaved: () => void;
    showToast: (msg: string) => void;
}

export function ViewabilityEditModal({ event, communityTag, onClose, onSaved, showToast, membershipTiers = [], initialTierIds }: Props) {
    const updateEvent = useUpdateEvent();
    const t = useEventT("eventsUi.manageUi.viewabilityEditModal");
    const tc = useEventT("eventsUi.manageUi.overviewCommon");
    /*
     * MEMBERS_ONLY with no granted tiers reads as "all members", never as an
     * empty selection - so every event that predates tier access opens here
     * correctly instead of with nothing ticked.
     */
    const [access, setAccess] = useState<TierAccessValue>(
        toTierAccessValue(event.viewability ?? "PUBLIC", initialTierIds),
    );
    const [saving, setSaving] = useState(false);

    async function save() {
        setSaving(true);
        try {
            const resolved = fromTierAccessValue(access);
            await updateEvent(communityTag, event.id, {
                viewability: resolved.visibility,
                viewTierIds: resolved.tierIds,
            });
            showToast(t("updated"));
            onSaved();
        } catch (e: any) {
            showToast(e?.message || t("failed"));
        } finally {
            setSaving(false);
        }
    }

    return (
        <ModalShell onClose={onClose}>
            <ModalHeading onClose={onClose} icon={<Eye />} title={t("title")} subtitle={t("subtitle")} className="mb-4" />

            {/* The same control the create form uses: full-width tap rows,
                radios for Public/All members/Specific tiers. */}
            <div className="mb-4">
                <AccessAxisControl
                    label={t("whoCanSee")}
                    value={access}
                    onChange={setAccess}
                    tiers={membershipTiers}
                    publicLabel={t("publicLabel")}
                />
            </div>

            <div className="flex justify-end gap-2">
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

function RadioRow({
    selected,
    onClick,
    title,
    subtitle,
}: {
    selected: boolean;
    onClick: () => void;
    title: string;
    subtitle: string;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={`w-full text-left flex items-start gap-3 rounded-lg border px-3 py-2.5 cursor-pointer transition-colors ${
                selected ? "border-zinc-900 bg-zinc-50" : "border-zinc-200 bg-white hover:bg-zinc-50/50"
            }`}
        >
            <span
                className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                    selected ? "border-zinc-900" : "border-zinc-300"
                }`}
            >
                {selected && <span className="h-1.5 w-1.5 rounded-full bg-zinc-900" />}
            </span>
            <span className="min-w-0">
                <span className="block text-[13px] font-medium text-zinc-900">{title}</span>
                <span className="block text-[12px] text-zinc-500 mt-0.5">{subtitle}</span>
            </span>
        </button>
    );
}

"use client";

import { useState } from "react";
import { ModalShell } from "../ui/modal-shell";
import { useUpdateEvent } from "../config";
import { useEventT, getEventT } from "../create-wizard/i18n";
import { RefundPolicyField, type RefundPolicyValue } from "@cobuntu/management-ui-shared";
import { RotateCcw } from "lucide-react";
import { ModalHeading, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";

/**
 * Edit `events.refundPolicy` on the manage page, using the SAME RefundPolicyField
 * the create wizard's "Policies & access" step shows — one setting, one widget,
 * two places (T-234). Simplified to the two presets hosts actually asked for:
 *
 *   - Standard refunds        → platform default window (policy = null)
 *   - No self-service refunds → buyers contact the host (customBuyerWindowDays: 0)
 *
 * The backend still supports the richer mode/window matrix; this control only
 * writes these two shapes. Server-stamped fields (updatedAt, updatedByUserId) are
 * never supplied by the FE. See docs/features/configurable-event-refund-policy.md.
 */
interface Props {
    event: any;
    communityTag: string;
    onClose: () => void;
    onSaved: () => void;
    showToast: (msg: string) => void;
}

export function RefundPolicyEditModal({ event, communityTag, onClose, onSaved, showToast }: Props) {
    const updateEvent = useUpdateEvent();
    const t = useEventT("eventsUi.manageUi.refundPolicyEditModal");
    const tc = useEventT("eventsUi.manageUi.overviewCommon");
    const [value, setValue] = useState<RefundPolicyValue>(event?.refundPolicy ?? null);
    const [saving, setSaving] = useState(false);

    async function save() {
        setSaving(true);
        try {
            await updateEvent(communityTag, event.id, { refundPolicy: value } as any);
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
            <ModalHeading onClose={onClose} icon={<RotateCcw />} title={t("title")} subtitle={t("subtitle")} className="mb-4" />

            <div className="mb-5">
                <RefundPolicyField value={value} onChange={setValue} anchor="EVENT_START" />
            </div>

            <div className="flex justify-end gap-2">
                <button
                    onClick={onClose}
                    className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}
                >
                    {tc("cancel")}
                </button>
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

/**
 * One-line summary for the settings drawer row. Two presets now (standard vs
 * none), matching RefundPolicyField — only customBuyerWindowDays === 0 changes it.
 */
export function refundPolicySummary(raw: unknown): string {
    const off = !!raw && typeof raw === "object" && (raw as Record<string, unknown>).customBuyerWindowDays === 0;
    const t = getEventT("eventsUi.manageUi.refundPolicyEditModal");
    return off ? t("summaryNone") : t("summaryStandard");
}

"use client";

import { useState } from "react";
import { Check, FolderTree } from "lucide-react";
import { ModalShell } from "../ui/modal-shell";
import { useUpdateEvent } from "../config";
import { useEventT } from "../create-wizard/i18n";
import { CategoryIcon, type CategoryOption } from "./CategoryPickerRow";
import { ModalHeading, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";

/**
 * Edit where the event is filed: the community's category and, optionally,
 * one of its sub-categories (Dec 2026). The Details tab had tags but no way to
 * re-file an event once it was created.
 *
 * PICK ONLY, like the create form's CategoryPickerRow: the community's admins
 * own the list, and the backend refuses an id that is not in it. The edit is
 * made FROM `communityTag`, so the backend re-files that community's listing
 * (PMC Phase B); from the event's own community that is the event's category.
 *
 * Picking a category drops a sub-category of another one: a sub-category has
 * exactly one parent, and the backend refuses a mismatched pair. Tapping the
 * picked category again clears both.
 */
interface Props {
  event: any;
  communityTag: string;
  categories: CategoryOption[];
  categoryId: string | null;
  subCategoryId: string | null;
  onClose: () => void;
  onSaved: () => void;
  showToast: (msg: string) => void;
}

export function CategoryEditModal({ event, communityTag, categories, categoryId, subCategoryId, onClose, onSaved, showToast }: Props) {
  const updateEvent = useUpdateEvent();
  const t = useEventT("eventsUi.manageUi.categoryEditModal");
  const tc = useEventT("eventsUi.manageUi.overviewCommon");
  const [cat, setCat] = useState<string | null>(categoryId);
  const [sub, setSub] = useState<string | null>(subCategoryId);
  const [saving, setSaving] = useState(false);
  const subs = categories.find((c) => c.id === cat)?.subcategories ?? [];

  function pickCategory(id: string) {
    if (id === cat) { setCat(null); setSub(null); return; }
    setCat(id);
    setSub(null);
  }

  async function save() {
    setSaving(true);
    try {
      await updateEvent(communityTag, event.id, {
        categoryId: cat,
        subCategoryId: cat ? sub : null,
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
      <ModalHeading onClose={onClose} icon={<FolderTree />} title={t("title")} subtitle={t("subtitle")} className="mb-4" />
      <div className="mb-5 max-h-[50vh] space-y-4 overflow-y-auto py-1">
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("title")}>
          {categories.map((c) => (
            <Chip key={c.id} picked={cat === c.id} onClick={() => pickCategory(c.id)} option={c} />
          ))}
        </div>
        {cat && subs.length > 0 && (
          <div>
            <p className="mb-2 text-[12.5px] font-medium text-zinc-500">
              {t("subCategory")} <span className="font-normal text-zinc-400">{t("optional")}</span>
            </p>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t("subCategory")}>
              {subs.map((s) => (
                <Chip key={s.id} picked={sub === s.id} onClick={() => setSub(sub === s.id ? null : s.id)} option={s} />
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2">
        <button onClick={onClose} className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}>{tc("cancel")}</button>
        <button onClick={save} disabled={saving} className={MODAL_BUTTON_PRIMARY} style={MODAL_BUTTON_PRIMARY_STYLE}>
          {saving ? tc("savingDots") : tc("save")}
        </button>
      </div>
    </ModalShell>
  );
}

/* A picked option's leading icon becomes a check; there is no corner badge. */
function Chip({ picked, onClick, option }: { picked: boolean; onClick: () => void; option: { name: string; iconId?: string | null; iconColor?: string | null; imageUrl?: string | null } }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={picked}
      className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-[14px] transition-colors ${
        picked ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300"
      }`}
    >
      {picked ? <Check className="h-4 w-4" strokeWidth={2.5} aria-hidden /> : <CategoryIcon iconId={option.iconId} iconColor={option.iconColor} imageUrl={option.imageUrl} />}
      {option.name}
    </button>
  );
}

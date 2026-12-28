"use client";

import { useEffect, useState } from "react";
import { SharedModalShell } from "../ui/modal-shell";
import { MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";
import { useEventT } from "../i18n";
import { useEventImageAspect, useEventImageRules, useUpdateEvent, useUploadEventImage, useUploadEventVideo } from "../config";
import { isGalleryVideoUrl, posterFor } from "../lib/eventVideos";
import { EventImagesEditor, imageKey, type EventImage } from "./EventImagesEditor";
import { Images } from "lucide-react";
import { coverFromEvent, type EventForCover } from "@cobuntu/management-ui-shared";

/**
 * AN EXISTING EVENT'S PHOTOS, from the manage page (backend
 * docs/features/event-gallery.md): the cover, then the square gallery, in the
 * same editor the create form uses. Each photo is cropped and uploaded as it
 * is added, under the community's image rules; Save writes the order (the
 * first is the cover). It replaced the cropper that set the cover alone.
 *
 * THE RULES come from useEventImageRules (the config's, else the API's).
 * Until they are known nothing can be added, so a photo is never checked
 * against "no rules" by mistake. Without an upload route (no apiBaseUrl and no
 * config.uploadEventImage) the editor is the single inline cover it always was.
 *
 * THE SHARED MODAL SHELL, NOT THE RADIX DIALOG. The photo manager opens its
 * own upload modal (the shared ModalShell, z-[120]) from inside this one. A
 * Radix Dialog sat at z-[130], so that upload modal opened BEHIND it, and as a
 * modal Radix also blocked pointer events and focus everywhere outside its own
 * content: the picker was visible, dimmed and unreachable. Impact Hub Porto's
 * host could not add a photo to an existing event this way (2026-11-27). Two
 * shared shells sit on the same layer and portal into the same target, so the
 * one opened second is stacked on top and takes the clicks, which is how the
 * product page's photo modal has always worked.
 *
 * THE COVER (backend docs/features/listing-covers.md): the event always has
 * one, its first photo or a cover made from its facts. The host can choose a
 * made cover over the photos; Save sends `coverStyle` only when that choice
 * changed, so an app that does not send the field yet never clears it.
 */
export function EventImagesDialog({
  open, onOpenChange, communityTag, event, onSaved, showToast,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  communityTag: string;
  /** The event as the manage page holds it: its photos, plus the facts its made cover is drawn from. */
  event: EventForCover & { gallery?: Array<{ url: string; type?: string | null; posterUrl?: string | null }> | null };
  onSaved: () => void;
  showToast: (msg: string) => void;
}) {
  // Cancel / Save / Saving… are the cover cropper's, already in every language.
  const tButtons = useEventT("eventsUi.manageUi.bannerCropModal");
  const tView = useEventT("eventsUi.manageUi.detailsView");
  const upload = useUploadEventImage(communityTag);
  const uploadVideo = useUploadEventVideo(communityTag);
  const updateEvent = useUpdateEvent();
  const rules = useEventImageRules(communityTag);
  const aspect = useEventImageAspect();
  const [images, setImages] = useState<EventImage[]>([]);
  const [coverStyle, setCoverStyle] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const storedStyle = event.coverStyle ?? null;

  // Fresh from the event each time it opens, so a cancelled edit is gone.
  useEffect(() => {
    if (!open) return;
    setImages([
      ...(event.bannerUrl ? [{ url: event.bannerUrl, key: imageKey() }] : []),
      ...(event.gallery ?? []).map((g) => {
        const video = g.type === "video" || isGalleryVideoUrl(g.url);
        return video ? { url: g.url, key: imageKey(), video: true, poster: g.posterUrl ?? posterFor(g.url) } : { url: g.url, key: imageKey() };
      }),
    ]);
    setCoverStyle(storedStyle);
  }, [open, event.bannerUrl, event.gallery, storedStyle]);

  const uploading = images.some((i) => i.uploading);

  async function save() {
    setSaving(true);
    try {
      // The cover is the first photo; a video is never the cover (an event of
      // videos only keeps no cover), and every other item is the gallery.
      const cover = images.find((i) => !i.video);
      await updateEvent(communityTag, event.id, {
        bannerUrl: cover?.url ?? null,
        // Only with an upload route: without one there is no gallery to write.
        ...(upload ? { media: images.filter((i) => i !== cover).map((i) => i.url) } : {}),
        ...(coverStyle !== storedStyle ? { coverStyle } : {}),
      });
      showToast(images.length || coverStyle ? tView("imageUpdated") : tView("imageRemoved"));
      onSaved();
      onOpenChange(false);
    } catch (e: any) {
      showToast(e?.message || tView("imageFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SharedModalShell
      icon={<Images />}
      open={open}
      onClose={() => { if (!saving) onOpenChange(false); }}
      title={tView("imageTitle")}
      width="w-full sm:w-[560px]"
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => onOpenChange(false)}
            className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}
          >
            {tButtons("cancel")}
          </button>
          <button type="button" disabled={saving || uploading || rules === undefined} onClick={() => { void save(); }}
            className={MODAL_BUTTON_PRIMARY} style={MODAL_BUTTON_PRIMARY_STYLE}>
            {saving ? tButtons("saving") : tButtons("save")}
          </button>
        </div>
      }
    >
      <EventImagesEditor
        images={images}
        onChange={setImages}
        rules={rules ?? null}
        upload={upload}
        uploadVideo={uploadVideo}
        disabled={saving || rules === undefined}
        aspect={aspect}
        allowStockPhotos
        cover={{ listing: coverFromEvent(event), style: coverStyle, onStyleChange: setCoverStyle }}
      />
    </SharedModalShell>
  );
}

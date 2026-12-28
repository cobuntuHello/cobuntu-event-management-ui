"use client";

import { useRef, useState } from "react";
import { MediaManager, type FramedPhoto, type ManagedMedia, type MediaCover } from "@cobuntu/management-ui-shared";
import { MAX_EVENT_IMAGES, eventImageAspectOf, type EventImageRules, type UploadEventImage } from "../lib/eventImages";
import type { UploadEventVideo } from "../lib/eventVideos";
import { useEventT } from "../i18n";

/**
 * AN EVENT'S IMAGES: the cover first, then a square gallery (backend
 * docs/features/event-gallery.md), on the shared MediaManager
 * (@cobuntu/management-ui-shared) that products and courses use too: one
 * wide drop area, an upload modal with drag and drop, each photo framed
 * square after the choice, then reorder by drag, re-frame, replace, make
 * cover or remove.
 *
 * What this wrapper adds is the event's side:
 *   - each framed photo is UPLOADED at once (`upload`, POST .../event-images),
 *     with the community's tick, and the hosted URL is what the save sends;
 *   - the community's image rules (eventImageRules) become the manager's:
 *     the notice, the tick, the size floor, refusing AI-labelled files;
 *   - WITHOUT `upload` (a host app that has not wired the route) it is the
 *     single inline cover it always was: one photo, kept as a data URL in
 *     `bannerUrl`, so no consumer breaks by upgrading;
 *   - the frame's shape (`aspect`, width / height): square unless the host
 *     app chose another (config.eventImageAspect; TEJÁ House frames 4:5);
 *   - with `uploadVideo`, a short VIDEO joins the gallery too, unframed: it
 *     shows as uploading at once and becomes its hosted address when Cobuntu
 *     has it (lib/eventVideos.ts). The cover stays a photo: a video moved to
 *     the front goes back behind the first photo, because the cover is the
 *     event's `bannerUrl`, shown wherever the event is.
 *   - with `cover`, the event always has a cover (backend
 *     docs/features/listing-covers.md): the first photo, or a cover made from
 *     its facts when there is no photo or the host chose one (`coverStyle`).
 *     "Change cover" opens the shared picker. A chosen made cover keeps every
 *     photo: the first still goes out as `bannerUrl`, and the event page shows
 *     it in the gallery. The caller owns the style and saves it.
 */

export interface EventImage {
  /** Hosted URL, or a data URL in single-cover mode or while uploading. */
  url: string;
  /** The uncropped original, kept in memory so a photo added now re-frames from it. */
  source?: string;
  uploading?: boolean;
  /** A gallery video (never the cover); `poster` is its first frame, when known. */
  video?: boolean;
  poster?: string | null;
  /** Stable React key. */
  key: string;
}

let nextKey = 0;
export const imageKey = () => `img-${++nextKey}`;

/** The cover is a photo: a video at the front moves behind the first photo. */
export function photoFirst<T extends { video?: boolean }>(list: T[]): T[] {
  if (!list[0]?.video) return list;
  const at = list.findIndex((i) => !i.video);
  if (at < 0) return list;
  return [list[at], ...list.slice(0, at), ...list.slice(at + 1)];
}

export function EventImagesEditor({
  images, onChange, rules, upload, uploadVideo, disabled, aspect, cover,
}: {
  images: EventImage[];
  onChange: (next: EventImage[]) => void;
  rules?: EventImageRules | null;
  upload?: UploadEventImage;
  /** Given (with `upload`): videos are accepted too. */
  uploadVideo?: UploadEventVideo;
  disabled?: boolean;
  /** The frame, width / height (0.8 = 4:5 portrait). Unset or invalid = 1, square. */
  aspect?: number;
  /** Kept for callers of 0.106; the shared manager has no stock photos. */
  allowStockPhotos?: boolean;
  /** The event's cover choice (see above). Absent: the first photo is the cover, as before. */
  cover?: MediaCover | null;
}) {
  const t = useEventT("eventsUi.manageUi.detailsView");
  const [videoError, setVideoError] = useState<string | null>(null);
  // The latest list, for a video's upload to write into when it lands: the
  // host re-renders with it after every change, and so does each change we make.
  const latest = useRef(images);
  latest.current = images;
  const emit = (next: EventImage[]) => { const ordered = photoFirst(next); latest.current = ordered; onChange(ordered); };

  const items: ManagedMedia[] = images.map((i) => ({ id: i.key, preview: i.url, type: i.video ? "video" : "image", source: i.source, uploading: i.uploading }));
  const byKey = new Map(images.map((i) => [i.key, i]));

  function addVideo(file: File, opts?: { confirmed: boolean }): ManagedMedia {
    const key = imageKey();
    const local = URL.createObjectURL(file);
    setVideoError(null);
    void (async () => {
      try {
        const up = await uploadVideo!(file, { confirmed: !!opts?.confirmed });
        emit(latest.current.map((i) => (i.key === key ? { key, url: up.url, video: true, poster: up.posterUrl } : i)));
      } catch (err) {
        emit(latest.current.filter((i) => i.key !== key));
        setVideoError(err instanceof Error && err.message ? err.message : t("videoFailed"));
      } finally {
        URL.revokeObjectURL(local);
      }
    })();
    return { id: key, preview: local, type: "video", uploading: true };
  }

  async function commit(photo: FramedPhoto): Promise<ManagedMedia> {
    if (!upload) return { id: imageKey(), preview: photo.dataUrl, type: "image", source: photo.source };
    const up = await upload(photo.dataUrl, { confirmed: photo.confirmed });
    return { id: imageKey(), preview: up.url, type: "image", source: photo.source };
  }

  const manager = (
    <MediaManager
      items={items}
      onChange={(next) => emit(next.map((m) => {
        const was = byKey.get(m.id);
        return m.type === "video"
          ? { key: m.id, url: m.preview, video: true, poster: was?.poster ?? null, uploading: m.uploading }
          : { key: m.id, url: m.preview, source: m.source, uploading: m.uploading };
      }))}
      aspect={eventImageAspectOf(aspect)}
      maxItems={upload ? MAX_EVENT_IMAGES : 1}
      commit={commit}
      rules={upload && rules ? rules : null}
      disabled={disabled}
      // The community's event card draws the cover at 4:3 (EventCard.tsx), so
      // the cropper shows that crop beside the frame. Only what is known is
      // previewed: the event page's hero is not listed here.
      previews={[{ label: t("previewCard"), aspect: 4 / 3 }]}
      cover={cover}
      {...(upload && uploadVideo ? { addVideo } : {})}
    />
  );
  // One tree whether or not there is an error, so the manager (and an open
  // upload window) is never remounted by it.
  return (
    <>
      {manager}
      {videoError ? <p role="alert" className="mt-2 text-[13px] text-red-600">{videoError}</p> : null}
    </>
  );
}

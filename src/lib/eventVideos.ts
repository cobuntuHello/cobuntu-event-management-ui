/**
 * VIDEOS IN AN EVENT'S GALLERY (backend docs/features/event-gallery.md
 * "Video"; first built on tejahouse.com as TJ-042, moved here so every app
 * has it).
 *
 * Cobuntu stores a gallery video at event-media/<uuid>.<mp4|mov|webm>, with
 * its first frame beside it as <uuid>.poster.jpg. The event read gives each
 * gallery item a `type` and a `posterUrl`; a bare address is known by its
 * name. The length, size and type limits and who may upload are Cobuntu's
 * (eventVideoSettings.ts) and are checked there, so nothing is repeated here.
 *
 * Adding one, in four steps:
 *   1. read what the browser can of the file: its length, its upright size
 *      and a frame a little way in (the poster). Nothing is uploaded yet;
 *   2. ask Cobuntu for an upload session, which checks the type, the size,
 *      the length and the rights tick before a byte moves;
 *   3. send the file straight to Cloud Storage in chunks (resumableUpload);
 *   4. finish with the poster: Cobuntu reads the file back, checks its real
 *      length and returns the address the save puts in the gallery.
 */
import { uploadResumable } from "./resumableUpload";

/** What the finish step answers: the gallery address and the poster beside it. */
export interface UploadedEventVideo {
  type: "video";
  url: string;
  posterUrl: string;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
}

/** Upload one picked video; `confirmed` is the community's rights tick. */
export type UploadEventVideo = (
  file: File,
  opts: { confirmed: boolean; onProgress?: (percent: number) => void; signal?: AbortSignal },
) => Promise<UploadedEventVideo>;

const GALLERY_VIDEO_URL = /\/event-media\/[0-9a-f-]{36}\.(mp4|mov|webm)$/i;

/** Is this gallery address one of Cobuntu's stored videos? */
export function isGalleryVideoUrl(url: string | null | undefined): boolean {
  return typeof url === "string" && GALLERY_VIDEO_URL.test(url);
}

/** The first frame stored beside a gallery video, or null for anything else. */
export function posterFor(url: string | null | undefined): string | null {
  return isGalleryVideoUrl(url) ? url!.replace(/\.(mp4|mov|webm)$/i, ".poster.jpg") : null;
}

const VIDEO_TYPE_BY_EXT: Record<string, string> = { mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", qt: "video/quicktime", webm: "video/webm" };

/** A picked file's video type, or null. Some browsers leave a .mov's type blank; its name decides then. */
export function videoTypeOf(file: { type: string; name: string }): string | null {
  if (file.type.startsWith("video/")) return file.type;
  if (file.type) return null;
  return VIDEO_TYPE_BY_EXT[file.name.split(".").pop()?.toLowerCase() ?? ""] ?? null;
}

type VideoFacts = { durationSeconds: number | null; width: number | null; height: number | null; poster: string };

/** The poster's longest edge: as wide as a page shows it. */
const POSTER_EDGE = 1280;
const WAIT_MS = 10_000;

function once(el: HTMLMediaElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { done(); reject(new Error("timeout")); }, WAIT_MS);
    const ok = () => { done(); resolve(); };
    const bad = () => { done(); reject(new Error("unreadable")); };
    const done = () => { clearTimeout(t); el.removeEventListener(event, ok); el.removeEventListener("error", bad); };
    el.addEventListener(event, ok, { once: true });
    el.addEventListener("error", bad, { once: true });
  });
}

function frameJpeg(source: CanvasImageSource | null, width: number, height: number): string {
  const scale = Math.min(1, POSTER_EDGE / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.fillStyle = "#0A0A0B";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (source) ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.82);
}

/**
 * Step 1. A browser that cannot decode the file (an iPhone's HEVC on some
 * desktops) still uploads it: the poster is then a dark frame and Cobuntu
 * reads the length from the file itself.
 */
export async function readVideoFile(file: File): Promise<VideoFacts> {
  const src = URL.createObjectURL(file);
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  v.src = src;
  let durationSeconds: number | null = null;
  let width: number | null = null;
  let height: number | null = null;
  try {
    await once(v, "loadedmetadata");
    width = v.videoWidth || null;
    height = v.videoHeight || null;
    if (v.duration === Infinity) {
      // A browser-recorded WebM learns its length only once read to the end.
      v.currentTime = Number.MAX_SAFE_INTEGER;
      await once(v, "seeked");
    }
    durationSeconds = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : null;
    // A little way in: the very first frame is often black.
    v.currentTime = Math.min(0.5, (durationSeconds ?? 1) / 2);
    await once(v, "seeked");
    return { durationSeconds, width, height, poster: frameJpeg(v, width ?? 720, height ?? 1280) };
  } catch {
    return { durationSeconds, width, height, poster: frameJpeg(null, width ?? 720, height ?? 1280) };
  } finally {
    URL.revokeObjectURL(src);
    v.removeAttribute("src");
    v.load();
  }
}

/** The two calls an upload makes; the config builds them from the client (app or partner routes). */
export interface EventVideoCalls {
  session(body: Record<string, unknown>): Promise<{ uploadUrl: string; objectPath: string }>;
  complete(body: Record<string, unknown>): Promise<UploadedEventVideo>;
}

/** Steps 1 to 4. */
export async function uploadEventVideoWith(calls: EventVideoCalls, ...[file, opts]: Parameters<UploadEventVideo>): Promise<UploadedEventVideo> {
  const facts = await readVideoFile(file);
  const session = await calls.session({
    originalName: file.name,
    contentType: videoTypeOf(file) ?? file.type,
    sizeBytes: file.size,
    durationSeconds: facts.durationSeconds,
    confirmed: opts.confirmed,
    // The session answers only this page's origin (Cloud Storage CORS).
    origin: window.location.origin,
  });
  await uploadResumable(session.uploadUrl, file, { onProgress: (p) => opts.onProgress?.(p.percent), signal: opts.signal });
  return calls.complete({
    objectPath: session.objectPath,
    poster: facts.poster,
    width: facts.width,
    height: facts.height,
    durationSeconds: facts.durationSeconds,
    confirmed: opts.confirmed,
  });
}

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import * as React from "react";

/*
 * A short video in an event's gallery, for every app (backend
 * docs/features/event-gallery.md "Video"; first built on tejahouse.com as
 * TJ-042). The shared photo manager is stubbed: its "add video" button hands
 * a file to the editor as the real one does, with the rights tick. The four
 * upload steps are stubbed too where a browser would read the file
 * (jsdom has no video decoding); the resumable upload is tested for real
 * against a fake Cloud Storage session.
 */

vi.mock("@cobuntu/management-ui-shared", async (orig) => {
  const real = await orig<Record<string, unknown>>();
  return {
    ...real,
    MediaManager: (p: any) => (
      <div data-testid="media" data-video={p.addVideo ? "yes" : "no"} data-types={p.items.map((i: any) => i.type).join(",")}>
        <button type="button" onClick={() => p.onChange([...p.items, p.addVideo(new File(["v"], "recap.mp4", { type: "video/mp4" }), { confirmed: true })])}>add video</button>
        <button type="button" onClick={() => p.onChange([p.items[1], p.items[0], ...p.items.slice(2)])}>swap first two</button>
      </div>
    ),
  };
});

const steps = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock("../lib/eventVideos", async (orig) => {
  const real = await orig<typeof import("../lib/eventVideos")>();
  return {
    ...real,
    // The real steps 2 and 4 (the client's calls); step 1 needs a browser that decodes video, step 3 is tested below.
    uploadEventVideoWith: async (calls: any, file: File, opts: { confirmed: boolean }) => {
      const s = await calls.session({ originalName: file.name, confirmed: opts.confirmed });
      steps.calls.push(`put ${s.uploadUrl}`);
      return calls.complete({ objectPath: s.objectPath, confirmed: opts.confirmed });
    },
  };
});

import { EventManagementConfigProvider } from "../config";
import { EventImagesDialog } from "../components/EventImagesDialog";
import { EventImagesEditor, photoFirst, type EventImage } from "../components/EventImagesEditor";
import { isGalleryVideoUrl, posterFor, videoTypeOf } from "../lib/eventVideos";
import { uploadResumable, UploadCancelled } from "../lib/resumableUpload";

// jsdom has no object URLs; the editor shows a picked video from one while it uploads.
Object.assign(URL, { createObjectURL: () => "blob:local", revokeObjectURL: () => {} });

const VIDEO = "https://storage.googleapis.com/b/event-media/0b7f6c1e-2a7c-4c39-9d0e-6a4b8b3f1c22.mp4";
const POSTER = VIDEO.replace(".mp4", ".poster.jpg");

beforeEach(() => { vi.unstubAllGlobals(); steps.calls = []; });

describe("what a gallery video is", () => {
  it("is known by Cobuntu's name for it, with its poster beside it", () => {
    expect(isGalleryVideoUrl(VIDEO)).toBe(true);
    expect(posterFor(VIDEO)).toBe(POSTER);
    expect(isGalleryVideoUrl("https://s/photo.jpg")).toBe(false);
    expect(posterFor("https://s/photo.jpg")).toBeNull();
  });

  it("a picked .mov with no type is still a video; a photo is not", () => {
    expect(videoTypeOf({ type: "", name: "night.MOV" })).toBe("video/quicktime");
    expect(videoTypeOf({ type: "video/webm", name: "x" })).toBe("video/webm");
    expect(videoTypeOf({ type: "image/jpeg", name: "x.mp4" })).toBeNull();
  });

  it("the cover stays a photo: a video at the front moves behind the first photo", () => {
    const v: { key: string; video?: boolean } = { key: "v", video: true };
    const a: { key: string; video?: boolean } = { key: "a" }, b: { key: string; video?: boolean } = { key: "b" };
    expect(photoFirst([v, a, b])).toEqual([a, v, b]);
    expect(photoFirst([a, v, b])).toEqual([a, v, b]);
    expect(photoFirst([v])).toEqual([v]);
  });
});

function EditorHarness({ uploadVideo, onChange }: { uploadVideo?: any; onChange?: (x: EventImage[]) => void }) {
  const [images, setImages] = React.useState<EventImage[]>([{ key: "c", url: "https://s/cover.jpg" }]);
  return (
    <EventManagementConfigProvider value={{ apiBaseUrl: "", authHeaders: () => ({}), stripeConnectUrl: () => "", navigate: () => {} } as any}>
      <EventImagesEditor
        images={images}
        onChange={(x) => { setImages(x); onChange?.(x); }}
        upload={vi.fn() as any}
        uploadVideo={uploadVideo}
      />
    </EventManagementConfigProvider>
  );
}

describe("EventImagesEditor with videos", () => {
  it("a video shows as uploading at once, then becomes its hosted address with its poster", async () => {
    let done!: (v: unknown) => void;
    const uploadVideo = vi.fn((_file: File, _opts: { confirmed: boolean }) => new Promise((r) => { done = r; }));
    const onChange = vi.fn();
    render(<EditorHarness uploadVideo={uploadVideo} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "add video" }));
    expect(screen.getByTestId("media").dataset.types).toBe("image,video");
    expect(onChange.mock.calls.at(-1)![0][1]).toMatchObject({ video: true, uploading: true });
    expect(uploadVideo.mock.calls[0][1]).toEqual({ confirmed: true });
    done({ type: "video", url: VIDEO, posterUrl: POSTER, width: 720, height: 1280, durationSeconds: 12 });
    await waitFor(() => expect(onChange.mock.calls.at(-1)![0][1]).toEqual({ key: expect.any(String), url: VIDEO, video: true, poster: POSTER }));
  });

  it("a refused video leaves the gallery as it was and says why", async () => {
    const uploadVideo = vi.fn(async () => { throw new Error("This video is 4 minutes long. Videos can be up to 60 seconds."); });
    const onChange = vi.fn();
    render(<EditorHarness uploadVideo={uploadVideo} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "add video" }));
    expect((await screen.findByRole("alert")).textContent).toBe("This video is 4 minutes long. Videos can be up to 60 seconds.");
    expect(onChange.mock.calls.at(-1)![0]).toEqual([{ key: "c", url: "https://s/cover.jpg" }]);
  });

  it("without a video upload the manager takes photos only", () => {
    render(<EditorHarness />);
    expect(screen.getByTestId("media").dataset.video).toBe("no");
  });
});

function setupDialog(extra: Record<string, unknown> = {}, gallery: Array<{ url: string; type?: string; posterUrl?: string }> = [{ url: VIDEO, type: "video", posterUrl: POSTER }]) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (String(url).endsWith("/event-image-rules")) return new Response(JSON.stringify({ rules: null }));
    if (String(url).endsWith("/upload-session")) return new Response(JSON.stringify({ uploadUrl: "https://storage.example/s", objectPath: "event-media/x.mp4" }), { status: 201 });
    if (String(url).endsWith("/upload-complete")) return new Response(JSON.stringify({ type: "video", url: VIDEO, posterUrl: POSTER }), { status: 201 });
    return new Response(JSON.stringify({ updatedEvents: [] }));
  }));
  const onSaved = vi.fn();
  render(
    <EventManagementConfigProvider
      value={{ apiBaseUrl: "http://api.test", authHeaders: () => ({}), stripeConnectUrl: () => "", navigate: () => {}, ...extra } as any}
    >
      <EventImagesDialog open onOpenChange={() => {}} communityTag="house" onSaved={onSaved} showToast={() => {}}
        event={{ id: "e1", bannerUrl: "https://s/cover.jpg", gallery }} />
    </EventManagementConfigProvider>,
  );
  return { calls, onSaved };
}

describe("EventImagesDialog with videos", () => {
  it("opens a saved video as a video, keeps the cover a photo, and saves the video in the gallery", async () => {
    const { calls, onSaved } = setupDialog();
    const save = await screen.findByRole("button", { name: "Save" });
    await waitFor(() => expect((save as HTMLButtonElement).disabled).toBe(false));
    expect(screen.getByTestId("media").dataset.types).toBe("image,video");
    expect(screen.getByTestId("media").dataset.video).toBe("yes");
    // Moving the video to the front does not make it the cover.
    fireEvent.click(screen.getByRole("button", { name: "swap first two" }));
    expect(screen.getByTestId("media").dataset.types).toBe("image,video");
    fireEvent.click(save);
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const put = calls.find((c) => c.init?.method === "PUT")!;
    expect(JSON.parse(String(put.init!.body))).toEqual({ bannerUrl: "https://s/cover.jpg", media: [VIDEO] });
  });

  it("a saved video without its type is still known by its name", async () => {
    setupDialog({}, [{ url: VIDEO }]);
    await screen.findByRole("button", { name: "Save" });
    expect(screen.getByTestId("media").dataset.types).toBe("image,video");
  });

  it("on the app, a new video goes through the community's video routes", async () => {
    const { calls } = setupDialog({}, []);
    await waitFor(() => expect(screen.getByTestId("media").dataset.video).toBe("yes"));
    fireEvent.click(screen.getByRole("button", { name: "add video" }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/upload-complete"))).toBe(true));
    const posts = calls.filter((c) => c.init?.method === "POST").map((c) => c.url);
    expect(posts).toEqual([
      "http://api.test/api/communities/house/event-videos/upload-session",
      "http://api.test/api/communities/house/event-videos/upload-complete",
    ]);
    expect(steps.calls).toEqual(["put https://storage.example/s"]);
    expect(JSON.parse(String(calls.find((c) => c.url.endsWith("/upload-session"))!.init!.body))).toMatchObject({ confirmed: true });
  });

  it("on a partner site, the same upload goes through the contract's me/event-videos", async () => {
    const { calls } = setupDialog({ api: { kind: "partner", base: () => "/api/cobuntu" }, uploadEventImage: vi.fn() }, []);
    await waitFor(() => expect(screen.getByTestId("media").dataset.video).toBe("yes"));
    fireEvent.click(screen.getByRole("button", { name: "add video" }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/upload-complete"))).toBe(true));
    expect(calls.filter((c) => c.init?.method === "POST").map((c) => c.url)).toEqual([
      "/api/cobuntu/me/event-videos/upload-session",
      "/api/cobuntu/me/event-videos/upload-complete",
    ]);
  });

  it("a host that turns videos off gets photos only", async () => {
    setupDialog({ uploadEventVideo: null });
    await screen.findByRole("button", { name: "Save" });
    expect(screen.getByTestId("media").dataset.video).toBe("no");
  });
});

/** A fake Cloud Storage resumable session over fetch. */
function fakeSession({ dropOnce = -1 } = {}) {
  const calls: string[] = [];
  let stored = 0;
  let dropped = false;
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: any) => {
    const range: string = init.headers["Content-Range"];
    calls.push(range);
    const total = Number(range.split("/")[1]);
    if (range.startsWith("bytes */")) return new Response(null, { status: 308, headers: stored ? { Range: `bytes=0-${stored - 1}` } : {} });
    const [from, to] = range.slice(6).split("/")[0].split("-").map(Number);
    if (from === dropOnce && !dropped) {
      // The bytes land, then the connection dies before the answer.
      dropped = true;
      stored = to + 1;
      throw new TypeError("Failed to fetch");
    }
    if (from !== stored) throw new Error("sent a range twice or skipped one");
    stored = to + 1;
    return new Response(null, { status: stored === total ? 200 : 308 });
  }));
  return calls;
}

describe("the upload to Cloud Storage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("travels in 8 MB chunks straight to the session, with progress", async () => {
    const calls = fakeSession();
    const seen: number[] = [];
    await uploadResumable("https://storage.example/session", new Blob([new Uint8Array(20 * 1024 * 1024)]), { onProgress: (p) => seen.push(Math.round(p.percent)) });
    expect(calls).toEqual(["bytes 0-8388607/20971520", "bytes 8388608-16777215/20971520", "bytes 16777216-20971519/20971520"]);
    expect(seen).toEqual([0, 40, 80, 100]);
  });

  it("after a dropped connection asks how far it got, and carries on from there", async () => {
    const calls = fakeSession({ dropOnce: 8 * 1024 * 1024 });
    await uploadResumable("https://storage.example/session", new Blob([new Uint8Array(20 * 1024 * 1024)]));
    expect(calls).toEqual([
      "bytes 0-8388607/20971520",
      "bytes 8388608-16777215/20971520",
      "bytes */20971520",
      "bytes 16777216-20971519/20971520",
    ]);
  });

  it("stopping it is a cancel, not a failure", async () => {
    fakeSession();
    const stop = new AbortController();
    stop.abort();
    await expect(uploadResumable("https://storage.example/session", new Blob([new Uint8Array(10)]), { signal: stop.signal })).rejects.toBeInstanceOf(UploadCancelled);
  });
});

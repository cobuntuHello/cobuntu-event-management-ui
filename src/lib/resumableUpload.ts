/**
 * Send a file straight to a Cloud Storage resumable session, in chunks, with
 * progress, picking up where it stopped when the connection drops.
 *
 * Why not through an API: a gallery video is up to 200 MB, and a partner
 * site's calls go through its own proxy (tejahouse.com's stops a request near
 * 4.5 MB). So Cobuntu opens the session (after checking who may upload what)
 * and the browser writes to the bucket itself (backend
 * docs/features/event-gallery.md "Video").
 *
 * Moved here from tejahouse.com (lib/resumableUpload.ts, TJ-042), which had
 * ported it from product-management-ui's lib/resumable-upload.ts (course
 * videos, T-221). The errors are plain English and reach the host as the
 * reason; the window falls back to its own translated line.
 */

/** 8 MiB. A Cloud Storage resumable chunk must be a multiple of 256 KiB. */
const CHUNK = 8 * 1024 * 1024;

/** How many times one chunk is retried before the upload is called off. */
const MAX_CHUNK_ATTEMPTS = 5;

export type UploadProgress = {
  /** Bytes Cloud Storage confirmed STORED, not bytes handed to the network. */
  sentBytes: number;
  totalBytes: number;
  percent: number;
};

export class UploadCancelled extends Error {
  constructor() {
    super("The upload was stopped.");
    this.name = "UploadCancelled";
  }
}

/** 0.5 s, 1 s, 2 s, 4 s, capped: long enough for a wifi handover. Gives up when cancelled. */
function backoff(attempt: number, signal?: AbortSignal): Promise<void> {
  const ms = Math.min(500 * 2 ** attempt, 8000);
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(t); reject(new UploadCancelled()); }, { once: true });
  });
}

/**
 * How many bytes the session already holds. After a dropped connection we do
 * not know whether the last chunk landed: an empty PUT with
 * `Content-Range: bytes * /<total>` answers 308 with how far it got, or
 * 200/201 when it is already complete.
 */
async function committedBytes(uploadUrl: string, totalBytes: number): Promise<number | "done"> {
  const res = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Range": `bytes */${totalBytes}` } });
  if (res.status === 200 || res.status === 201) return "done";
  if (res.status === 308) {
    const range = res.headers.get("Range");
    if (!range) return 0;
    const end = Number(range.split("-")[1]);
    return Number.isFinite(end) ? end + 1 : 0;
  }
  throw new Error(`Could not resume the upload (${res.status})`);
}

/**
 * Send `file` to an open resumable session. Returns when Cloud Storage has
 * the last byte; throws UploadCancelled when the caller aborts, and an Error
 * in plain words otherwise.
 */
export async function uploadResumable(
  uploadUrl: string,
  file: Blob,
  opts: { onProgress?: (p: UploadProgress) => void; signal?: AbortSignal } = {},
): Promise<void> {
  const total = file.size;
  const report = (sent: number) => opts.onProgress?.({ sentBytes: sent, totalBytes: total, percent: total ? (sent / total) * 100 : 0 });

  let offset = 0;
  report(0);
  // Counted across the whole upload and cleared only when the offset moves:
  // a connection that is down (rather than flaky) must end, not spin forever.
  let attempt = 0;

  while (offset < total) {
    if (opts.signal?.aborted) throw new UploadCancelled();
    const end = Math.min(offset + CHUNK, total);
    const chunk = file.slice(offset, end);

    for (;;) {
      try {
        const res = await fetch(uploadUrl, {
          method: "PUT",
          headers: { "Content-Range": `bytes ${offset}-${end - 1}/${total}` },
          body: chunk,
          signal: opts.signal,
        });
        if (res.status === 200 || res.status === 201) { report(total); return; }
        if (res.status === 308) { offset = end; attempt = 0; report(offset); break; }
        // The session's answer about the request itself (wrong length, expired):
        // sending it again cannot help.
        if (res.status >= 400 && res.status < 500) throw new Error(`The upload was refused (${res.status}). Add the video again.`);
        throw new Error(`Upload failed (${res.status})`);
      } catch (err) {
        if (opts.signal?.aborted) throw new UploadCancelled();
        if (err instanceof Error && /refused/.test(err.message)) throw err;
        attempt += 1;
        if (attempt >= MAX_CHUNK_ATTEMPTS) {
          throw new Error(`The connection kept dropping with ${Math.round((offset / total) * 100)}% uploaded. Try again on a steadier connection.`);
        }
        await backoff(attempt, opts.signal);
        // Ask where the session got to rather than assume the chunk failed: a
        // connection that dies AFTER the bytes were stored looks the same.
        let at: number | "done";
        try {
          at = await committedBytes(uploadUrl, total);
        } catch {
          continue; // still down: same offset, same budget
        }
        if (at === "done") { report(total); return; }
        if (at > offset) attempt = 0;
        offset = at;
        report(offset);
        break;
      }
    }
  }
}

"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, CameraOff, Clock, X } from "lucide-react";
import { useEventT } from "../create-wizard/i18n";
import { BRAND, PAGE_BG, TEXT, tone } from "../components/manageTable";
import { theme } from "../shared/theme";
import type { CheckInApi, ScanResult } from "./api";
import { timeOf } from "./checkInRules";

/**
 * The door's camera (T-516, mock board 09).
 *
 * Reads QR codes with the browser's BarcodeDetector where there is one
 * (Chrome, Android) and with jsQR everywhere else (Safari on iPhone has no
 * detector). jsQR loads only when the camera opens, so the manage page does
 * not carry it.
 *
 * A good scan checks the ticket in on the server and the camera is ready for
 * the next person 2 seconds later. Anything else (already in, refunded,
 * another night, not a ticket) stays on screen until "Scan next". A blocked
 * or missing camera says so and offers typing the code or the name list.
 */

type Camera = "starting" | "on" | "blocked" | "none";

/**
 * What the sheet shows: the server's answer, or FAILED when the request never
 * got one (no signal at the door). FAILED must not read as "Not a Cobuntu
 * ticket": that would turn away someone holding a good ticket.
 */
type Shown = ScanResult | { result: "FAILED" };

const SAME_CODE_MS = 4000;
const NEXT_AFTER_MS = 2000;

export function Scanner({
  api,
  onClose,
  onResult,
  onTickMore,
}: {
  api: CheckInApi;
  onClose: () => void;
  onResult: (r: ScanResult) => void;
  /** "Check in their guest too": ticks the buyer's other tickets from the list. */
  onTickMore: (attendanceIds: string[], label: string) => Promise<void> | void;
}) {
  const t = useEventT("eventsUi.manageUi.door");
  const video = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<Camera>("starting");
  const [result, setResult] = useState<Shown | null>(null);
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState("");
  const paused = useRef(false);
  const last = useRef<{ code: string; at: number } | null>(null);

  async function submit(code: string) {
    const now = Date.now();
    if (last.current && last.current.code === code && now - last.current.at < SAME_CODE_MS) return;
    last.current = { code, at: now };
    paused.current = true;
    setBusy(true);
    try {
      const r = await api.scan(code);
      setResult(r);
      onResult(r);
      if (r.result === "CHECKED_IN" && r.buyerToCome.length === 0) {
        setTimeout(() => { setResult((cur) => (cur === r ? null : cur)); paused.current = false; }, NEXT_AFTER_MS);
      }
    } catch {
      // The same code may be tried again straight away.
      last.current = null;
      setResult({ result: "FAILED" });
    } finally {
      setBusy(false);
    }
  }

  // The camera and the decode loop.
  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setCamera("none"); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      } catch (err: any) {
        setCamera(err?.name === "NotAllowedError" || err?.name === "SecurityError" ? "blocked" : "none");
        return;
      }
      if (stopped) { stream.getTracks().forEach((tr) => tr.stop()); return; }
      const v = video.current;
      if (!v) return;
      v.srcObject = stream;
      await v.play().catch(() => undefined);
      setCamera("on");

      const Detector = (window as any).BarcodeDetector;
      let detector: any = null;
      if (Detector) {
        try {
          const formats: string[] = await Detector.getSupportedFormats?.() ?? [];
          if (formats.includes("qr_code")) detector = new Detector({ formats: ["qr_code"] });
        } catch { detector = null; }
      }
      const jsQR = detector ? null : (await import("jsqr")).default;

      const loop = async () => {
        if (stopped) return;
        if (!paused.current && v.readyState >= 2 && v.videoWidth > 0) {
          let value: string | null = null;
          try {
            if (detector) {
              const found = await detector.detect(v);
              value = found?.[0]?.rawValue ?? null;
            } else if (jsQR && ctx) {
              // A smaller frame decodes faster and a ticket QR is large.
              const scale = Math.min(1, 640 / v.videoWidth);
              canvas.width = Math.round(v.videoWidth * scale);
              canvas.height = Math.round(v.videoHeight * scale);
              ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
              const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
              value = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data ?? null;
            }
          } catch { value = null; }
          if (value) void submit(value);
        }
        timer = setTimeout(() => void loop(), 180);
      };
      void loop();
    })();

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((tr) => tr.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const next = () => { setResult(null); paused.current = false; last.current = null; };

  return (
    <div /* not-a-window: the camera, black in every community */ className="fixed inset-0 z-[150] flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label={t("scanTitle")} data-testid="door-scanner">
      <div className="flex items-center justify-between px-4 pb-2 pt-[max(14px,env(safe-area-inset-top))]">
        <div className="text-[16px] font-semibold">{t("scanTitle")}</div>
        <button type="button" onClick={onClose} aria-label={t("scanByName")} className="flex h-11 w-11 items-center justify-center rounded-full" style={{ background: "rgba(255,255,255,.14)" }}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="relative flex-1 overflow-hidden">
        <video ref={video} playsInline muted className="absolute inset-0 h-full w-full object-cover" />
        {camera === "on" && (
          <>
            <div className="pointer-events-none absolute left-1/2 top-1/2 h-[min(64vw,300px)] w-[min(64vw,300px)] -translate-x-1/2 -translate-y-1/2 rounded-3xl border-2 border-white/80" aria-hidden="true" />
            <p className="absolute inset-x-0 bottom-6 px-6 text-center text-[14px] text-white/85">{t("scanHint")}</p>
          </>
        )}
        {(camera === "blocked" || camera === "none") && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-8 text-center" data-testid="door-camera-off">
            <CameraOff size={32} aria-hidden="true" />
            <div className="text-[17px] font-semibold">{t(camera === "blocked" ? "cameraBlocked" : "cameraNone")}</div>
            <p className="max-w-[320px] text-[14px] text-white/75">{t(camera === "blocked" ? "cameraBlockedBody" : "cameraNoneBody")}</p>
            <button type="button" onClick={onClose} className="mt-2 h-11 rounded-[10px] px-4 text-[14px] font-semibold" style={{ background: "rgba(255,255,255,.14)" }}>
              {t("scanByName")}
            </button>
          </div>
        )}
      </div>

      <form
        className="flex gap-2 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3"
        onSubmit={(e) => { e.preventDefault(); const c = typed.trim(); if (c) { last.current = null; void submit(c); setTyped(""); } }}
      >
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={t("scanCodePlaceholder")}
          aria-label={t("scanTypeCode")}
          autoCapitalize="characters"
          autoComplete="off"
          className="h-11 min-w-0 flex-1 rounded-[10px] bg-white/10 px-3 text-[15px] uppercase tracking-wider text-white outline-none placeholder:text-white/45"
        />
        <button type="submit" disabled={busy || !typed.trim()} className="h-11 shrink-0 rounded-[10px] px-4 text-[14px] font-semibold disabled:opacity-40" style={{ background: BRAND, color: theme.onBrand }}>
          {t("scanCheck")}
        </button>
      </form>

      {result && (
        <ResultSheet
          result={result}
          onNext={next}
          onTickMore={async (ids, label) => { await onTickMore(ids, label); next(); }}
        />
      )}
    </div>
  );
}

function ResultSheet({
  result: r,
  onNext,
  onTickMore,
}: {
  result: Shown;
  onNext: () => void;
  onTickMore: (ids: string[], label: string) => Promise<void>;
}) {
  const t = useEventT("eventsUi.manageUi.door");
  let icon: React.ReactNode = <AlertCircle size={22} aria-hidden="true" />;
  let title = "";
  let body: string | null = null;
  let good = false;
  let more: { ids: string[]; label: string } | null = null;

  switch (r.result) {
    case "CHECKED_IN":
      good = true;
      icon = <Check size={22} strokeWidth={3} aria-hidden="true" />;
      title = t("scanCheckedIn", { name: r.ticket.name });
      body = r.ticket.tierName;
      if (r.buyerToCome.length) {
        more = { ids: r.buyerToCome.map((x) => x.attendanceId), label: r.ticket.name };
      }
      break;
    case "ALREADY_IN": {
      icon = <Clock size={22} aria-hidden="true" />;
      title = `${t("scanAlreadyIn")}: ${r.ticket.name}`;
      const time = timeOf(r.checkedInAt);
      body = r.source === "LUMA"
        ? t("scanAlreadyInLuma", { time })
        : r.checkedInByName ? t("scanAlreadyInAt", { time, name: r.checkedInByName }) : t("scanAlreadyInAtNoName", { time });
      if (r.buyerToCome.length) more = { ids: r.buyerToCome.map((x) => x.attendanceId), label: r.ticket.name };
      break;
    }
    case "CANCELLED":
      title = `${t(r.refunded ? "scanRefunded" : "scanCancelled")}: ${r.ticket.name}`;
      body = t(r.refunded ? "scanRefundedBody" : "scanCancelledBody");
      break;
    case "PENDING":
      title = `${t("scanPending")}: ${r.ticket.name}`;
      body = t("scanPendingBody");
      break;
    case "OTHER_EVENT": {
      title = t("scanOtherEvent");
      const date = r.event.startDate
        ? new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" }).format(new Date(r.event.startDate))
        : "";
      body = t("scanOtherEventBody", { title: r.event.title, date });
      break;
    }
    case "FAILED":
      title = t("scanFailed");
      body = t("failed");
      break;
    default:
      title = t("scanNotFound");
      body = t("scanNotFoundBody");
  }

  return (
    <div className="absolute inset-x-0 bottom-0 z-[151] rounded-t-3xl px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-5" style={{ background: PAGE_BG, color: TEXT }} role="status" data-testid="door-scan-result" data-result={r.result}>
      <div className="flex items-start gap-3.5">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={good ? { background: TEXT, color: PAGE_BG } : { background: tone(6), color: TEXT }}>
          {icon}
        </span>
        <div className="min-w-0 pt-0.5">
          <div className="text-[18px] font-semibold leading-snug">{title}</div>
          {body && <div className="mt-1 text-[14px]" style={{ color: tone(60) }}>{body}</div>}
        </div>
      </div>
      <div className="mt-5 flex flex-wrap justify-end gap-2.5">
        {more && (
          <button type="button" onClick={() => void onTickMore(more!.ids, more!.label)} className="h-11 rounded-[10px] border px-4 text-[14px] font-semibold" style={{ borderColor: tone(14) }}>
            {more.ids.length > 1 ? t("scanGuestsToo", { count: more.ids.length }) : t("scanGuestToo")}
          </button>
        )}
        <button type="button" onClick={onNext} className="h-11 rounded-[10px] px-5 text-[14px] font-semibold" style={{ background: BRAND, color: theme.onBrand }}>
          {t("scanNext")}
        </button>
      </div>
    </div>
  );
}

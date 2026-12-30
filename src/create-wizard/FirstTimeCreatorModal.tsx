"use client";

import { useScrollLock } from "@cobuntu/management-ui-shared";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useWizardT } from "./i18n";
import { WizardLink } from "./navigation";
import { BookOpen } from "lucide-react";
import { ModalIconWell } from "../ui/modal-heading";

/**
 * "Before you host your first event in X": three things to know, shown once
 * per community per browser. Lifted from the community app
 * (components/marketplace/FirstTimeCreatorModal.tsx), event flavour, with the
 * links going through the host's renderer. Same storage key, so someone who
 * dismissed it in the app is not shown it again there.
 *
 * Renders in place (position: fixed), not through a portal, exactly as before.
 */
const STORAGE_PREFIX = "us-first-time-creator-seen";

function storageKey(communityTag: string, kind: "product" | "event") {
  return `${STORAGE_PREFIX}::${communityTag.toLowerCase()}::${kind}`;
}

const MODAL_MUTED = "color-mix(in srgb, var(--text-color) 62%, transparent)";

export function FirstTimeCreatorModal({
  communityTag,
  communityName,
  sellingGuideHref,
  fullGuideHref,
  kind = "event",
  withIcon = false,
}: {
  communityTag: string;
  communityName: string;
  sellingGuideHref: string;
  fullGuideHref: string;
  /** Lead the heading with an icon well (the v2 wizard's refined windows).
   *  Off for the classic flow, whose host apps keep its look as it is. */
  withIcon?: boolean;
  kind?: "product" | "event";
}) {
  const t = useWizardT("marketplaceUi.firstTimeCreatorModal");
  const [seen, setSeen] = useState<boolean | null>(null);
  /*
   * ON SCREEN, NOT MERELY MOUNTED (18 December 2026). A host app can mount
   * the wizard before it is shown: tejahouse.com keeps it in a display:none
   * area while the host picks a template and a date, so its autosave and
   * steps are ready. This window then mounts inside that hidden area, 0 by 0
   * pixels, and the T-450 lock below froze the page behind screens the host
   * WAS looking at: on a phone, the lower templates and the hours could not
   * be scrolled to. So the lock follows the window's own size: a ResizeObserver
   * reports 0x0 while an ancestor is display:none and the real size once it
   * shows. Without ResizeObserver (old browsers, jsdom) it counts as shown,
   * the behaviour before this.
   */
  const dialogRef = useRef<HTMLDivElement | null>(null);
  // starts hidden where it can be measured, so the lock never flashes on and off
  const [shown, setShown] = useState(() => typeof ResizeObserver === "undefined");
  useEffect(() => {
    const el = dialogRef.current;
    if (seen !== false || !el || typeof ResizeObserver === "undefined") return;
    const check = () => {
      const r = el.getBoundingClientRect();
      setShown(r.width > 0 && r.height > 0);
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [seen]);
  // T-450: the page behind does not scroll while this is open (iOS included).
  useScrollLock(seen === false && shown);

  useEffect(() => {
    try {
      const value = window.localStorage.getItem(storageKey(communityTag, kind));
      setSeen(value === "1");
    } catch {
      // Storage unavailable (private mode): do not nag on every visit.
      setSeen(true);
    }
  }, [communityTag, kind]);

  function dismiss() {
    try {
      window.localStorage.setItem(storageKey(communityTag, kind), "1");
    } catch { /* ignore */ }
    setSeen(true);
  }

  if (seen !== false) return null;

  return (
    <div data-window-dim=""
      ref={dialogRef}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.5)" }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ftc-modal-title"
    >
      <div data-window=""
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl p-6"
        style={{
          background: "var(--bg-color, #ffffff)",
          color: "var(--text-color)",
          borderRadius: "var(--card-radius, 16px)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {withIcon && <ModalIconWell className="mb-4"><BookOpen /></ModalIconWell>}
        <h2 id="ftc-modal-title" className="text-xl font-semibold mb-2" style={{ color: "var(--text-color)" }}>
          {t("heading", { kind, communityName })}
        </h2>
        <p className="text-sm mb-5 leading-relaxed" style={{ color: MODAL_MUTED }}>
          {t("subtitle")}
        </p>

        <ul className="space-y-4 mb-6">
          <Point title={t("point1Title")}>{t("point1Body", { kind })}</Point>
          <Point title={t("point2Title")}>
            {t.rich("point2Body", {
              communityName,
              link: (chunks: ReactNode) => (
                <WizardLink href={sellingGuideHref} className="underline underline-offset-2" style={{ color: "var(--text-color)" }}>
                  {chunks}
                </WizardLink>
              ),
            })}
          </Point>
          <Point title={t("point3Title")}>{t("point3Body", { communityName })}</Point>
        </ul>

        <div className="flex items-center justify-between gap-3">
          <WizardLink href={fullGuideHref} className="text-[13px] underline underline-offset-2" style={{ color: MODAL_MUTED }}>
            {t("readFullGuide")}
          </WizardLink>
          <button
            type="button"
            onClick={dismiss}
            className="px-5 py-2.5 text-[13px] font-medium cursor-pointer transition-opacity hover:opacity-90"
            style={{ borderRadius: "var(--button-radius, 8px)", background: "var(--primary-btn-bg, var(--brand-color))", color: "var(--primary-btn-text, #fff)" }}
          >
            {t("gotIt", { kind })}
          </button>
        </div>
      </div>
    </div>
  );
}

function Point({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden
        className="shrink-0 mt-0.5 w-5 h-5 rounded-full flex items-center justify-center"
        style={{ background: "color-mix(in srgb, var(--text-color) 88%, transparent)", color: "var(--bg-color, #ffffff)" }}
      >
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      </span>
      <div>
        <p className="text-sm font-semibold mb-0.5" style={{ color: "var(--text-color)" }}>{title}</p>
        <p className="text-[13px] leading-relaxed" style={{ color: MODAL_MUTED }}>{children}</p>
      </div>
    </li>
  );
}

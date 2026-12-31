"use client";

/**
 * An email as its reader gets it, inside a window: the "tell your attendees?"
 * step and "Open sign-up now".
 *
 * A frame, so the email's styles cannot reach the page and the page's cannot
 * reach the email. The sandbox allows no scripts, no pop-ups and no forms;
 * links do nothing.
 *
 * `allow-same-origin` is deliberate. Without it the browser runs the frame in
 * a process of its own, and when that process cannot start or dies the page is
 * not told: the host saw an empty box where the email should be. It is safe
 * because nothing in the frame can run (no `allow-scripts`), and it lets the
 * email be re-scaled in place instead of being loaded a second time.
 */

import * as React from "react";

/** The email's own width on a computer; narrower frames scale it down to fit. */
const EMAIL_WIDTH = 600;

// fixed-colour: behind the email, not the page; an inbox does not follow the community's theme.
const GROUND = "#f3f2ef";

const scaleFor = (width: number, designWidth: number) => (width > 0 ? Math.min(1, width / designWidth) : 1);

interface Props {
  title: string;
  html: string;
  /** The width the email is laid out for before it is scaled: a phone's, to show it as a phone does. */
  designWidth?: number;
  className?: string;
}

export function EmailPreviewFrame({ title, html, designWidth = EMAIL_WIDTH, className }: Props) {
  const boxRef = React.useRef<HTMLDivElement>(null);
  const frameRef = React.useRef<HTMLIFrameElement>(null);
  // Null until the box has been measured, so the email loads once, at its size.
  const [firstScale, setFirstScale] = React.useState<number | null>(null);

  // Scaled down to fit a frame narrower than the email (a phone), the way an
  // inbox preview is, rather than cropped.
  const fit = React.useCallback(() => {
    const scale = scaleFor(boxRef.current?.clientWidth ?? 0, designWidth);
    setFirstScale((s) => s ?? scale);
    const body = frameRef.current?.contentDocument?.body;
    if (body) body.style.setProperty("zoom", scale.toFixed(3));
  }, [designWidth]);

  React.useLayoutEffect(() => {
    fit();
    if (typeof ResizeObserver === "undefined" || !boxRef.current) return;
    const ro = new ResizeObserver(fit);
    ro.observe(boxRef.current);
    return () => ro.disconnect();
  }, [fit]);

  const doc = React.useMemo(
    () =>
      firstScale === null
        ? null
        : `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>html,body{margin:0;background:${GROUND}}body{zoom:${firstScale.toFixed(3)}}</style></head><body>${html}</body></html>`,
    [html, firstScale],
  );

  return (
    <div ref={boxRef} className={className}>
      {doc !== null && (
        <iframe ref={frameRef} title={title} sandbox="allow-same-origin" srcDoc={doc} onLoad={fit} className="block h-full w-full border-0" />
      )}
    </div>
  );
}

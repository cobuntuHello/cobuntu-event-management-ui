import * as React from "react";

/**
 * Brings a page in from the side it came from: forward pages slide in from the
 * right, going back slides the overview in from the left. Plays whenever
 * `pageKey` changes. Skipped for people who ask for less motion
 * and where the browser has no Web Animations (tests).
 */
export function Slide({ pageKey, from, children }: { pageKey: string; from: "left" | "right"; children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const first = React.useRef(true);

  React.useLayoutEffect(() => {
    // The very first paint of the tab is not a navigation.
    if (first.current) { first.current = false; return; }
    const el = ref.current;
    if (!el || typeof el.animate !== "function") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const dx = from === "right" ? 28 : -28;
    el.animate(
      [{ opacity: 0, transform: `translateX(${dx}px)` }, { opacity: 1, transform: "translateX(0)" }],
      { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
  }, [pageKey]);

  return <div ref={ref}>{children}</div>;
}

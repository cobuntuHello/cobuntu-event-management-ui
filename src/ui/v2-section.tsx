"use client";

import * as React from "react";

// useLayoutEffect in the browser (the hooks land before paint, so a host
// stylesheet keyed on them never flashes), useEffect on the server.
const useStampEffect = typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect;

/**
 * A section of the wizard's pricing step: a real heading, one line saying what
 * the section is for, and room above it. The small grey uppercase labels this
 * replaces read as captions, so a section's start was easy to miss and the
 * rows beneath looked like one long list.
 *
 * STABLE HOOKS. The rows inside are the shared package's V2Row / V2TicketRow /
 * V2ToggleRow / V2AddButton, which take no extra attributes. A host app that
 * restyles this step (tejahouse.com) needs selectors that survive a class
 * rename, so after each render the section marks its rows the same way the
 * classic form marks its own: data-emui="row" on a row, "row-icon" on its icon
 * bubble, "add" on the dashed add button. Attributes only: nothing reads them
 * here, so the look is unchanged. `rowTestId` names the rows that carry no
 * test id of their own (the ticket rows in the Tickets section).
 */
export function V2Section({ title, sub, first, rowTestId, children }: {
  title: string;
  sub?: string;
  first?: boolean;
  rowTestId?: string;
  children: React.ReactNode;
}) {
  const rowsRef = React.useRef<HTMLDivElement>(null);
  // No dependency list on purpose: a row added since the last render (a new
  // ticket) must be marked too, and the walk is a handful of nodes.
  useStampEffect(() => {
    const root = rowsRef.current;
    if (!root) return;
    root.querySelectorAll<HTMLElement>(".cw2-row").forEach((row) => {
      if (!row.dataset.emui) row.dataset.emui = "row";
      if (rowTestId && !row.hasAttribute("data-testid")) row.setAttribute("data-testid", rowTestId);
    });
    root.querySelectorAll<HTMLElement>(".cw2-bub").forEach((bub) => {
      if (!bub.dataset.emui) bub.dataset.emui = "row-icon";
    });
    root.querySelectorAll<HTMLElement>(".cw2-add").forEach((add) => {
      if (!add.dataset.emui) add.dataset.emui = "add";
    });
  });
  return (
    <section className={first ? "mt-7" : "mt-10"} data-testid={`v2-section-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`} data-emui="section">
      <h3 className="text-[15px] font-semibold leading-tight text-zinc-900">{title}</h3>
      {sub ? <p className="mt-1 text-[13px] leading-snug text-zinc-500">{sub}</p> : null}
      <div ref={rowsRef} className="cw2-rows mt-3.5 flex flex-col gap-2.5">{children}</div>
    </section>
  );
}

"use client";

import * as React from "react";
import { Download, Users } from "lucide-react";
import { ModalShell as SharedModalShell, V2WindowProvider, WizardMotionStyles } from "@cobuntu/management-ui-shared";
import { useEventT } from "../create-wizard/i18n";
import type { InterestEntry, SignupApi } from "./api";
import { formatOpensAt } from "./format";

/**
 * "See the list" (tickets soon): who asked to be told, newest first, and an
 * export. The list grows as the host scrolls; there is no paging.
 */
export function InterestListWindow({ api, timezone, onClose }: { api: SignupApi; timezone?: string | null; onClose: () => void }) {
  const t = useEventT("eventsUi.manageUi.signupOpens");
  const [data, setData] = React.useState<{ entries: InterestEntry[]; count: number } | "loading" | string>("loading");

  React.useEffect(() => {
    let cancelled = false;
    api.list()
      .then((d) => { if (!cancelled) setData({ entries: d.entries, count: d.count }); })
      .catch((e) => { if (!cancelled) setData(e instanceof Error ? e.message : String(e)); });
    return () => { cancelled = true; };
  }, [api]);

  const loaded = typeof data === "object" ? data : null;

  function exportCsv() {
    if (!loaded) return;
    const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const rows = [
      [t("csvEmail"), t("csvName"), t("csvJoined"), t("csvEmailed")],
      ...loaded.entries.map((e) => [e.email, e.name ?? "", e.joinedAt, e.notifiedAt ?? ""]),
    ];
    const blob = new Blob([rows.map((r) => r.map(cell).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "interest-list.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <V2WindowProvider>
    <WizardMotionStyles />
    <SharedModalShell onClose={onClose} width="w-full sm:w-[560px]" icon={<Users />} title={t("listTitle")}
      subtitle={loaded ? t("listSubtitle", { count: loaded.count }) : undefined} maxHeight="90vh" footer={
        loaded && loaded.entries.length > 0 ? (
          <div className="flex items-center justify-end">
            <button type="button" onClick={exportCsv} data-testid="interest-export"
              className="inline-flex h-11 items-center gap-1.5 rounded-[10px] bg-black/[.04] px-3.5 text-[14px] font-medium text-zinc-900 cursor-pointer hover:bg-black/[.07]">
              <Download className="h-4 w-4" aria-hidden />{t("exportCsv")}
            </button>
          </div>
        ) : undefined
      }>
      <div data-testid="interest-list-window" className="mt-3">
        {data === "loading" ? (
          <p className="py-6 text-center text-[14px] text-zinc-500">…</p>
        ) : typeof data === "string" ? (
          <p className="py-6 text-[14px] text-[color:var(--mg-danger,#b42318)]" role="alert">{data}</p>
        ) : data.entries.length === 0 ? (
          <p className="py-6 text-[14px] leading-relaxed text-zinc-500" data-testid="interest-empty">{t("listEmpty")}</p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {data.entries.map((e) => (
              <li key={e.email} className="flex min-h-[56px] items-center gap-3 py-2.5" data-testid="interest-row">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[14.5px] font-medium text-zinc-900">{e.name || e.email}</span>
                  {e.name && <span className="truncate text-[13px] text-zinc-500">{e.email}</span>}
                </span>
                <span className="shrink-0 text-right text-[12.5px] text-zinc-500">
                  {e.notifiedAt ? t("listEmailed", { date: formatOpensAt(e.notifiedAt, timezone) }) : t("listJoined", { date: formatOpensAt(e.joinedAt, timezone) })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </SharedModalShell>
    </V2WindowProvider>
  );
}

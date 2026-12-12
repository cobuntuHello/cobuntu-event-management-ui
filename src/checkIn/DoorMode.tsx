"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ScanLine, Search, X } from "lucide-react";
import { useEventT } from "../create-wizard/i18n";
import { useEventManagementConfig } from "../config";
import { BRAND, PAGE_BG, TEXT, tone } from "../components/manageTable";
import { theme } from "../shared/theme";
import { checkInApi, CheckInApiError, type CheckInApi } from "./api";
import {
  buyerKeyOfRows, groupByBuyer, isIn, liveTickets, matchesSearch, type CheckIn, type DoorGroup,
} from "./checkInRules";
import { Scanner } from "./Scanner";

/**
 * Door mode (T-516, mock board 08): the phone at the door.
 *
 * Opens on who is still TO COME, so the list shrinks as people arrive. One
 * row per buyer: one tap checks in all of their tickets that are not in yet;
 * tapping the name opens the tickets to tick one by one. Every tick lands at
 * once (no confirm window) and can be undone from the toast. Scan opens the
 * camera (board 09) over the same list.
 *
 * The rows are the event's attendee rows (normalizeAttendees, with checkIn);
 * a tick is shown straight away and sent; a failed send puts it back.
 */

type Row = {
  id: string;
  name: string;
  email?: string | null;
  type?: string;
  user?: { id?: string | null; name?: string | null } | null;
  companion?: boolean;
  purchaserUserId?: string | null;
  purchaserEmail?: string | null;
  tier?: { name?: string | null } | null;
  status?: string;
  checkIn?: CheckIn | null;
};

type Tab = "toCome" | "in" | "all";

export function DoorMode({
  event,
  communityTag,
  startWith = "list",
  onClose,
  api: apiOverride,
}: {
  event: any;
  communityTag: string;
  /** "scan" opens the camera straight away (the Overview's Scan tickets). */
  startWith?: "list" | "scan";
  /** Called with whether anything changed, so the page can refresh its counts. */
  onClose: (changed: boolean) => void;
  api?: CheckInApi;
}) {
  const t = useEventT("eventsUi.manageUi.door");
  const config = useEventManagementConfig();
  const api = useMemo(
    () => apiOverride ?? checkInApi({ apiBaseUrl: config.apiBaseUrl, authHeaders: config.authHeaders, communityTag, eventId: event.id }),
    [apiOverride, config.apiBaseUrl, config.authHeaders, communityTag, event.id],
  );

  // Local truth for check-ins: starts from the event's rows, then every tick,
  // undo and scan answer lands here first.
  const [overrides, setOverrides] = useState<Map<string, CheckIn | null>>(new Map());
  const [tab, setTab] = useState<Tab>("toCome");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; undoIds?: string[]; key: number } | null>(null);
  const [scanning, setScanning] = useState(startWith === "scan");
  const changed = useRef(false);

  const rows: Row[] = useMemo(() => {
    const live = liveTickets<Row>(event?.attendees || []);
    return live.map((a) => (overrides.has(a.id) ? { ...a, checkIn: overrides.get(a.id) ?? null } : a));
  }, [event?.attendees, overrides]);

  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const groups = useMemo(() => groupByBuyer(rows, buyerKeyOfRows(rows)), [rows]);
  const leadName = (g: DoorGroup<Row>) => g.lead.name;
  const total = rows.length;
  const inCount = rows.filter(isIn).length;

  const shown = groups.filter((g) => {
    if (tab === "toCome" && g.inCount === g.tickets.length) return false;
    if (tab === "in" && g.inCount === 0) return false;
    return g.tickets.some((r) => matchesSearch(r, q));
  });

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast((cur) => (cur?.key === toast.key ? null : cur)), 6000);
    return () => clearTimeout(id);
  }, [toast]);

  // Esc closes (the camera first, when it is open).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (scanning) setScanning(false); else onClose(changed.current);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [scanning, onClose]);

  const setLocal = (ids: string[], value: CheckIn | null) =>
    setOverrides((prev) => {
      const next = new Map(prev);
      for (const id of ids) next.set(id, value);
      return next;
    });

  const fail = () => setToast({ text: t("failed"), key: Date.now() });

  async function tick(ids: string[], label: string) {
    const todo = ids.filter((id) => !isIn(byId.get(id) ?? { checkIn: null }));
    if (todo.length === 0) return;
    const before = new Map(todo.map((id) => [id, byId.get(id)?.checkIn ?? null]));
    setLocal(todo, { at: new Date().toISOString(), by: null, source: "LIST", late: false });
    setToast({
      text: todo.length > 1 ? t("tickedToastMany", { name: label, count: todo.length }) : t("tickedToast", { name: label }),
      undoIds: todo,
      key: Date.now(),
    });
    try {
      await api.checkIn(todo);
      changed.current = true;
    } catch {
      setOverrides((prev) => {
        const next = new Map(prev);
        for (const [id, v] of before) next.set(id, v);
        return next;
      });
      fail();
    }
  }

  async function undo(ids: string[], label: string) {
    const before = new Map(ids.map((id) => [id, byId.get(id)?.checkIn ?? null]));
    setLocal(ids, null);
    setToast({ text: t("undoneToast", { name: label }), key: Date.now() });
    try {
      await api.undo(ids);
      changed.current = true;
    } catch {
      setOverrides((prev) => {
        const next = new Map(prev);
        for (const [id, v] of before) next.set(id, v);
        return next;
      });
      fail();
    }
  }

  const sub = (r: Row, g: DoorGroup<Row>) => {
    if (r.companion && r !== g.lead) return null;
    const parts: string[] = [];
    if (g.tickets.length > 1) parts.push(t("ticketsCount", { count: g.tickets.length }));
    else if (r.tier?.name) parts.push(r.tier.name);
    if (r.companion) parts.push(t("guestOf", { name: r.purchaserEmail || "" }));
    return parts.join(" · ");
  };

  const ui = (
    <div className="fixed inset-0 z-[140] flex flex-col" style={{ background: PAGE_BG, color: TEXT }} role="dialog" aria-modal="true" aria-label={t("cardTitle")} data-testid="door-mode">
      <div className="mx-auto flex w-full max-w-[640px] flex-1 flex-col overflow-hidden">
        <header className="px-4 pb-3 pt-[max(16px,env(safe-area-inset-top))] sm:px-5" style={{ borderBottom: `1px solid ${tone(6)}` }}>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 truncate text-[12.5px]" style={{ color: tone(55) }}>{event?.name || event?.title}</div>
            <button type="button" onClick={() => onClose(changed.current)} aria-label={t("doorClose")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ background: tone(5) }}>
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <div className="mt-1 text-[28px] font-semibold leading-tight tabular-nums" data-testid="door-count">
            {t("doorCount", { in: inCount, total })}
          </div>
          <div className="mt-2.5 h-1 overflow-hidden rounded-full" style={{ background: tone(6) }} aria-hidden="true">
            <i className="block h-full rounded-full" style={{ width: total ? `${(inCount / total) * 100}%` : 0, background: TEXT }} />
          </div>
          <div className="mt-3.5 flex gap-2">
            <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-[10px] border px-3" style={{ borderColor: tone(14), color: tone(55) }}>
              <Search size={16} aria-hidden="true" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("doorSearch")} aria-label={t("doorSearch")} className="w-full min-w-0 bg-transparent text-[15px] outline-none" style={{ color: TEXT }} />
            </label>
            <button type="button" onClick={() => setScanning(true)} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-[10px] px-4 text-[14px] font-semibold" style={{ background: BRAND, color: theme.onBrand }}>
              <ScanLine size={17} aria-hidden="true" />{t("scanTickets")}
            </button>
          </div>
          <div className="mt-3 flex rounded-[11px] p-[3px]" style={{ background: tone(5) }} role="tablist">
            {(["toCome", "in", "all"] as Tab[]).map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className="h-10 flex-1 rounded-lg text-[13.5px]"
                style={tab === k ? { background: PAGE_BG, fontWeight: 600, boxShadow: "0 1px 2px rgba(0,0,0,.08)" } : { color: tone(65) }}
              >
                {t(k === "toCome" ? "tabToCome" : k === "in" ? "tabIn" : "tabAll")}
              </button>
            ))}
          </div>
        </header>

        <ul className="flex-1 overflow-y-auto overscroll-contain pb-24" data-testid="door-list">
          {shown.length === 0 && (
            <li className="px-5 py-10 text-center text-[14px]" style={{ color: tone(55) }}>
              {q.trim() ? t("emptySearch", { q: q.trim() }) : tab === "toCome" ? t("emptyToCome") : t("emptyIn")}
            </li>
          )}
          {shown.map((g) => {
            const left = g.tickets.filter((r) => !isIn(r)).map((r) => r.id);
            const allIn = left.length === 0;
            const expanded = open === g.key;
            return (
              <li key={g.key} data-testid="door-row" style={{ borderTop: `1px solid ${tone(6)}` }}>
                <div className="flex min-h-16 items-center gap-3 px-4 py-2.5 sm:px-5">
                  <button type="button" onClick={() => setOpen(expanded ? null : g.key)} aria-expanded={expanded} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold" style={allIn ? { background: TEXT, color: PAGE_BG } : { background: tone(9), color: tone(70) }} aria-hidden="true">
                      {allIn ? <Check size={16} strokeWidth={3} /> : initials(leadName(g))}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-semibold">{leadName(g)}</span>
                      {sub(g.lead, g) && <span className="mt-0.5 block truncate text-[12.5px]" style={{ color: tone(55) }}>{sub(g.lead, g)}</span>}
                    </span>
                  </button>
                  {allIn ? (
                    <button type="button" onClick={() => setOpen(expanded ? null : g.key)} className="inline-flex h-11 min-w-[72px] shrink-0 items-center justify-center gap-1.5 rounded-[10px] px-3 text-[13.5px] font-medium" style={{ background: tone(5), color: tone(75) }}>
                      <Check size={15} aria-hidden="true" />{t("inLabel")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-testid="door-tick"
                      onClick={() => void tick(left, leadName(g))}
                      className="inline-flex h-11 min-w-[72px] shrink-0 items-center justify-center gap-1.5 rounded-[10px] border px-3 text-[13.5px] font-semibold"
                      style={{ borderColor: tone(14), background: PAGE_BG }}
                    >
                      <Check size={15} strokeWidth={2.4} aria-hidden="true" />
                      {left.length > 1 ? t("tickInMany", { count: left.length }) : t("tickInOne")}
                    </button>
                  )}
                </div>
                {expanded && (
                  <ul style={{ background: tone(2) }}>
                    {g.tickets.map((r) => (
                      <li key={r.id} className="flex min-h-14 items-center gap-3 py-2 pl-16 pr-4 sm:pr-5" style={{ borderTop: `1px solid ${tone(5)}` }}>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px]">{r.name}</span>
                          {r.tier?.name && <span className="block truncate text-[12.5px]" style={{ color: tone(55) }}>{r.tier.name}</span>}
                        </span>
                        <button
                          type="button"
                          data-testid="door-ticket-tick"
                          aria-pressed={isIn(r)}
                          aria-label={isIn(r) ? t("undo") : t("checkIn")}
                          onClick={() => void (isIn(r) ? undo([r.id], r.name) : tick([r.id], r.name))}
                          className="flex h-11 w-11 shrink-0 items-center justify-center"
                        >
                          <span className="flex h-6 w-6 items-center justify-center rounded-full" style={isIn(r) ? { background: TEXT, color: PAGE_BG } : { border: `1.5px solid ${tone(40)}` }}>
                            {isIn(r) && <Check size={14} strokeWidth={3} aria-hidden="true" />}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {toast && (
        <div className="fixed inset-x-3.5 bottom-[max(16px,env(safe-area-inset-bottom))] z-[141] mx-auto flex max-w-[612px] items-center gap-3 rounded-2xl py-3 pl-4 pr-3 text-[14px] text-white shadow-lg" style={{ background: "#18181b" }} role="status" data-testid="door-toast">
          <span className="min-w-0 flex-1">{toast.text}</span>
          {toast.undoIds && (
            <button type="button" onClick={() => { const ids = toast.undoIds!; setToast(null); void undo(ids, ids.map((id) => byId.get(id)?.name).filter(Boolean)[0] as string); }} className="h-11 shrink-0 rounded-lg px-3 text-[13.5px] font-semibold" style={{ background: "rgba(255,255,255,.14)" }}>
              {t("undo")}
            </button>
          )}
        </div>
      )}

      {scanning && (
        <Scanner
          api={api}
          onClose={() => setScanning(false)}
          onResult={(r) => {
            if (r.result === "CHECKED_IN") {
              setLocal([r.ticket.attendanceId], { at: r.checkedInAt, by: null, source: "SCAN", late: false });
              changed.current = true;
            }
          }}
          onTickMore={(ids, label) => tick(ids, label)}
        />
      )}
    </div>
  );

  return typeof document === "undefined" ? null : createPortal(ui, document.body);
}

function initials(name: string): string {
  const parts = (name || "").replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

export { CheckInApiError };

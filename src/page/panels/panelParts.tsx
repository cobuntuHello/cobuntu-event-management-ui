"use client";

import * as React from "react";

/**
 * What the four exported manage panels (Overview, Ledger, Affiliates, Reviews)
 * share: the read-with-retry state, the loading skeleton, the failed card, and
 * a translator that falls back to English.
 *
 * Why the panels live in this package at all: the Cobuntu community app mounts
 * these tabs from its own slot files, and a partner site (tejahouse.com) had to
 * pass copies of them as slots. A copy drifts from the app with every release;
 * these are the app's own panels, fetching through the event manage client so
 * the same code reaches the app's routes or the partner contract.
 */

/** A translator: next-intl's `useTranslations(...)`, or anything shaped like it. */
export type PanelT = (key: string, vars?: Record<string, string | number>) => string;

function fill(raw: string, vars?: Record<string, string | number>): string {
  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (m, name: string) => (vars[name] === undefined ? m : String(vars[name])));
}

/**
 * The host's translator, falling back to `english` (then `next`) for a key it
 * does not carry. next-intl answers a missing message with the key, often
 * namespaced ("misc.listingDetail.ledgerFailed"), so both shapes read as
 * missing: the reader sees English, never a key.
 */
export function panelTranslator(hostT: PanelT | undefined, english: Record<string, string>, next?: PanelT): PanelT {
  const fallback: PanelT = (key, vars) => {
    const raw = english[key];
    if (raw !== undefined) return fill(raw, vars);
    return next ? next(key, vars) : key;
  };
  if (!hostT) return fallback;
  return (key, vars) => {
    const r = hostT(key, vars);
    return r === key || r.endsWith(`.${key}`) ? fallback(key, vars) : r;
  };
}

/**
 * One read, with the state a panel needs: nothing yet (skeleton), failed (with
 * a retry), or the data. `load` re-reads, which every write calls afterwards
 * rather than guessing the server's answer. `status` is the last HTTP status,
 * so a panel can tell "not allowed" (403) from "did not load".
 *
 * `key` names what is read (the event id): the read and parse functions are
 * held in a ref, so a host that writes them inline does not refetch forever.
 */
export function usePanelRead<T>(
  key: string,
  read: () => Promise<Response>,
  pick: (body: unknown) => T,
  enabled = true,
) {
  const ref = React.useRef({ read, pick });
  ref.current = { read, pick };
  const [data, setData] = React.useState<T | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [status, setStatus] = React.useState<number | null>(null);

  const load = React.useCallback(async () => {
    setFailed(false);
    try {
      const res = await ref.current.read();
      setStatus(res.status);
      if (!res.ok) { setFailed(true); return; }
      setData(ref.current.pick(await res.json()));
    } catch {
      setFailed(true);
    }
    // `key` is what a new read depends on; the functions are read through the ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  React.useEffect(() => { if (enabled) void load(); }, [load, enabled]);

  return { data, setData, failed, status, load };
}

/**
 * The loading shape. Never zeroes or an empty list before the data lands:
 * "nothing has sold" or "no affiliates yet" for half a second is a lie, and
 * the most discouraging thing these tabs can say.
 */
export function PanelSkeleton({ tall = 180 }: { tall?: 180 | 220 }) {
  return (
    <div className="space-y-3" aria-busy="true" data-testid="panel-skeleton">
      <div className="h-6 w-48 animate-pulse rounded bg-zinc-100" />
      <div className={`${tall === 220 ? "h-[220px]" : "h-[180px]"} animate-pulse rounded-xl bg-zinc-100`} />
    </div>
  );
}

/** A failed read is not "nothing here": it says it failed, with a retry. */
export function PanelFailed({ message, retry, onRetry }: { message: string; retry: string; onRetry: () => void }) {
  return (
    <div className="rounded-xl border border-zinc-200 p-8 text-center" data-emui="card" data-testid="panel-failed">
      <p className="text-[14px] font-medium text-zinc-900">{message}</p>
      <button
        type="button"
        data-variant="quiet"
        onClick={onRetry}
        className="mt-3 cursor-pointer rounded-[var(--button-radius,0.5rem)] bg-zinc-100 px-3.5 py-2 text-[13px] font-semibold text-zinc-700"
      >
        {retry}
      </button>
    </div>
  );
}

/** A one-line status under a panel's header (a copied link, a refused save). */
export function PanelNotice({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" data-testid="panel-notice" className="break-all rounded-lg bg-zinc-100 px-3 py-2 text-[12.5px] text-zinc-700">
      {children}
    </p>
  );
}

/** The server's own words from a refused write, when it gave any. */
export async function errorOf(res: Response): Promise<{ error?: string; code?: string }> {
  const body = (await res.json().catch(() => null)) as { error?: unknown; code?: unknown } | null;
  return {
    error: typeof body?.error === "string" ? body.error : undefined,
    code: typeof body?.code === "string" ? body.code : undefined,
  };
}

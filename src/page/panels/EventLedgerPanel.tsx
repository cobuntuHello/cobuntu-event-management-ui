"use client";

import * as React from "react";
import { ManageLedger, defaultTranslate, type ItemLedger, type LedgerMovement } from "@cobuntu/management-ui-shared";
import { useEventManageClient } from "../../config";
import { PanelFailed, PanelSkeleton, panelTranslator, usePanelRead, type PanelT } from "./panelParts";

const EN: Record<string, string> = {
  ledgerFailed: "These movements did not load",
  ledgerRetry: "Try again",
};

/**
 * Where a sale's invoice (or, with `refundId`, a refund's credit note) opens.
 * Null for one the host cannot show.
 */
export type ReceiptHref = (saleId: string, refundId?: string) => string | null | undefined;

export interface EventLedgerPanelProps {
  communityTag: string;
  eventId: string;
  /** Keyed like the app's `misc.listingDetail` messages (ledgerFeeCobuntu, ...). Missing keys read English. */
  t?: PanelT;
  locale?: string;
  /** Platform and Stripe fees as one line in a movement's breakdown, under `ledgerFeeCobuntu`. */
  mergeProcessingFees?: boolean;
  /**
   * The documents' links. The ledger read carries Cobuntu's own URLs
   * (api.cobuntu.com), which a partner site's reader cannot open; null or
   * absent hides "View invoice" and "View credit note".
   */
  receiptHref?: ReceiptHref | null;
  /** The community column. Default: only when some movement paid a community. */
  showCommunity?: boolean;
}

/**
 * The movement with its document links re-pointed through `receiptHref`, or
 * dropped without one. Only a movement that HAS a document gets a link: the
 * server's URL is the signal that one was issued.
 */
export function withReceipts(m: LedgerMovement, receiptHref: ReceiptHref | null | undefined): LedgerMovement {
  if (!m.invoiceUrl && !m.creditNoteUrl) return m;
  const saleId = (m.kind === "sale" ? m.key : m.saleKey ?? "").replace(/^sale:/, "");
  const refundId = m.kind === "refund" ? m.key.replace(/^refund:/, "") : "";
  return {
    ...m,
    invoiceUrl: m.invoiceUrl && receiptHref && saleId ? receiptHref(saleId) ?? null : null,
    creditNoteUrl: m.creditNoteUrl && receiptHref && saleId && refundId ? receiptHref(saleId, refundId) ?? null : null,
  };
}

/**
 * The manage page's Ledger tab (TEJÁ's "Money"), fetched and rendered: the
 * community app's LedgerSlot, exported so a partner site mounts the same
 * panel. Read-only: no owner refund here, as in the app's slot.
 */
export function EventLedgerPanel({
  communityTag, eventId, t, locale, mergeProcessingFees = false, receiptHref = null, showCommunity,
}: EventLedgerPanelProps) {
  const client = useEventManageClient();
  const tt = React.useMemo(() => panelTranslator(t, EN), [t]);
  // ManageLedger has no English of its own: the shared listing copy backs it.
  const ledgerT = React.useMemo(() => panelTranslator(t, {}, defaultTranslate as PanelT), [t]);
  const { data: ledger, failed, load } = usePanelRead<ItemLedger>(
    `${communityTag}/${eventId}`,
    () => client.fetch("event.ledger", { communityTag, eventId }, { cache: "no-store" }),
    (b) => b as ItemLedger,
  );
  const shown = React.useMemo(
    () => (ledger ? { ...ledger, movements: (ledger.movements ?? []).map((m) => withReceipts(m, receiptHref)) } : null),
    [ledger, receiptHref],
  );

  if (!shown && !failed) return <PanelSkeleton tall={220} />;
  if (!shown) return <PanelFailed message={tt("ledgerFailed")} retry={tt("ledgerRetry")} onRetry={() => void load()} />;

  return (
    <div data-panel="ledger">
      <ManageLedger
        ledger={shown}
        locale={locale}
        /*
         * The community column is dropped where nothing was ever brokered: a
         * column of zeroes invites the reading that a community took something.
         */
        showCommunity={showCommunity ?? shown.movements.some((m) => m.communityCut > 0)}
        mergeProcessingFees={mergeProcessingFees}
        t={ledgerT}
      />
    </div>
  );
}

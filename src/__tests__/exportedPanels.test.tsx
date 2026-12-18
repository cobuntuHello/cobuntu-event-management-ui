/**
 * The exported manage panels (0.200.0): the community app's own Overview,
 * Ledger, Affiliates and Reviews tabs, which a partner site passes as slots
 * instead of keeping copies.
 *
 * What they must keep: a skeleton while loading and a failed card with a retry
 * (never zeroes or an empty list), the host's words reaching the shared parts,
 * fees on one line when asked, no Cobuntu link the host did not give, and the
 * read-only cases (a carrying community's team) the server decides.
 */
import { describe, it, expect, vi } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { defaultTranslate, type OverviewStats } from "@cobuntu/management-ui-shared";
import { renderWithConfig } from "./test-utils";
import {
  EventOverviewPanel,
  EventLedgerPanel,
  EventReferralsPanel,
  EventReviewsPanel,
  withReceipts,
} from "../index";

const partner = { api: { kind: "partner" as const, base: () => "/api/cobuntu" }, apiBaseUrl: "" };
const M = "/api/cobuntu/me/events/e1/manage";
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** A fetch that answers each call from the queue, in order; the calls are kept. */
function queue(...answers: Array<Response | (() => Promise<Response>)>) {
  const fn = vi.fn(async (_url: string, _init?: RequestInit) => {
    const next = answers.shift();
    if (!next) throw new Error("no more answers");
    return typeof next === "function" ? next() : next;
  });
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}
const never = () => new Promise<Response>(() => {});
const noCobuntuLinks = () =>
  expect([...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")).filter((h) => /cobuntu\.com/.test(h ?? ""))).toEqual([]);

// ── Overview ──────────────────────────────────────────────────────────────

const breakdown = { vat: 0, stripe: 140, cobuntu: 142, community: 284, net: 2274 };
const stats = {
  kind: "event",
  viewerRole: "community-leader",
  ownership: "community",
  owner: { kind: "community", name: "TEJÁ House", imageUrl: null, communityId: "c-teja" },
  destination: { scope: "community", connected: false, payoutsEnabled: false, bankBrand: null, last4: null, country: "PT", currency: "eur" },
  money: { net: 2274, gross: 2840, held: 2274, due: 0, paid: 0, nextPayoutAt: null, currency: "EUR", breakdown },
  sold: 4,
  views: { total: 40, unattributed: 0 },
  weekly: [],
  daily: [],
  listings: [],
  everPublished: true,
} as unknown as OverviewStats;
const line = (key: string) => document.querySelector(`[data-line="${key}"]`) as HTMLElement | null;

describe("EventOverviewPanel", () => {
  it("shows a skeleton, never zeroes, while the read is in flight", () => {
    queue(never);
    renderWithConfig(<EventOverviewPanel communityTag="teja" eventId="e1" />, { config: partner });
    expect(screen.getByTestId("panel-skeleton")).toHaveAttribute("aria-busy", "true");
  });

  it("says a failed read failed, and the retry reads again through the partner contract", async () => {
    const f = queue(json({ error: "x" }, 500), json(stats));
    renderWithConfig(<EventOverviewPanel communityTag="teja" eventId="e1" />, { config: partner });
    const failedCard = await screen.findByTestId("panel-failed");
    expect(failedCard).toHaveAttribute("data-emui", "card");
    expect(screen.getByText("These numbers did not load")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(line("net")).not.toBeNull());
    expect(f.mock.calls.map((c) => c[0])).toEqual([`${M}/overview`, `${M}/overview`]);
  });

  it("hands `t` to the shared overview and merges the fees when asked", async () => {
    queue(json(stats));
    const t = (k: string, v?: Record<string, string | number>) => (k === "overviewCobuntuFees" ? "Payment processing" : defaultTranslate(k, v));
    renderWithConfig(<EventOverviewPanel communityTag="teja" eventId="e1" t={t} mergeProcessingFees />, { config: partner });
    await waitFor(() => expect(line("cobuntu")).not.toBeNull());
    expect(line("cobuntu")!.textContent).toContain("Payment processing");
    expect(line("stripe")).toBeNull();
  });

  it("keeps the two fee lines by default", async () => {
    queue(json(stats));
    renderWithConfig(<EventOverviewPanel communityTag="teja" eventId="e1" />, { config: partner });
    await waitFor(() => expect(line("stripe")).not.toBeNull());
  });

  it("links to no Cobuntu page when the host gives no Connect Stripe link, and asks the host's for the owner's scope", async () => {
    queue(json(stats));
    renderWithConfig(<EventOverviewPanel communityTag="teja" eventId="e1" />, { config: partner });
    await waitFor(() => expect(line("net")).not.toBeNull());
    expect(screen.queryByRole("link", { name: /connect stripe/i })).toBeNull();
    noCobuntuLinks();

    queue(json(stats));
    const href = vi.fn(() => "/account/payouts/onboard");
    renderWithConfig(<EventOverviewPanel communityTag="teja" eventId="e1" connectStripeHref={href} />, { config: partner });
    await waitFor(() => expect(href).toHaveBeenCalledWith("community"));
  });
});

// ── Ledger ────────────────────────────────────────────────────────────────

const sale = {
  key: "sale:s1", kind: "sale", at: "2026-08-12T10:00:00.000Z", currency: "EUR", sign: 1,
  gross: 4500, communityCut: 0, sellerNet: 4290, status: "ESCROW",
  vat: 0, stripeFee: 40, cobuntuFee: 170, communityFee: 0, buyerName: "Ana Neto",
  invoiceUrl: "https://api.cobuntu.com/api/receipts/s1",
};
const refund = {
  key: "refund:r1", kind: "refund", at: "2026-08-13T10:00:00.000Z", currency: "EUR", sign: -1,
  gross: 4500, communityCut: 0, sellerNet: 4290, status: "COMPLETED", saleKey: "sale:s1",
  creditNoteUrl: "https://api.cobuntu.com/api/receipts/s1/credit-notes/r1",
};
const ledger = { kind: "event", currency: "EUR", ownership: "community", movements: [sale] };

describe("EventLedgerPanel", () => {
  it("reads the app's own ledger route on the platform", async () => {
    const f = queue(json(ledger));
    renderWithConfig(<EventLedgerPanel communityTag="teja" eventId="e1" />);
    await screen.findByText("Ana Neto");
    expect(f.mock.calls[0][0]).toBe("http://api.test/api/events/e1/ledger");
  });

  it("skeleton, then failed with a retry that reads again", async () => {
    const f = queue(json({}, 500), json(ledger));
    renderWithConfig(<EventLedgerPanel communityTag="teja" eventId="e1" />, { config: partner });
    expect(screen.getByTestId("panel-skeleton")).toBeInTheDocument();
    await screen.findByText("These movements did not load");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("Ana Neto");
    expect(f.mock.calls.map((c) => c[0])).toEqual([`${M}/ledger`, `${M}/ledger`]);
  });

  it("drops Cobuntu's invoice links without receiptHref", async () => {
    queue(json(ledger));
    renderWithConfig(<EventLedgerPanel communityTag="teja" eventId="e1" />, { config: partner });
    fireEvent.click(await screen.findByText("Ana Neto"));
    expect(screen.queryByText("View invoice")).toBeNull();
    noCobuntuLinks();
  });

  it("re-points them through receiptHref, and merges the fees with the host's word", async () => {
    queue(json(ledger));
    const t = (k: string) => (k === "ledgerFeeCobuntu" ? "Payment processing" : k);
    renderWithConfig(
      <EventLedgerPanel communityTag="teja" eventId="e1" t={t} mergeProcessingFees receiptHref={(saleId) => `/account/receipts/${saleId}`} />,
      { config: partner },
    );
    fireEvent.click(await screen.findByText("Ana Neto"));
    expect(screen.getByText("View invoice").closest("a")).toHaveAttribute("href", "/account/receipts/s1");
    expect((document.querySelector('[data-line="fees"]') as HTMLElement).textContent).toContain("Payment processing");
    // A key the host's `t` lacks reads English, never the key.
    expect(screen.queryByText("ledgerViewInvoice")).toBeNull();
  });

  it("withReceipts: a credit note gets its sale and refund; a movement with no document is untouched", () => {
    const href = vi.fn((s: string, r?: string) => (r ? `/cn/${s}/${r}` : `/inv/${s}`));
    expect(withReceipts(refund as never, href).creditNoteUrl).toBe("/cn/s1/r1");
    expect(withReceipts(refund as never, null).creditNoteUrl).toBeNull();
    const plain = { ...sale, invoiceUrl: null };
    expect(withReceipts(plain as never, href)).toBe(plain);
  });
});

// ── Affiliates ────────────────────────────────────────────────────────────

const link = {
  id: "rl-1", code: "ABC123", status: "ACTIVE", commissionPct: 0.1, label: null, createdAt: "2026-12-01T00:00:00Z",
  owner: { id: "u1", name: "Drew Milligan", usertag: "drew", profileImage: null },
  sales: 2, earnedHeldCents: 100, earnedPaidCents: 0,
};

describe("EventReferralsPanel", () => {
  it("draws a read-only note and reads nothing for a viewer who cannot edit", () => {
    const f = queue();
    renderWithConfig(<EventReferralsPanel communityTag="teja" eventId="e1" canManage={false} />, { config: partner });
    expect(screen.getByTestId("referrals-read-only")).toBeInTheDocument();
    expect(f).not.toHaveBeenCalled();
  });

  it("a 403 on the list (a carrying community's team) is the same note, not a failure", async () => {
    queue(json({ error: "Forbidden" }, 403));
    renderWithConfig(<EventReferralsPanel communityTag="teja" eventId="e1" />, { config: partner });
    await screen.findByTestId("referrals-read-only");
    expect(screen.queryByTestId("panel-failed")).toBeNull();
  });

  it("skeleton, then failed with a retry", async () => {
    queue(json({}, 500), json({ links: [link] }));
    renderWithConfig(<EventReferralsPanel communityTag="teja" eventId="e1" />, { config: partner });
    expect(screen.getByTestId("panel-skeleton")).toBeInTheDocument();
    await screen.findByText("Could not load affiliate links.");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findAllByText("Drew Milligan");
  });

  it("builds share URLs only through linkUrlFor, and turns a link off through the contract, then re-reads", async () => {
    const f = queue(json({ links: [link] }), json({ ok: true }), json({ links: [{ ...link, status: "DISABLED" }] }));
    const urlFor = vi.fn((code: string) => `https://tejahouse.com/events/jam?ref=${code}`);
    renderWithConfig(<EventReferralsPanel communityTag="teja" eventId="e1" linkUrlFor={urlFor} />, { config: partner });
    await screen.findAllByText("Drew Milligan");
    expect(urlFor).toHaveBeenCalledWith("ABC123", expect.objectContaining({ id: "rl-1" }));
    await userEvent.click(screen.getByRole("button", { name: /turn off/i }));
    await userEvent.click(screen.getByRole("button", { name: /^turn off$/i }));
    await waitFor(() => expect(f).toHaveBeenCalledTimes(3));
    expect(f.mock.calls[1][0]).toBe(`${M}/referrals/rl-1`);
    expect(f.mock.calls[1][1]?.method).toBe("DELETE");
    expect(f.mock.calls[2][0]).toBe(`${M}/referrals`);
  });

  it("without linkUrlFor there is nothing to copy and no Cobuntu URL", async () => {
    queue(json({ links: [link] }));
    renderWithConfig(<EventReferralsPanel communityTag="teja" eventId="e1" />, { config: partner });
    await screen.findAllByText("Drew Milligan");
    expect(screen.queryByRole("button", { name: /copy link/i })).toBeNull();
    expect(document.body.textContent).not.toMatch(/cobuntu\.com/);
  });
});

// ── Reviews ───────────────────────────────────────────────────────────────

const review = {
  id: "rv-1", rating: 5, comment: "Great night", isAnonymous: false, createdAt: "2026-12-10T10:00:00Z", hidden: false, hostReply: null,
  author: { userId: "u2", name: "Ana Neto", usertag: "ana", avatarUrl: null, email: null },
};
const settings = { eventEnabled: true, ownerEnabled: true, ownerType: "COMMUNITY", canChangeOwnerSetting: true };
const donations = { afterEvent: false, blocker: "NEEDS_STRIPE", windowEndsAt: null, config: null, currency: "EUR" };

describe("EventReviewsPanel", () => {
  it("skeleton, then failed with a retry", async () => {
    queue(json({}, 500), json({ settings, reviews: [review] }));
    renderWithConfig(<EventReviewsPanel communityTag="teja" eventId="e1" />, { config: partner });
    expect(screen.getByTestId("panel-skeleton")).toBeInTheDocument();
    await screen.findByText("Couldn't load the reviews.");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("Great night");
  });

  it("is read-only when the server says the viewer cannot moderate", async () => {
    queue(json({ settings, reviews: [review], donations, canModerate: false }));
    renderWithConfig(<EventReviewsPanel communityTag="teja" eventId="e1" />, { config: partner });
    await screen.findByText("Great night");
    expect(screen.queryByRole("button", { name: "Stop asking" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reply" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Hide comment" })).toBeNull();
    expect(screen.queryByTestId("reviews-donation-offer")).toBeNull();
  });

  it("hides a comment through the contract and says so through the host's words", async () => {
    const f = queue(json({ settings, reviews: [review] }), json({ id: "rv-1", hidden: true, hostReply: null }));
    const showToast = vi.fn();
    const t = (k: string) => (k === "hiddenToast" ? "Escondido" : k === "heading" ? "Avaliações" : k);
    renderWithConfig(<EventReviewsPanel communityTag="teja" eventId="e1" t={t} showToast={showToast} />, { config: partner });
    await screen.findByText("Great night");
    expect(screen.getByText("Avaliações")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Hide comment" }));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith("Escondido"));
    expect(f.mock.calls[1][0]).toBe(`${M}/reviews/rv-1`);
    expect(f.mock.calls[1][1]?.method).toBe("PATCH");
    expect(JSON.parse(String(f.mock.calls[1][1]?.body))).toEqual({ hidden: true });
  });

  it("the donation's Connect Stripe comes only from the host; null links nowhere", async () => {
    queue(json({ settings, reviews: [], donations }));
    renderWithConfig(<EventReviewsPanel communityTag="teja" eventId="e1" />, { config: partner });
    await screen.findByTestId("reviews-donation-offer");
    expect(screen.queryByRole("link", { name: "Connect Stripe" })).toBeNull();
    noCobuntuLinks();

    queue(json({ settings, reviews: [], donations }));
    renderWithConfig(
      <EventReviewsPanel communityTag="teja" eventId="e2" connectStripeHref={(scope) => `/account/${scope}/stripe`} />,
      { config: partner },
    );
    await waitFor(() => expect(screen.getByRole("link", { name: "Connect Stripe" })).toHaveAttribute("href", "/account/community/stripe"));
  });

  it("turns the after-event donation on through the donations route, then re-reads", async () => {
    const off = { ...donations, blocker: "OFF" };
    const f = queue(json({ settings, reviews: [], donations: off }), json({ donationConfig: {} }), json({ settings, reviews: [], donations: { ...off, afterEvent: true, blocker: null } }));
    renderWithConfig(<EventReviewsPanel communityTag="teja" eventId="e1" />, { config: partner });
    await userEvent.click(await screen.findByRole("button", { name: "Ask after the event" }));
    await waitFor(() => expect(f).toHaveBeenCalledTimes(3));
    expect(f.mock.calls[1][0]).toBe(`${M}/donations`);
    expect(f.mock.calls[1][1]?.method).toBe("PUT");
    expect(JSON.parse(String(f.mock.calls[1][1]?.body))).toMatchObject({ enabled: true, moments: { afterEvent: true } });
  });

  it("an owner-wide off with no settings page says the sentence alone", async () => {
    queue(json({ settings: { ...settings, ownerEnabled: false }, reviews: [] }));
    renderWithConfig(<EventReviewsPanel communityTag="teja" eventId="e1" ownerSettingsHref={null} />, { config: partner });
    const note = await screen.findByTestId("reviews-owner-off");
    expect(note.querySelector("a")).toBeNull();
    expect(note.textContent).not.toMatch(/only/i);
  });
});


describe("the panels' source", () => {
  it("names no Cobuntu host: every Cobuntu link comes from the host's props", async () => {
    const { readdirSync, readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const dir = join(__dirname, "../page/panels");
    const hits = readdirSync(dir)
      .filter((n) => /\.tsx?$/.test(n))
      .filter((n) => /cobuntu\.com/.test(readFileSync(join(dir, n), "utf8")));
    expect(hits).toEqual([]);
  });
});

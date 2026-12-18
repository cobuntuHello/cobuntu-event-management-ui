/**
 * EventManageClient (T-518): one table of operations, two places.
 *
 * - The platform client must build exactly the app's routes, so nothing
 *   changes for the community app and the admin.
 * - The partner client must only ever reach the v1 partner contract. Its
 *   routes are pinned in core (src/__tests__/entrypoints/v1-me-events-routes.test.ts)
 *   and finances (modules/api-public/routes.ts); CONTRACT below is a copy, and
 *   every partner path here has to be one of them.
 * - No component builds an app URL by hand any more: the guard at the end
 *   reads every source file.
 */
import { describe, it, expect, vi } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { OPERATIONS, partnerClient, platformClient, type EventManageOp } from "../client/eventManageClient";

/** core's 117 manage routes (copied from the pinned list), plus finances' sales and two non-manage reads. */
const CONTRACT: string[] = [
  "GET /event", "PUT /event", "GET /overview", "GET /tiers",
  "POST /tiers", "PUT /tiers/reorder", "PUT /tiers/:tierId", "DELETE /tiers/:tierId",
  "GET /discount-codes", "POST /discount-codes", "PATCH /discount-codes/:codeId", "DELETE /discount-codes/:codeId",
  "GET /agenda", "POST /agenda", "PUT /agenda/reorder", "PUT /agenda/:agendaItemId",
  "DELETE /agenda/:agendaItemId", "PUT /lineup", "GET /hosts", "POST /hosts",
  "DELETE /hosts/:hostUserId", "GET /activity", "GET /listing", "PATCH /listing/status",
  "GET /listing/money", "GET /listing/proposals", "POST /listing/proposals", "POST /listing/proposals/:proposalId/respond",
  "GET /listing/packages", "GET /listing/topics", "POST /listing/topics", "POST /listing/topics/:topicId/comments",
  "PUT /listing/topics/:topicId/done", "POST /attendees/:attendanceId/approve", "POST /attendees/:attendanceId/reject", "POST /attendees/:attendanceId/remove",
  "POST /add-attendees", "GET /broadcasts", "POST /broadcasts", "GET /invitations",
  "GET /invitations/stats", "POST /invitations", "POST /invitations/:invitationId/resend", "DELETE /invitations/:invitationId",
  "GET /referrals", "POST /referrals", "DELETE /referrals/:linkId", "PATCH /referrals/:linkId/enable",
  "GET /reviews", "PATCH /reviews/:reviewId", "PATCH /reviews-settings", "GET /ledger",
  "POST /cancel", "POST /reopen", "POST /unpublish", "POST /duplicate",
  "DELETE /event", "GET /pending-attendees", "PATCH /attendees/:attendanceId/name", "GET /integrations/attendee-sources",
  "GET /recent-invitees", "GET /frequent-attendees", "GET /email-templates/event/preview", "GET /broadcasts/:broadcastId",
  "POST /update-email-preview", "GET /check-in/summary", "POST /check-in", "POST /check-in/undo",
  "POST /check-in/scan", "GET /capacity", "PUT /capacity", "GET /member-pricing/segments",
  "GET /member-pricing", "POST /member-pricing", "PUT /member-pricing/:pricingId", "DELETE /member-pricing/:pricingId",
  "GET /tiers/:tierId/member-pricing", "POST /tiers/:tierId/member-pricing", "PUT /tiers/:tierId/member-pricing/:pricingId", "DELETE /tiers/:tierId/member-pricing/:pricingId",
  "PUT /tiers/:tierId/member-pricing-source", "GET /tiers/:tierId/form", "PUT /tiers/:tierId/form", "PUT /tiers/:tierId/form/follow-event",
  "GET /shared-form", "PUT /shared-form", "GET /vat-options", "PUT /donations",
  "PUT /after-checkout", "PUT /currency", "GET /categories", "GET /addons",
  "PUT /addons", "POST /addons/checkout", "GET /offered-addons", "PATCH /slug",
  "GET /group-chat", "POST /group-chat", "PATCH /hosts/:hostUserId", "PATCH /listing/visibility",
  "POST /listings/pause-all", "GET /private-hire", "POST /private-hire/deposit-checkout", "POST /private-hire/charge-final-invoice",
  "GET /integrations", "POST /integrations/luma/connect", "PUT /integrations/luma/scope", "GET /integrations/luma/create-preview",
  "POST /integrations/luma/create", "POST /integrations/luma/keep-off", "GET /integrations/luma/candidates", "GET /integrations/luma/candidates/:externalId",
  "POST /integrations/luma/link", "POST /integrations/luma/unlink", "POST /integrations/:platform/details", "POST /integrations/:platform/check",
  "GET /integrations/:platform/history",
  // Batch 8: the shared pickers and editor.
  "GET /people/search", "GET /people/by-tag/:usertag", "GET /roster", "POST /description-images", "POST /discount-codes/preview",
  // finances (modules/api-public/routes.ts)
  "GET /sales", "POST /sales/refund-order", "POST /sales/:saleId/refund",
];
const OUTSIDE_MANAGE = [
  "GET /events/:eventSlug/donations/summary", "GET /me/profile",
  // core's v1 embed routes for a gallery video (EmbedEventWizardController)
  "POST /me/event-videos/upload-session", "POST /me/event-videos/upload-complete",
];

const PARAMS = {
  communityTag: "tejahouse", eventId: "ev-1", eventSlug: "the-dinner", tierId: "t-1", pricingId: "mp-1",
  agendaItemId: "ag-1", broadcastId: "b-1", attendanceId: "at-1", invitationId: "in-1", hostUserId: "u-1",
  listingId: "l-1", productId: "p-1", saleId: "s-1", action: "approve", path: "", usertag: "zoe",
  linkId: "rl-1", reviewId: "rv-1",
};

const ok = () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });

function matches(pattern: string, method: string, path: string): boolean {
  const [pm, pp] = pattern.split(" ");
  if (pm !== method) return false;
  const re = new RegExp("^" + pp.replace(/:[A-Za-z]+/g, "[^/]+") + "$");
  return re.test(path);
}

describe("platform client: the app's own routes, unchanged", () => {
  const f = vi.fn(async (_url: string, _init?: RequestInit) => ok());
  const client = platformClient({ apiBaseUrl: "https://api.test", authHeaders: () => ({ Authorization: "Bearer a" }), fetchImpl: f as any });

  it("builds the app's URLs on apiBaseUrl", () => {
    expect(client.url("event.read", PARAMS)).toBe("https://api.test/api/communities/tejahouse/events/ev-1");
    expect(client.url("sales.refundOrder", PARAMS)).toBe("https://api.test/api/communities/tejahouse/sales/refund-order");
    expect(client.url("sales.refund", PARAMS)).toBe("https://api.test/api/communities/tejahouse/sales/s-1/refund");
    expect(client.url("listing.list", PARAMS)).toBe("https://api.test/api/event-listings/event/ev-1");
    expect(client.url("hosts.add", PARAMS)).toBe("https://api.test/api/events/ev-1/hosts");
    expect(client.url("checkIn.scan", PARAMS)).toBe("https://api.test/api/communities/tejahouse/events/ev-1/check-in/scan");
  });

  it("the exported panels' reads and writes are byte-identical to the app's own calls", () => {
    // LedgerSlot, ReferralsSlot, ManageReviewsPanel and lib/event-reviews.ts in the community app.
    const app: Array<[EventManageOp, string, string]> = [
      ["event.overview", "GET", "/api/events/ev-1/overview"],
      ["event.ledger", "GET", "/api/events/ev-1/ledger"],
      ["referrals.list", "GET", "/api/communities/tejahouse/referrals/events/ev-1"],
      ["referrals.create", "POST", "/api/communities/tejahouse/referrals/events/ev-1"],
      ["referrals.disable", "DELETE", "/api/communities/tejahouse/referrals/events/ev-1/rl-1"],
      ["referrals.enable", "PATCH", "/api/communities/tejahouse/referrals/events/ev-1/rl-1/enable"],
      ["reviews.list", "GET", "/api/events/ev-1/manage/reviews"],
      ["reviews.update", "PATCH", "/api/events/ev-1/manage/reviews/rv-1"],
      ["reviews.settings", "PATCH", "/api/events/ev-1/manage/reviews-settings"],
      ["event.setDonations", "PUT", "/api/communities/tejahouse/events/ev-1/donations"],
      ["listing.request", "POST", "/api/event-listings/request"],
    ];
    for (const [name, method, path] of app) {
      expect(OPERATIONS[name].method).toBe(method);
      expect(client.url(name, PARAMS)).toBe(`https://api.test${path}`);
    }
  });

  it("supports every operation", () => {
    for (const op of Object.keys(OPERATIONS) as EventManageOp[]) expect(client.supports(op)).toBe(true);
  });

  it("adds auth, a JSON content type for a string body, the operation's method, and the query", async () => {
    f.mockClear();
    await client.fetch("sales.list", PARAMS, { query: { timeRange: "1y", skip: undefined } });
    expect(f.mock.calls[0][0]).toBe("https://api.test/api/communities/tejahouse/sales?timeRange=1y");
    expect((f.mock.calls[0] as any)[1].method).toBe("GET");
    await client.fetch("event.setCurrency", PARAMS, { body: JSON.stringify({ currency: "GBP" }), headers: { Authorization: "Bearer mine" } });
    const init = (f.mock.calls[1] as any)[1];
    expect(init.method).toBe("PUT");
    // The caller's own headers win over the client's.
    expect(init.headers).toEqual({ "Content-Type": "application/json", Authorization: "Bearer mine" });
  });
});

describe("partner client: only the v1 contract", () => {
  const f = vi.fn(async (_url: string, _init?: RequestInit) => ok());
  const client = partnerClient({ base: (tag) => `/api/cobuntu/${tag}`, fetchImpl: f as any });

  it("every partner path is a route the contract has", () => {
    const misses: string[] = [];
    for (const [name, op] of Object.entries(OPERATIONS)) {
      if (!op.partner) continue;
      const path = op.partner(PARAMS).split("?")[0];
      const manage = "/me/events/ev-1/manage";
      const ok = path.startsWith(manage)
        ? CONTRACT.some((r) => matches(r, op.method, path.slice(manage.length) || "/"))
        : OUTSIDE_MANAGE.some((r) => matches(r, op.method, path));
      if (!ok) misses.push(`${name}: ${op.method} ${path}`);
    }
    expect(misses).toEqual([]);
  });

  it("builds URLs on the site's proxy", () => {
    expect(client.url("event.read", PARAMS)).toBe("/api/cobuntu/tejahouse/me/events/ev-1/manage/event");
    expect(client.url("sales.list", PARAMS)).toBe("/api/cobuntu/tejahouse/me/events/ev-1/manage/sales");
    expect(client.url("event.donationsSummary", PARAMS)).toBe("/api/cobuntu/tejahouse/events/the-dinner/donations/summary");
  });

  it("the exported panels reach the contract's Money, Referral links and Reviews routes", () => {
    // core services/core/src/entrypoints/v1/me-events.ts
    const m = "/api/cobuntu/tejahouse/me/events/ev-1/manage";
    expect(client.url("event.overview", PARAMS)).toBe(`${m}/overview`);
    expect(client.url("event.ledger", PARAMS)).toBe(`${m}/ledger`);
    expect(client.url("referrals.list", PARAMS)).toBe(`${m}/referrals`);
    expect(client.url("referrals.create", PARAMS)).toBe(`${m}/referrals`);
    expect(client.url("referrals.disable", PARAMS)).toBe(`${m}/referrals/rl-1`);
    expect(client.url("referrals.enable", PARAMS)).toBe(`${m}/referrals/rl-1/enable`);
    expect(client.url("reviews.list", PARAMS)).toBe(`${m}/reviews`);
    expect(client.url("reviews.update", PARAMS)).toBe(`${m}/reviews/rv-1`);
    expect(client.url("reviews.settings", PARAMS)).toBe(`${m}/reviews-settings`);
    expect(client.url("event.setDonations", PARAMS)).toBe(`${m}/donations`);
    // Asking a community to carry the event is Cobuntu-app work.
    expect(client.supports("listing.request")).toBe(false);
  });

  it("answers NOT_SUPPORTED without a request for what the contract does not have", async () => {
    f.mockClear();
    expect(client.supports("listing.selfList")).toBe(false);
    const res = await client.fetch("listing.selfList", PARAMS);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ code: "NOT_SUPPORTED" });
    expect(f).not.toHaveBeenCalled();
    expect(() => client.url("listing.selfList", PARAMS)).toThrow();
  });
});

describe("guard: no component builds an app URL by hand", () => {
  const SRC = join(__dirname, "..");
  function files(dir: string): string[] {
    return readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) return n === "__tests__" || n === "client" ? [] : files(p);
      return /\.(ts|tsx)$/.test(n) && !/\.test\./.test(n) ? [p] : [];
    });
  }
  it("only the client names /api/communities, /api/events, /api/event-listings or /api/users", () => {
    const hits: string[] = [];
    for (const file of files(SRC)) {
      const code = readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
      const m = code.match(/["'`][^"'`\n]*\/api\/(communities|events|event-listings|users)\b[^"'`\n]*["'`]/g);
      if (m) hits.push(`${file.slice(SRC.length)}: ${m.join(" | ")}`);
    }
    expect(hits).toEqual([]);
  });
});

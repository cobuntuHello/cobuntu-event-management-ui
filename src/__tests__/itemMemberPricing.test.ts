import { describe, it, expect, vi } from "vitest";
import {
  applyMemberPrice,
  draftRowError,
  draftRowsFromItemPrices,
  draftRowsToItemPrices,
  hasPaidTicket,
  inheritedPricesLine,
  inheritingTiers,
  itemMemberPricingSummary,
  loadItemMemberPricing,
  lowestInheriting,
  planItemPriceWrites,
  resultLine,
  saveItemMemberPricing,
  saveTierMemberPricingSource,
  tierMemberPricingSource,
} from "../components/itemMemberPricing";
import { draftTiersToCreatePayload, blankTier } from "../components/PriceEditModal/helpers";

/**
 * The event's member prices (T-448): the rules behind the "Member prices"
 * row, the whole-event window and the writes, against the backend contract
 * (docs/features/item-member-pricing.md).
 */

const SEGMENTS = [
  { id: "seg-free", name: "Free" },
  { id: "seg-creators", name: "Creators membership" },
  { id: "seg-coach", name: "Pathseekers Coach" },
];

const t = (o: any = {}) => ({ name: "Standard", price: "40", currency: "EUR", ...o });

describe("summaries", () => {
  it("reads '20% off' (decision 1), in the community's order", () => {
    expect(itemMemberPricingSummary([
      { segmentId: "seg-coach", mode: "PERCENT_OFF", value: 30 },
      { segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 },
    ], SEGMENTS, "EUR")).toBe("Creators membership 20% off · Pathseekers Coach 30% off");
  });

  it("an amount off, 100% and FREE", () => {
    expect(itemMemberPricingSummary([{ segmentId: "seg-coach", mode: "FLAT_OFF", value: 500 }], SEGMENTS, "EUR")).toBe("Pathseekers Coach €5 off");
    expect(itemMemberPricingSummary([{ segmentId: "seg-coach", mode: "PERCENT_OFF", value: 100 }], SEGMENTS, "EUR")).toBe("Pathseekers Coach free");
    expect(itemMemberPricingSummary([{ segmentId: "seg-coach", mode: "FREE" }], SEGMENTS, "EUR")).toBe("Pathseekers Coach free");
  });

  it("null when nothing is set", () => {
    expect(itemMemberPricingSummary([], SEGMENTS, "EUR")).toBeNull();
  });

  it("what one ticket costs members under the event's prices (the ticket editor's Prices line)", () => {
    const rows = [
      { segmentId: "seg-creators", mode: "PERCENT_OFF" as const, value: 20 },
      { segmentId: "seg-coach", mode: "PERCENT_OFF" as const, value: 30 },
    ];
    expect(inheritedPricesLine(rows, SEGMENTS, t())).toBe("Creators membership €32 · Pathseekers Coach €28");
    expect(inheritedPricesLine(rows, SEGMENTS, t({ price: "0" }))).toBeNull();
  });
});

describe("which tickets inherit", () => {
  it("paid tickets on ITEM, not OWN ones, not free ones", () => {
    const tiers = [
      t(),
      t({ name: "Early bird", price: "30", memberPricingSource: "OWN" }),
      t({ name: "Guest", price: "0" }),
      t({ name: "VIP", price: "80" }),
    ];
    expect(inheritingTiers(tiers).map((x) => x.name)).toEqual(["Standard", "VIP"]);
    expect(lowestInheriting(inheritingTiers(tiers))).toEqual({ name: "Standard", priceMinor: 4000 });
  });

  it("a ticket from before the choice is OWN when it already has rows, ITEM otherwise", () => {
    expect(tierMemberPricingSource({})).toBe("ITEM");
    expect(tierMemberPricingSource({ draftMemberPricing: [{ segmentId: "s", mode: "FREE" }] })).toBe("OWN");
    expect(tierMemberPricingSource({ memberPricingSource: "ITEM", draftMemberPricing: [{ segmentId: "s", mode: "FREE" }] })).toBe("ITEM");
  });

  it("all-free: no paid ticket (the row greys out)", () => {
    expect(hasPaidTicket([t({ price: "0" })])).toBe(false);
    expect(hasPaidTicket([t({ price: "0" }), t({ name: "VIP", price: "10" })])).toBe(true);
    expect(hasPaidTicket([t({ price: "0", priceMode: "pwyw" })])).toBe(true);
    expect(hasPaidTicket([t({ price: "" })])).toBe(true);
  });
});

describe("the window's rows", () => {
  const first = { name: "Standard", priceMinor: 4000 };

  it("result line: Standard €40 → €32; 100% off is Free (after = 0)", () => {
    const row = { segmentId: "seg-creators", on: true, kind: "percent" as const, value: "20" };
    expect(resultLine(row, first, "EUR")).toEqual({ before: "Standard €40", after: 3200 });
    expect(resultLine({ ...row, value: "100" }, first, "EUR")).toEqual({ before: "Standard €40", after: 0 });
  });

  it("errors: over 100%, or an amount above the lowest inheriting ticket (board copy)", () => {
    expect(draftRowError({ segmentId: "s", on: true, kind: "percent", value: "120" }, first, "EUR")).toBe("A discount can go up to 100%.");
    expect(draftRowError({ segmentId: "s", on: true, kind: "amount", value: "45" }, first, "EUR"))
      .toBe("Standard is €40, so the discount can go up to €40.");
    expect(draftRowError({ segmentId: "s", on: true, kind: "amount", value: "40" }, first, "EUR")).toBeNull();
    expect(draftRowError({ segmentId: "s", on: true, kind: "percent", value: "" }, first, "EUR")).toBeNull();
  });

  it("free memberships get a row too (decision 4), off by default", () => {
    const rows = draftRowsFromItemPrices(SEGMENTS, [{ id: "r1", segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 }], "EUR");
    expect(rows.map((r) => [r.segmentId, r.on])).toEqual([["seg-free", false], ["seg-creators", true], ["seg-coach", false]]);
  });

  it("converts to the API's shape: % whole, € in cents", () => {
    expect(draftRowsToItemPrices([
      { segmentId: "a", on: true, kind: "percent", value: "20" },
      { segmentId: "b", on: true, kind: "amount", value: "5.5" },
      { segmentId: "c", on: false, kind: "percent", value: "10" },
    ], "EUR")).toEqual([
      { segmentId: "a", mode: "PERCENT_OFF", value: 20 },
      { segmentId: "b", mode: "FLAT_OFF", value: 550 },
    ]);
  });

  it("applyMemberPrice never goes below zero", () => {
    expect(applyMemberPrice(4000, { mode: "FLAT_OFF", value: 5000 })).toBe(0);
  });
});

describe("writes (contract)", () => {
  const endpoint = (fetchImpl: any) => ({
    apiBaseUrl: "http://api.test",
    communityTag: "pbn",
    eventId: "evt-1",
    headers: () => ({ "Content-Type": "application/json" }),
    fetchImpl,
  });
  const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  it("plans upserts for new or changed rows, deletes for rows switched off, nothing for unchanged", () => {
    const before = [
      { id: "r1", segmentId: "a", mode: "PERCENT_OFF" as const, value: 20 },
      { id: "r2", segmentId: "b", mode: "PERCENT_OFF" as const, value: 10 },
      { id: "r3", segmentId: "c", mode: "FLAT_OFF" as const, value: 500 },
    ];
    const after = [
      { id: "r1", segmentId: "a", mode: "PERCENT_OFF" as const, value: 20 },
      { id: "r2", segmentId: "b", mode: "PERCENT_OFF" as const, value: 15 },
      { segmentId: "d", mode: "PERCENT_OFF" as const, value: 5 },
    ];
    const plan = planItemPriceWrites(before, after);
    expect(plan.upserts.map((r) => r.segmentId)).toEqual(["b", "d"]);
    expect(plan.deletes).toEqual(["r3"]);
  });

  it("POST /events/:eventId/member-pricing { segmentId, mode, value } and DELETE /:id; reports sentForReview", async () => {
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") return ok({ id: "new", sentForReview: true }, 201);
      return ok({ success: true, sentForReview: false });
    });
    const res = await saveItemMemberPricing(
      endpoint(f),
      [{ id: "r9", segmentId: "x", mode: "PERCENT_OFF", value: 10 }],
      [{ segmentId: "a", mode: "PERCENT_OFF", value: 20 }],
    );
    expect(res).toEqual({ sentForReview: true });
    expect(f.mock.calls[0][0]).toBe("http://api.test/api/communities/pbn/events/evt-1/member-pricing");
    expect(f.mock.calls[0][1]!.method).toBe("POST");
    expect(JSON.parse(String(f.mock.calls[0][1]!.body))).toEqual({ segmentId: "a", mode: "PERCENT_OFF", value: 20 });
    expect(f.mock.calls[1][0]).toBe("http://api.test/api/communities/pbn/events/evt-1/member-pricing/r9");
    expect(f.mock.calls[1][1]!.method).toBe("DELETE");
  });

  it("Turn off deletes every saved row", async () => {
    const f = vi.fn(async () => ok({ success: true }));
    await saveItemMemberPricing(endpoint(f), [
      { id: "r1", segmentId: "a", mode: "PERCENT_OFF", value: 20 },
      { id: "r2", segmentId: "b", mode: "PERCENT_OFF", value: 30 },
    ], []);
    expect(f.mock.calls.map((c: any[]) => [c[1].method, c[0]])).toEqual([
      ["DELETE", "http://api.test/api/communities/pbn/events/evt-1/member-pricing/r1"],
      ["DELETE", "http://api.test/api/communities/pbn/events/evt-1/member-pricing/r2"],
    ]);
  });

  it("a refused write throws the backend's message", async () => {
    const f = vi.fn(async () => ok({ error: "Nope" }, 403));
    await expect(saveItemMemberPricing(endpoint(f), [], [{ segmentId: "a", mode: "PERCENT_OFF", value: 20 }])).rejects.toThrow("Nope");
  });

  it("GET maps rows to { id, segmentId, mode, value }", async () => {
    const f = vi.fn(async () => ok([{ id: "r1", eventId: "evt-1", segmentId: "a", mode: "PERCENT_OFF", value: 20, priority: 0, segment: { id: "a" } }]));
    expect(await loadItemMemberPricing(endpoint(f))).toEqual([{ id: "r1", segmentId: "a", mode: "PERCENT_OFF", value: 20 }]);
  });

  it("PUT /tiers/:tierId/member-pricing-source { source }", async () => {
    const f = vi.fn(async () => ok({ memberPricingSource: "OWN", sentForReview: true }));
    const { eventId: _e, ...e } = endpoint(f);
    expect(await saveTierMemberPricingSource(e, "tier-1", "OWN")).toEqual({ sentForReview: true });
    expect((f.mock.calls[0] as any)[0]).toBe("http://api.test/api/communities/pbn/tiers/tier-1/member-pricing-source");
    expect((f.mock.calls[0] as any)[1].method).toBe("PUT");
    expect(JSON.parse(String((f.mock.calls[0] as any)[1].body))).toEqual({ source: "OWN" });
  });
});

describe("create payload (ITEM vs OWN)", () => {
  const rows = [{ segmentId: "seg-creators", mode: "FIXED_PRICE" as const, value: 2000 }];

  it("an ITEM ticket sends memberPricingSource ITEM and never its own rows", () => {
    const [body] = draftTiersToCreatePayload([{ ...blankTier(), name: "Standard", price: "40", memberPricingSource: "ITEM", draftMemberPricing: rows }]);
    expect(body.memberPricingSource).toBe("ITEM");
    expect(body.memberPricing).toBeUndefined();
  });

  it("an OWN ticket sends OWN and its rows", () => {
    const [body] = draftTiersToCreatePayload([{ ...blankTier(), name: "Early bird", price: "30", memberPricingSource: "OWN", draftMemberPricing: rows }]);
    expect(body.memberPricingSource).toBe("OWN");
    expect(body.memberPricing).toEqual(rows);
  });

  it("a new ticket defaults to ITEM", () => {
    const [body] = draftTiersToCreatePayload([{ ...blankTier(), name: "Standard", price: "40" }]);
    expect(body.memberPricingSource).toBe("ITEM");
  });
});

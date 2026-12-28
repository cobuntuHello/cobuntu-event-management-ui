import { describe, it, expect, vi } from "vitest";
import { platformClient } from "../client/eventManageClient";
import {
  applyMemberPrice,
  draftRowError,
  draftRowsFromItemPrices,
  draftRowsToItemPrices,
  draftRowToOwnRowPatch,
  flatOffFreeSegmentNames,
  flatOffFreeWarning,
  flatOffOverPriceError,
  firstFlatOffOverPriceError,
  hasPaidTicket,
  inheritedPricesLine,
  inheritingTiers,
  itemMemberPricingSummary,
  loadItemMemberPricing,
  lowestInheriting,
  ownRowsFirstError,
  ownRowToDraftRow,
  planItemPriceWrites,
  resultLine,
  saveItemMemberPricing,
  saveTierMemberPricingSource,
  tierMemberPricingSource,
} from "../components/itemMemberPricing";
import { draftTiersToCreatePayload, blankTier } from "../components/PriceEditModal/helpers";
import { buildRowsFromOverrides, buildUpsertBody, findFirstValidationError, memberPricePreview, percentOffValue } from "../components/PriceEditModal/member-pricing";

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
    expect(itemMemberPricingSummary([{ segmentId: "seg-coach", mode: "PERCENT_OFF", value: 100 }], SEGMENTS, "EUR")).toBe("Pathseekers Coach €0");
    expect(itemMemberPricingSummary([{ segmentId: "seg-coach", mode: "FREE" }], SEGMENTS, "EUR")).toBe("Pathseekers Coach €0");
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

/**
 * The UI must show exactly what checkout charges. The backend (finances
 * MemberPricingResolver, core applyOverrideToPrice) floors a percent off:
 * Math.floor(price * (100 - v) / 100).
 */
describe("member price rounding mirrors checkout", () => {
  it("1255 cents at 30% off is 878 (floored), not 879", () => {
    expect(applyMemberPrice(1255, { mode: "PERCENT_OFF", value: 30 })).toBe(878);
  });

  it("FREE is 0, FLAT_OFF is price minus amount (never below 0), FIXED_PRICE is the value as is", () => {
    expect(applyMemberPrice(1255, { mode: "FREE", value: 0 })).toBe(0);
    expect(applyMemberPrice(1255, { mode: "FLAT_OFF", value: 255 })).toBe(1000);
    expect(applyMemberPrice(1255, { mode: "FIXED_PRICE", value: 1500 })).toBe(1500);
    expect(applyMemberPrice(999, { mode: "PERCENT_OFF", value: 33 })).toBe(669);
    expect(applyMemberPrice(4000, { mode: "PERCENT_OFF", value: 100 })).toBe(0);
  });

  it("every place that shows a member price uses it: the ticket's Prices line, the result line, the VAT preview", () => {
    const rows = [{ segmentId: "seg-creators", mode: "PERCENT_OFF" as const, value: 30 }];
    expect(inheritedPricesLine(rows, SEGMENTS, t({ price: "12.55" }))).toBe("Creators membership €8.78");
    const res = resultLine({ segmentId: "seg-creators", on: true, kind: "percent", value: "30" }, { name: "Standard", priceMinor: 1255 }, "EUR");
    expect(res?.after).toBe(878);
    const [row] = buildRowsFromOverrides([{ id: "seg-creators", name: "Creators membership" }], [{ segmentId: "seg-creators", mode: "PERCENT_OFF", value: 30 }], "EUR");
    const preview = memberPricePreview(row!, { ...blankTier("EUR", 1), price: "12.55" } as any, 23);
    expect(preview?.net).toBe(878);
  });
});

describe("an inherited amount off EQUAL to a ticket's price: a warning (members get it free)", () => {
  const rows = [
    { segmentId: "seg-coach", mode: "FLAT_OFF" as const, value: 3000 },
    { segmentId: "seg-creators", mode: "PERCENT_OFF" as const, value: 20 },
  ];

  it("names the membership only when the amount off is exactly the ticket's price", () => {
    expect(flatOffFreeSegmentNames(rows, SEGMENTS, t({ price: "30" }))).toEqual(["Pathseekers Coach"]);
    // Larger is the error below, not this warning.
    expect(flatOffFreeSegmentNames(rows, SEGMENTS, t({ price: "25" }))).toEqual([]);
    expect(flatOffFreeSegmentNames(rows, SEGMENTS, t({ price: "40" }))).toEqual([]);
  });

  it("the board's copy, in full and short for the row; equal is never the error", () => {
    expect(flatOffOverPriceError(rows, SEGMENTS, t({ price: "30" }))).toBeNull();
    expect(flatOffFreeWarning(rows, SEGMENTS, t({ price: "30" }))).toEqual({
      full: "Pathseekers Coach would pay nothing for this ticket. Lower the amount off or give this ticket its own member prices.",
      short: "Pathseekers Coach would pay nothing for this ticket",
    });
  });

  it("not for a ticket on its own prices, a free ticket or one with no price yet", () => {
    expect(flatOffFreeWarning(rows, SEGMENTS, t({ price: "30", memberPricingSource: "OWN" }))).toBeNull();
    expect(flatOffFreeWarning(rows, SEGMENTS, t({ price: "0" }))).toBeNull();
    expect(flatOffFreeWarning(rows, SEGMENTS, t({ price: "" }))).toBeNull();
  });
});

describe("an inherited amount off LARGER than a ticket's price: an error (the backend refuses it)", () => {
  const rows = [
    { segmentId: "seg-coach", mode: "FLAT_OFF" as const, value: 4500 },
    { segmentId: "seg-creators", mode: "FLAT_OFF" as const, value: 5000 },
  ];

  it("names the first membership in the community's order, its amount, the ticket and its price", () => {
    expect(flatOffOverPriceError(rows, SEGMENTS, t({ price: "40" }))).toEqual({
      full: "Creators membership gets €50 off, more than Standard costs (€40). Lower the amount off or give this ticket its own member prices.",
      short: "Creators membership gets €50 off, more than Standard costs (€40)",
    });
    expect(flatOffOverPriceError([rows[0]!], SEGMENTS, t({ name: "Early bird", price: "12.50" }))?.full)
      .toBe("Pathseekers Coach gets €45 off, more than Early bird costs (€12.50). Lower the amount off or give this ticket its own member prices.");
    // Not the "would pay nothing for this ticket" warning as well.
    expect(flatOffFreeWarning(rows, SEGMENTS, t({ price: "40" }))).toBeNull();
  });

  it("not when the amount off fits, for a ticket on its own prices, a free ticket or one with no price yet", () => {
    expect(flatOffOverPriceError(rows, SEGMENTS, t({ price: "50" }))).toBeNull();
    expect(flatOffOverPriceError(rows, SEGMENTS, t({ price: "40", memberPricingSource: "OWN" }))).toBeNull();
    expect(flatOffOverPriceError(rows, SEGMENTS, t({ price: "0" }))).toBeNull();
    expect(flatOffOverPriceError(rows, SEGMENTS, t({ price: "" }))).toBeNull();
    expect(flatOffOverPriceError([{ segmentId: "seg-coach", mode: "PERCENT_OFF", value: 100 }], SEGMENTS, t({ price: "1" }))).toBeNull();
  });

  it("across the tickets: the first live ticket the amount off exceeds, else null", () => {
    const tiers = [
      t({ name: "VIP", price: "80" }),
      t({ name: "Gone", price: "5", deleted: true }),
      t({ name: "Own", price: "5", memberPricingSource: "OWN" }),
      t({ name: "Student", price: "30" }),
    ];
    expect(firstFlatOffOverPriceError([rows[0]!], SEGMENTS, tiers))
      .toBe("Pathseekers Coach gets €45 off, more than Student costs (€30). Lower the amount off or give this ticket its own member prices.");
    expect(firstFlatOffOverPriceError([rows[0]!], SEGMENTS, [t({ name: "VIP", price: "80" }), t({ name: "Equal", price: "45" })])).toBeNull();
    expect(firstFlatOffOverPriceError([], SEGMENTS, tiers)).toBeNull();
  });

  it("the whole-event window: the row's error names its membership and the cheapest inheriting ticket; equal is allowed", () => {
    const lowest = { name: "Standard", priceMinor: 4000 };
    expect(draftRowError({ segmentId: "seg-coach", on: true, kind: "amount", value: "45" }, lowest, "EUR", undefined, "Pathseekers Coach"))
      .toBe("Pathseekers Coach gets €45 off, more than Standard costs (€40). Lower the amount off or give this ticket its own member prices.");
    expect(draftRowError({ segmentId: "seg-coach", on: true, kind: "amount", value: "40" }, lowest, "EUR", undefined, "Pathseekers Coach")).toBeNull();
  });
});

describe("a percent off is the whole percent the screen shows, saved the same", () => {
  const own = (value: string) => ({ segmentId: "seg-creators", segmentName: "Creators membership", enabled: true, mode: "PERCENT_OFF" as const, value, priority: "0" });

  it("percentOffValue rounds: 12.5 is 13, 99.6 is 100, 12,5 reads as 12.5; not a number is null", () => {
    expect(percentOffValue("12.5")).toBe(13);
    expect(percentOffValue("12.4")).toBe(12);
    expect(percentOffValue("99.6")).toBe(100);
    expect(percentOffValue("12,5")).toBe(13);
    expect(percentOffValue("")).toBeNull();
    expect(percentOffValue("abc")).toBeNull();
  });

  it("12.5 shows 13% off and saves 13, through the window and the ticket's own rows alike", () => {
    const first = { name: "Standard", priceMinor: 4000 };
    const row = { segmentId: "seg-creators", on: true, kind: "percent" as const, value: "12.5" };
    // 40 at 13% off is 34.80.
    expect(resultLine(row, first, "EUR")?.after).toBe(3480);
    expect(draftRowsToItemPrices([row], "EUR")).toEqual([{ segmentId: "seg-creators", mode: "PERCENT_OFF", value: 13 }]);
    expect(buildUpsertBody(own("12.5"), "EUR").value).toBe(13);
    const preview = memberPricePreview(own("12.5") as any, { ...blankTier("EUR", 1), price: "40" } as any, 23);
    expect(preview?.net).toBe(3480);
  });

  it("99.6 shows Free and saves 100", () => {
    const first = { name: "Standard", priceMinor: 4000 };
    const row = { segmentId: "seg-creators", on: true, kind: "percent" as const, value: "99.6" };
    expect(resultLine(row, first, "EUR")?.after).toBe(0);
    expect(draftRowsToItemPrices([row], "EUR")[0]?.value).toBe(100);
    expect(buildUpsertBody(own("99.6"), "EUR").value).toBe(100);
    expect(draftRowError(row, first, "EUR")).toBeNull();
    expect(findFirstValidationError([own("99.6")])).toBeNull();
  });

  it("validation judges the saved percent: 100.4 saves 100 (fine), 0.4 saves 0 (refused)", () => {
    const first = { name: "Standard", priceMinor: 4000 };
    expect(draftRowError({ segmentId: "s", on: true, kind: "percent", value: "100.4" }, first, "EUR")).toBeNull();
    expect(draftRowError({ segmentId: "s", on: true, kind: "percent", value: "100.6" }, first, "EUR")).toBe("A discount can go up to 100%.");
    expect(draftRowError({ segmentId: "s", on: true, kind: "percent", value: "0.4" }, first, "EUR")).toBe("Enter a discount above 0.");
    expect(findFirstValidationError([own("0.4")])).toMatch(/between 1 and 100/);
    expect(findFirstValidationError([own("100.4")])).toBeNull();
  });
});

describe("a ticket's own prices in the flat list", () => {
  const own = (o: any) => ({ segmentId: "seg-creators", segmentName: "Creators membership", enabled: true, mode: "PERCENT_OFF", value: "20", priority: "0", ...o });

  it("reads PERCENT_OFF and FLAT_OFF as typed, FREE as 100% off, FIXED_PRICE as the amount off on this ticket", () => {
    expect(ownRowToDraftRow(own({}), 8000, "EUR")).toMatchObject({ on: true, kind: "percent", value: "20" });
    expect(ownRowToDraftRow(own({ mode: "FLAT_OFF", value: "5" }), 8000, "EUR")).toMatchObject({ kind: "amount", value: "5" });
    expect(ownRowToDraftRow(own({ mode: "FREE", value: "" }), 8000, "EUR")).toMatchObject({ kind: "percent", value: "100" });
    // VIP €80 with a fixed €60: €20 off, so members still pay €60.
    expect(ownRowToDraftRow(own({ mode: "FIXED_PRICE", value: "60" }), 8000, "EUR")).toMatchObject({ kind: "amount", value: "20" });
  });

  it("an edit writes PERCENT_OFF or FLAT_OFF back, as typed", () => {
    expect(draftRowToOwnRowPatch({ segmentId: "s", on: true, kind: "amount", value: "20" })).toEqual({ enabled: true, mode: "FLAT_OFF", value: "20" });
    expect(draftRowToOwnRowPatch({ segmentId: "s", on: false, kind: "percent", value: "" })).toEqual({ enabled: false, mode: "PERCENT_OFF", value: "" });
  });

  it("Save refuses an amount off above the ticket's price, but never judges a row left as it was", () => {
    const vip = { name: "VIP", price: "80", currency: "EUR" };
    expect(ownRowsFirstError([own({ mode: "FLAT_OFF", value: "90" })], vip))
      .toBe("Creators membership: VIP is €80, so the discount can go up to €80.");
    expect(ownRowsFirstError([own({ value: "" })], vip)).toBe("Creators membership: Enter a discount above 0.");
    const untouched = own({ mode: "FLAT_OFF", value: "90", initial: { enabled: true, mode: "FLAT_OFF", value: "90", priority: "0" } });
    expect(ownRowsFirstError([untouched], vip)).toBeNull();
  });
});

describe("writes (contract)", () => {
  const endpoint = (fetchImpl: any) => ({
    client: platformClient({ apiBaseUrl: "http://api.test", authHeaders: () => ({}), fetchImpl }),
    communityTag: "pbn",
    eventId: "evt-1",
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
    expect(await saveTierMemberPricingSource(endpoint(f), "tier-1", "OWN")).toEqual({ sentForReview: true });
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

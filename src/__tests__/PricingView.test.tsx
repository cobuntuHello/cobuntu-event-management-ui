import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, within, waitFor } from "@testing-library/react";
import { mockFetch } from "./test-utils";
import { renderWithConfig } from "./test-utils";
import { ManageAccessProvider } from "../lib/manageAccess";
import { PricingView } from "../page/views/PricingView";

/**
 * The Pricing tab: the create wizard's tier list, on the manage page.
 *
 * What these pin, and why each one is here rather than left to review:
 *
 *  1. Money. Tier prices arrive in the SMALLEST UNIT. The first version of
 *     this view read `t.products.price` raw, which renders 2500 as "2500.00"
 *     instead of "25.00" -- a hundredfold error on the one number a seller
 *     looks at. Nothing about the markup looks wrong when that happens.
 *
 *  2. The drill-in contract. Clicking a card must open the editor on THAT
 *     tier, not on the modal's own list. It works because saved tiers reuse
 *     their backend id as `localId`, which is an invariant of
 *     PriceEditModal's loader, not a property of this view -- so it is worth
 *     a test that fails if that loader changes.
 *
 *  3. The read-only gate. A leader of a community that merely CARRIES someone
 *     else's event must not be able to reprice it. The sibling guard
 *     (manageAccess.every-view-is-gated) only proves this file CALLS
 *     useCanEdit; it cannot prove the call changes anything. This does.
 */

// The modal is a large component with its own fetches. Here we only care
// about WHICH tier it was asked to open, so it is replaced by a probe that
// renders the props under test.
// The Discount codes card loads its own list; stubbed so this file's fetch
// assertions see only the calls under test (it has its own test file).
vi.mock("@cobuntu/management-ui-shared", async (orig) => ({ ...(await orig() as any), DiscountCodesSection: () => null }));

vi.mock("../components/PriceEditModal/DonationsSection", () => ({
  DonationsHeading: () => <p>Donations heading</p>,
  DonationsSection: ({ onUpdate, defaultCurrency }: any) => (
    <div data-testid="donations">
      <span data-testid="donations-currency">{defaultCurrency}</span>
      <button type="button" onClick={() => onUpdate({ enabled: true })}>
        toggle-donations
      </button>
    </div>
  ),
}));

vi.mock("../components/PriceEditModal", () => ({
  PriceEditModal: (props: any) => (
    <div data-testid="price-modal">
      <span data-testid="open-tier">{String(props.openTierLocalId ?? "")}</span>
      <span data-testid="open-new">{String(!!props.openNewTier)}</span>
      <span data-testid="member-pricing">{String(!!props.showMemberPricing)}</span>
    </div>
  ),
}));

const EUR = { price: 2500, currency: "EUR" };

function makeEvent(over: Record<string, unknown> = {}) {
  return {
    id: "evt-1",
    communityId: "comm-1",
    tiers: [
      {
        id: "tier-a",
        name: "Early bird",
        capacity: 50,
        publishedAt: "2026-10-01T00:00:00.000Z",
        products: EUR,
        tier_forms: [{ id: "f1" }],
      },
      {
        id: "tier-b",
        name: "Door",
        capacity: null,
        publishedAt: null,
        products: { price: 0, currency: "EUR" },
      },
    ],
    ...over,
  };
}

function renderView(
  { canEdit = true, endedOnly = false, event = makeEvent() }: { canEdit?: boolean; endedOnly?: boolean; event?: any } = {},
) {
  const onUpdate = vi.fn();
  const showToast = vi.fn();
  renderWithConfig(
    <ManageAccessProvider canEdit={canEdit} endedOnly={endedOnly}>
      <PricingView
        event={event}
        communityTag="demo"
        eventId="evt-1"
        onUpdate={onUpdate}
        showToast={showToast}
      />
    </ManageAccessProvider>,
  );
  return { onUpdate, showToast };
}

beforeEach(() => vi.clearAllMocks());

describe("PricingView", () => {
  it("renders a card per tier", () => {
    renderView();
    expect(screen.getByText("Early bird")).toBeTruthy();
    expect(screen.getByText("Door")).toBeTruthy();
  });

  it("converts the price out of the smallest unit", () => {
    renderView();
    // 2500 minor units is 25.00, not 2500.00.
    expect(screen.getByText("€25.00")).toBeTruthy();
    expect(screen.queryByText("€2500.00")).toBeNull();
  });

  it("shows a zero price as an amount (€0.00), never Free", () => {
    renderView();
    expect(screen.getByText("€0.00")).toBeTruthy();
    expect(screen.queryByText("Free")).toBeNull();
  });

  it("surfaces places, form and status on each ticket's row", () => {
    renderView();
    expect(within(screen.getByTestId("pricing-ticket-tier-a")).getByText("50")).toBeTruthy();
    expect(screen.getByText("Unlimited")).toBeTruthy(); // capacity: null
    expect(screen.getByText("Linked")).toBeTruthy();    // tier_forms present
    expect(screen.getByText("Not set")).toBeTruthy();   // no form on tier-b
    expect(screen.getByText("Published")).toBeTruthy();
    expect(screen.getByText("Draft")).toBeTruthy();     // publishedAt: null
  });

  it("opens the editor on the clicked tier, not the modal's list", () => {
    renderView();
    expect(screen.queryByTestId("price-modal")).toBeNull();
    fireEvent.click(screen.getByText("Door"));
    expect(screen.getByTestId("open-tier").textContent).toBe("tier-b");
    expect(screen.getByTestId("open-new").textContent).toBe("false");
  });

  it("asks for a brand new tier via openNewTier, with no target id", () => {
    renderView();
    fireEvent.click(screen.getByText("Add ticket type"));
    expect(screen.getByTestId("open-new").textContent).toBe("true");
    expect(screen.getByTestId("open-tier").textContent).toBe("");
  });

  describe("read-only viewer", () => {
    it("still sees the tiers", () => {
      renderView({ canEdit: false });
      expect(screen.getByText("Early bird")).toBeTruthy();
    });

    it("cannot open a tier", () => {
      renderView({ canEdit: false });
      fireEvent.click(screen.getByText("Early bird"));
      expect(screen.queryByTestId("price-modal")).toBeNull();
    });

    it("is not offered the Add affordance", () => {
      renderView({ canEdit: false });
      expect(screen.queryByText("Add ticket type")).toBeNull();
    });
  });

  describe("member pricing", () => {
    it("is enabled for a community-owned event", () => {
      renderView();
      fireEvent.click(screen.getByText("Door"));
      expect(screen.getByTestId("member-pricing").textContent).toBe("true");
    });

    it("is withheld on a personally-owned event", () => {
      // Segments are community-scoped; MemberPricingService refuses the write
      // on a personal event, so offering the editor would be a dead end.
      renderView({ event: makeEvent({ communityId: null }) });
      fireEvent.click(screen.getByText("Door"));
      expect(screen.getByTestId("member-pricing").textContent).toBe("false");
    });
  });

  it("tolerates an event with no tiers", () => {
    renderView({ event: makeEvent({ tiers: undefined }) });
    expect(screen.getByText("Add ticket type")).toBeTruthy();
  });
});

/**
 * DONATIONS — the other half of the wizard's pricing step.
 *
 * Shipped missing at first: the tab had the tier list and not the donations
 * sidecar, which made it a near-copy of the wizard rather than the same step.
 * These pin the wiring, and specifically that an untouched visit writes
 * NOTHING -- a PUT with a cleared config from someone who only came to look
 * is the expensive mistake here.
 */
describe("PricingView donations", () => {
  it("is a tile for the whole event that opens the donations window", () => {
    renderView();
    const tile = screen.getByTestId("pricing-tile-donations");
    expect(within(tile).getByText("Off")).toBeTruthy();
    expect(within(tile).getByText("Not asked")).toBeTruthy();
    expect(screen.queryByTestId("donations")).toBeNull();
    fireEvent.click(tile);
    expect(screen.getByTestId("donations")).toBeTruthy();
  });

  it("says when and what a donation asks for when it is on", () => {
    renderView({ event: makeEvent({ donationConfig: { enabled: true, mode: "fixed", amounts: [500, 1000], currency: "EUR", moments: { checkout: true, afterEvent: false } } }) });
    const tile = screen.getByTestId("pricing-tile-donations");
    expect(within(tile).getByText("At sign-up")).toBeTruthy();
    expect(within(tile).getByText("€5, €10")).toBeTruthy();
  });

  it("seeds the currency from the first tier", () => {
    renderView();
    fireEvent.click(screen.getByTestId("pricing-tile-donations"));
    expect(screen.getByTestId("donations-currency").textContent).toBe("EUR");
  });

  it("offers no Save until something actually changed", () => {
    renderView();
    fireEvent.click(screen.getByTestId("pricing-tile-donations"));
    expect(screen.queryByText("Save donations")).toBeNull();
  });

  it("Cancel puts back what the event has", () => {
    renderView();
    fireEvent.click(screen.getByTestId("pricing-tile-donations"));
    fireEvent.click(screen.getByText("toggle-donations"));
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.queryByTestId("donations")).toBeNull();
    expect(within(screen.getByTestId("pricing-tile-donations")).getByText("Off")).toBeTruthy();
  });

  it("offers Save once a change is made", () => {
    renderView();
    fireEvent.click(screen.getByTestId("pricing-tile-donations"));
    fireEvent.click(screen.getByText("toggle-donations"));
    expect(screen.getByText("Save donations")).toBeTruthy();
  });

  it("PUTs to the donations endpoint on save", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchMock);
    renderView();
    fireEvent.click(screen.getByTestId("pricing-tile-donations"));
    fireEvent.click(screen.getByText("toggle-donations"));
    fireEvent.click(screen.getByText("Save donations"));
    // The view also reads the event's own sign-up form on mount (T-421), so
    // find the donations write rather than assuming it is the first request.
    await vi.waitFor(() => expect(fetchMock.mock.calls.some(([, i]: any) => i?.method === "PUT")).toBe(true));
    const [url, init] = fetchMock.mock.calls.find(([, i]: any) => i?.method === "PUT")!;
    expect(String(url)).toContain("/events/evt-1/donations");
    expect(init.method).toBe("PUT");
    vi.unstubAllGlobals();
  });

  it("a read-only viewer sees the tile but cannot open it", () => {
    renderView({ canEdit: false });
    const tile = screen.getByTestId("pricing-tile-donations");
    expect(tile.tagName).not.toBe("BUTTON");
    fireEvent.click(tile);
    expect(screen.queryByTestId("donations")).toBeNull();
  });
});

/*
 * The shape the manage page actually receives: core's event read names the
 * ticket product `product` (singular) and the form `hasForm`. The fixtures
 * above use the raw Prisma names, which is how every paid ticket on a real
 * event showed "Free" and every form "Not set" without a test noticing
 * (Food for Thought, 2026-11-13: EUR 30 with a sign-up form).
 */
describe("PricingView on the event read's tier shape", () => {
  const READ_SHAPE = makeEvent({
    tiers: [
      {
        id: "tier-std",
        name: "Standard",
        capacity: 60,
        priceMode: "fixed",
        publishedAt: "2026-11-05T16:47:35.255Z",
        product: { id: "p1", sku: "EVENT_TIER_x", price: 3000, currency: "EUR" },
        hasForm: true,
      },
      {
        id: "tier-pwyw",
        name: "Supporter",
        capacity: null,
        priceMode: "pwyw",
        publishedAt: null,
        product: { id: "p2", sku: "EVENT_TIER_y", price: 1000, currency: "EUR" },
        hasForm: false,
      },
    ],
  });

  it("shows the real price, not Free", () => {
    renderView({ event: READ_SHAPE });
    expect(screen.getByText(/30\.00/)).toBeTruthy();
    expect(screen.queryAllByText("Free")).toHaveLength(0);
  });

  it("says a linked form is linked", () => {
    renderView({ event: READ_SHAPE });
    expect(screen.getAllByText("Linked")).toHaveLength(1);
    expect(screen.getAllByText("Not set")).toHaveLength(1);
  });

  it("calls pay-what-you-want what it is", () => {
    renderView({ event: READ_SHAPE });
    expect(screen.getByText("Pay what you want")).toBeTruthy();
  });

  it("reads a raw one-to-one tier_forms object too", () => {
    renderView({
      event: makeEvent({
        tiers: [{ id: "t", name: "Raw", capacity: null, publishedAt: null, products: EUR, tier_forms: { id: "f1", isActive: true } }],
      }),
    });
    expect(screen.getByText("Linked")).toBeTruthy();
  });
});

/*
 * LAYOUT A (approved 10 Dec): what applies to the whole event first, then the
 * tickets, each of which may override the capacity and the form ("own").
 * The event capacity was reachable only inside the editor's list, which this
 * tab skips; it is now a tile with its own window and its own PUT.
 */
describe("PricingView: for the whole event", () => {
  function routes(cap: { eventCapacity: number | null; taken?: number; ticketsTotal?: number | null }, shared: any = null, put?: (init: any) => unknown) {
    return mockFetch([
      { method: "GET", url: /\/events\/evt-1\/capacity$/, body: { taken: 0, ticketsTotal: null, ...cap } },
      ...(put ? [{ method: "PUT", url: /\/events\/evt-1\/capacity$/, bodyFn: put }] : []),
      { method: "GET", url: /\/shared-form$/, ...(shared ? { body: shared } : { status: 404, body: {} }) },
    ]);
  }

  it("shows the event capacity as a tile, shared by every ticket", async () => {
    routes({ eventCapacity: 120 });
    renderView();
    const tile = await screen.findByTestId("pricing-tile-capacity");
    expect(within(tile).getByText("120 places")).toBeTruthy();
    expect(within(tile).getByText("Shared by every ticket")).toBeTruthy();
  });

  it("without an event capacity, a ticket with no limit says Unlimited and one with a limit carries no own tag", async () => {
    routes({ eventCapacity: null });
    renderView();
    await screen.findByTestId("pricing-tile-capacity");
    expect(within(screen.getByTestId("pricing-ticket-tier-b")).getByText("Unlimited")).toBeTruthy();
    expect(within(screen.getByTestId("pricing-ticket-tier-a")).queryByText("own")).toBeNull();
  });

  it("with an event capacity, a ticket's own limit is tagged own and the others share the event's", async () => {
    routes({ eventCapacity: 120 });
    renderView();
    await screen.findByTestId("pricing-tile-capacity");
    expect(within(screen.getByTestId("pricing-ticket-tier-a")).getByText("own")).toBeTruthy();
    expect(within(screen.getByTestId("pricing-ticket-tier-b")).getByText("Shares the 120")).toBeTruthy();
  });

  it("the capacity window saves through its own endpoint, by the event's id", async () => {
    const put = vi.fn(() => ({ eventCapacity: 80, taken: 0, ticketsTotal: null }));
    const fetchFn = routes({ eventCapacity: 120 }, null, put);
    const { onUpdate, showToast } = renderView();
    fireEvent.click(await screen.findByTestId("pricing-tile-capacity"));
    expect(screen.getByTestId("pricing-capacity-window")).toBeTruthy();
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(put).toHaveBeenCalled());
    const [, init] = fetchFn.mock.calls.find(([, i]: any) => i?.method === "PUT")!;
    expect(JSON.parse(String((init as any).body))).toEqual({ eventCapacity: 120 });
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    expect(showToast).toHaveBeenCalledWith("Event capacity updated");
  });

  it("the sign-up form tile counts its questions and names the tickets with their own", async () => {
    routes({ eventCapacity: null }, {
      formData: { fields: [{ type: "TEXT", label: "Company" }, { type: "SEPARATOR", label: "" }, { type: "TEXT", label: "Role" }] },
      ownFormTierIds: ["tier-b"],
    });
    renderView();
    const tile = await screen.findByTestId("event-form-row");
    expect(within(tile).getByText("2 questions")).toBeTruthy();
    expect(within(tile).getByText("Door has its own")).toBeTruthy();
    const door = screen.getByTestId("pricing-ticket-tier-b");
    expect(within(door).getByText("Its own")).toBeTruthy();
    expect(within(door).getByText("own")).toBeTruthy();
    expect(within(screen.getByTestId("pricing-ticket-tier-a")).getByText("Event form")).toBeTruthy();
  });

  it("colours each icon by what it means", async () => {
    routes({ eventCapacity: 120 });
    renderView();
    const well = (await screen.findByTestId("pricing-tile-capacity")).querySelector("span[aria-hidden]") as HTMLElement;
    expect(well.style.color).toMatch(/#16a34a|rgb\(22, 163, 74\)/);
    const donations = screen.getByTestId("pricing-tile-donations").querySelector("span[aria-hidden]") as HTMLElement;
    expect(donations.style.color).toMatch(/#e11d48|rgb\(225, 29, 72\)/);
  });
});

describe("PricingView on an event that has ended", () => {
  it("says why it is locked, and nothing opens", async () => {
    mockFetch([
      { method: "GET", url: /\/events\/evt-1\/capacity$/, body: { eventCapacity: null, taken: 3, ticketsTotal: null } },
      { method: "GET", url: /\/shared-form$/, status: 404, body: {} },
    ]);
    renderView({ canEdit: false, endedOnly: true });
    expect(screen.getByTestId("pricing-ended-note").textContent).toContain("This event has ended");
    // Still reads what the event had, for the record.
    const cap = await screen.findByTestId("pricing-tile-capacity");
    expect(cap.tagName).not.toBe("BUTTON");
    expect(screen.queryByText("Add ticket type")).toBeNull();
    expect(screen.getByText(/^What buyers could pick\. Every ticket is priced in /)).toBeTruthy();
    expect(screen.getByTestId("pricing-ticket-tier-a").tagName).not.toBe("BUTTON");
  });

  it("looks locked: tiles and ticket rows go clear and fade to grey", async () => {
    mockFetch([
      { method: "GET", url: /\/events\/evt-1\/capacity$/, body: { eventCapacity: 40, taken: 3, ticketsTotal: null } },
      { method: "GET", url: /\/shared-form$/, status: 404, body: {} },
    ]);
    renderView({ canEdit: false, endedOnly: true });
    const cap = await screen.findByTestId("pricing-tile-capacity");
    expect(cap.getAttribute("data-locked")).toBe("true");
    expect(cap.style.background).toBe("transparent");
    expect((cap.firstElementChild as HTMLElement).style.filter).toBe("grayscale(1)");
    const row = screen.getByTestId("pricing-ticket-tier-a");
    expect(row.getAttribute("data-locked")).toBe("true");
    expect((row.firstElementChild as HTMLElement).style.opacity).toBe("0.55");
    expect(screen.getByTestId("pricing-ticket-list").style.background).toBe("transparent");
  });

  it("a host who can edit sees nothing locked", async () => {
    mockFetch([
      { method: "GET", url: /\/events\/evt-1\/capacity$/, body: { eventCapacity: 40, taken: 0, ticketsTotal: null } },
      { method: "GET", url: /\/shared-form$/, status: 404, body: {} },
    ]);
    renderView();
    const cap = await screen.findByTestId("pricing-tile-capacity");
    expect(cap.getAttribute("data-locked")).toBeNull();
    expect(screen.getByTestId("pricing-ticket-tier-a").getAttribute("data-locked")).toBeNull();
  });

  it("sets its section headings in the body font, not the community's heading font", () => {
    const { container } = { container: document.body };
    renderView();
    const css = Array.from(container.querySelectorAll("style")).map((x) => x.textContent).join("");
    expect(css).toContain(".emui-pricing h2{font-family:var(--body-font)");
  });

  it("a community that only carries the event sees no ended note", () => {
    renderView({ canEdit: false });
    expect(screen.queryByTestId("pricing-ended-note")).toBeNull();
  });
});

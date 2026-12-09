/**
 * The Communities tab (feat/manage-page-redesign).
 *
 * One row per community already associated with the event, from the overview
 * read, which the backend scopes by who asks: a leader of a community that only
 * carries the event gets its row alone, because commissions are private.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithConfig } from "./test-utils";
import { CommunitiesView, communityRows, grossShareOf, type CommunityListingRow } from "../page/views/CommunitiesView";

const row = (over: Partial<CommunityListingRow>): CommunityListingRow => ({
  listingId: "l", communityId: "c", communityName: "C", communityTag: "c", communityIcon: null,
  status: "ACTIVE", commissionRate: null, approvedAt: null, views: 0, signups: 0, sold: 0, gross: 0, ...over,
});

const ih = row({ listingId: "l-ih", communityId: "c-ih", communityName: "Impact Hub Lisboa", communityTag: "ih", approvedAt: "2026-11-01T00:00:00Z", views: 802, signups: 105, sold: 98, gross: 1960 });
const sc = row({ listingId: "l-sc", communityId: "c-sc", communityName: "Surf Club Ericeira", communityTag: "sc", approvedAt: "2026-11-18T00:00:00Z", commissionRate: 20, views: 318, signups: 32, sold: 30, gross: 600 });
const nh = row({ listingId: "l-nh", communityId: "c-nh", communityName: "Nomad House Porto", communityTag: "nh", approvedAt: "2026-11-24T00:00:00Z", commissionRate: 45, views: 164, signups: 14, sold: 14, gross: 280 });
const pending = row({ listingId: "l-p", communityId: "c-p", communityName: "Waiting Club", status: "PENDING" });

const event = { id: "e1", slug: "founders-breakfast", communityId: "c-ih" };
const respond = (body: unknown, ok = true) => {
  global.fetch = vi.fn().mockResolvedValue({ ok, json: async () => body }) as any;
};
const view = (config: Record<string, unknown> = {}) =>
  renderWithConfig(<CommunitiesView event={event} communityTag="ih" onUpdate={vi.fn()} showToast={vi.fn()} />, { config });

beforeEach(() => vi.restoreAllMocks());

describe("which rows", () => {
  it("only communities already associated, the owner first", () => {
    expect(communityRows([sc, pending, nh, ih], "c-ih").map((r) => r.listingId)).toEqual(["l-ih", "l-sc", "l-nh"]);
  });
  it("keeps a paused listing", () => {
    expect(communityRows([row({ status: "PAUSED" })], null)).toHaveLength(1);
  });
});

describe("their gross share", () => {
  it("is the backend's sum when it sends one", () => {
    expect(grossShareOf({ ...sc, communityGrossShare: 118.4 })).toBe(118.4);
  });
  it("else the gross at the agreed rate (a percentage)", () => {
    expect(grossShareOf(sc)).toBe(120);
    expect(grossShareOf(nh)).toBe(126);
  });
  it("is nothing without a rate", () => {
    expect(grossShareOf(ih)).toBeNull();
  });
});

describe("the table", () => {
  it("reads the event's overview and shows each community's numbers", async () => {
    respond({ viewerRole: "community-leader", money: { currency: "EUR" }, listings: [sc, nh, ih, pending] });
    view();
    const surf = (await screen.findByText("Surf Club Ericeira")).closest("[role=row]") as HTMLElement;
    expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining("/api/events/e1/overview"), expect.anything());
    expect(within(surf).getByText("318")).toBeInTheDocument();
    expect(within(surf).getByText("32")).toBeInTheDocument();
    expect(within(surf).getByText("30 sold")).toBeInTheDocument();
    expect(within(surf).getByText("20%")).toBeInTheDocument();
    expect(within(surf).getByText("€120")).toBeInTheDocument();
    expect(screen.queryByText("Waiting Club")).toBeNull();
  });

  it("the owner's row has no commission and no share", async () => {
    respond({ listings: [ih, sc] });
    view();
    const owner = (await screen.findByText("Impact Hub Lisboa")).closest("[role=row]") as HTMLElement;
    expect(within(owner).getByText("Owner")).toBeInTheDocument();
    expect(within(owner).getAllByText("None")).toHaveLength(2);
  });

  it("adds up every community, the owner's share counting nothing", async () => {
    respond({ listings: [ih, sc, nh] });
    view();
    const total = (await screen.findByText("All communities")).closest("[role=row]") as HTMLElement;
    expect(within(total).getByText("1,284")).toBeInTheDocument();
    expect(within(total).getByText("151")).toBeInTheDocument();
    expect(within(total).getByText("142 sold")).toBeInTheDocument();
    expect(within(total).getByText("€246")).toBeInTheDocument();
  });

  it("shows given tickets once the backend sends them", async () => {
    respond({ listings: [{ ...ih, given: 7 }, { ...sc, given: 2 }] });
    view();
    const surf = (await screen.findByText("Surf Club Ericeira")).closest("[role=row]") as HTMLElement;
    expect(within(surf).getByText("2 given")).toBeInTheDocument();
    expect(within(screen.getByText("All communities").closest("[role=row]") as HTMLElement).getByText("9 given")).toBeInTheDocument();
  });

  it("does not invent given tickets an older backend did not send", async () => {
    respond({ listings: [ih, sc] });
    view();
    await screen.findByText("Surf Club Ericeira");
    expect(screen.queryByText(/given/)).toBeNull();
  });
});

describe("who sees what", () => {
  it("the owner side is told the terms are private to each community", async () => {
    respond({ viewerRole: "community-leader", listings: [ih, sc] });
    view();
    expect(await screen.findByText(/Terms stay between Impact Hub Lisboa and each community/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add a community or review requests" })).toBeInTheDocument();
  });

  it("a carrying community's leader is told they see only theirs, and gets no listing manager", async () => {
    respond({ viewerRole: "carrier", listings: [sc] });
    view();
    expect(await screen.findByText("You see only your community's numbers. Each community's terms are private.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /add a community/i })).toBeNull();
  });

  // T-506 fair trade: a carrier sees who else sells the event, name and icon
  // only (the event read already trims those rows), and cannot open them.
  it("a carrier sees the other live communities by name and icon, nothing to open", async () => {
    respond({ viewerRole: "carrier", listings: [sc] });
    const listingManageUrl = vi.fn(() => "/x");
    const carried = {
      ...event,
      communities: [
        { id: null, otherCommunity: true, status: "ACTIVE", communityId: "c-ih", community: { id: "c-ih", name: "Impact Hub Lisboa", iconUrl: "https://cdn.test/ih.png" } },
        { id: "l-sc", status: "ACTIVE", communityId: "c-sc", community: { id: "c-sc", name: "Surf Club Ericeira", iconUrl: null } },
        { id: null, otherCommunity: true, status: "ACTIVE", communityId: "c-nh", community: { id: "c-nh", name: "Nomad House Porto", iconUrl: null } },
      ],
    };
    renderWithConfig(<CommunitiesView event={carried} communityTag="sc" onUpdate={vi.fn()} showToast={vi.fn()} />, { config: { listingManageUrl } });
    const also = await screen.findByTestId("also-selling");
    expect(within(also).getByText("Also sold by 2 other communities")).toBeInTheDocument();
    expect(within(also).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Impact Hub Lisboa", "NHNomad House Porto"]);
    expect(within(also).queryByRole("link")).toBeNull();
    expect(within(also).queryByText(/%/)).toBeNull();
    // Their numbers never appear: only the carrier's own row is in the table.
    expect(screen.getAllByRole("row").filter((r) => r.classList.contains("emui-cm-card"))).toHaveLength(1);
  });

  it("the owner side gets no name-only list (it has the full table)", async () => {
    respond({ viewerRole: "community-leader", listings: [ih, sc] });
    renderWithConfig(<CommunitiesView event={{ ...event, communities: [{ status: "ACTIVE", communityId: "c-x", community: { name: "X" } }] }} communityTag="ih" onUpdate={vi.fn()} showToast={vi.fn()} />);
    await screen.findByText("Surf Club Ericeira");
    expect(screen.queryByTestId("also-selling")).toBeNull();
  });
});

describe("a row opens its listing", () => {
  it("links to the page the app names, and navigates in the app", async () => {
    respond({ listings: [ih, sc] });
    const navigate = vi.fn();
    const listingManageUrl = vi.fn(({ eventSlug, listingId }) => `/events/${eventSlug}/manage/listing/${listingId}`);
    view({ navigate, listingManageUrl });
    const surf = (await screen.findByText("Surf Club Ericeira")).closest("a") as HTMLAnchorElement;
    expect(surf.getAttribute("href")).toBe("/events/founders-breakfast/manage/listing/l-sc");
    await userEvent.setup().click(surf);
    expect(navigate).toHaveBeenCalledWith("/events/founders-breakfast/manage/listing/l-sc");
  });

  it("is not a link when the app names no page", async () => {
    respond({ listings: [ih, sc] });
    view();
    await screen.findByText("Surf Club Ericeira");
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });
});

describe("loading and failure", () => {
  it("says so when the numbers cannot be read", async () => {
    respond({}, false);
    view();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("The numbers could not be loaded"));
  });
  it("says so when nobody sells it yet", async () => {
    respond({ listings: [pending] });
    view();
    expect(await screen.findByText("No community sells this event yet.")).toBeInTheDocument();
  });
});

describe("the listing manager under the table", () => {
  it("is the host app's when it passes one", async () => {
    respond({ viewerRole: "owner", listings: [ih, sc] });
    renderWithConfig(
      <CommunitiesView event={event} communityTag="ih" onUpdate={vi.fn()} showToast={vi.fn()} manageSlot={<p>App listing manager</p>} />,
    );
    await userEvent.setup().click(await screen.findByRole("button", { name: "Add a community or review requests" }));
    expect(screen.getByText("App listing manager")).toBeInTheDocument();
  });
});


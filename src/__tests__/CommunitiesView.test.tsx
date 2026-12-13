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

describe("the rows", () => {
  it("reads the event's overview and shows each community's figures, conversion first", async () => {
    respond({ viewerRole: "community-leader", money: { currency: "EUR" }, listings: [sc, nh, ih, pending] });
    view();
    const surf = (await screen.findByText("Surf Club Ericeira")).closest("[role=listitem]") as HTMLElement;
    expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining("/api/events/e1/overview"), expect.anything());
    // 32 sign-ups of 318 views.
    expect(within(surf).getByTestId("community-conversion")).toHaveTextContent("10.1%conversion");
    expect(within(surf).getByText("318")).toBeInTheDocument();
    expect(within(surf).getByText("32")).toBeInTheDocument();
    expect(within(surf).getByText("30")).toBeInTheDocument();
    expect(within(surf).getByText("Sells it at 20% · €120 so far")).toBeInTheDocument();
    expect(screen.queryByText("Waiting Club")).toBeNull();
    expect(screen.getByText("Where this event is sold.")).toBeInTheDocument();
  });

  it("a dash for conversion when nobody viewed it from there", async () => {
    respond({ listings: [{ ...ih, views: 0, signups: 0 }] });
    view();
    const owner = (await screen.findByText("Impact Hub Lisboa")).closest("[role=listitem]") as HTMLElement;
    expect(within(owner).getByTestId("community-conversion")).toHaveTextContent("—conversion");
  });

  it("the owner's row says once that it pays no commission", async () => {
    respond({ listings: [ih, sc] });
    view();
    const owner = (await screen.findByText("Impact Hub Lisboa")).closest("[role=listitem]") as HTMLElement;
    expect(within(owner).getByText("Owns it, no commission")).toBeInTheDocument();
    expect(screen.queryByText("None")).toBeNull();
  });

  it("puts given tickets beside sold once the backend sends them", async () => {
    respond({ listings: [{ ...ih, given: 7 }, { ...sc, given: 2 }] });
    view();
    const surf = (await screen.findByText("Surf Club Ericeira")).closest("[role=listitem]") as HTMLElement;
    expect(within(surf).getByText("· 2 given")).toBeInTheDocument();
  });

  it("does not invent given tickets an older backend did not send", async () => {
    respond({ listings: [ih, sc] });
    view();
    await screen.findByText("Surf Club Ericeira");
    expect(screen.queryByText(/given/)).toBeNull();
  });

  it("has no table header, no total and no Add a community button", async () => {
    respond({ viewerRole: "owner", listings: [ih, sc] });
    renderWithConfig(<CommunitiesView event={event} communityTag="ih" onUpdate={vi.fn()} showToast={vi.fn()} manageSlot={<p>App listing manager</p>} />);
    await screen.findByText("Surf Club Ericeira");
    expect(screen.queryByRole("columnheader")).toBeNull();
    expect(screen.queryByText("All communities")).toBeNull();
    expect(screen.queryByRole("button", { name: /add a community/i })).toBeNull();
    expect(screen.queryByText("App listing manager")).toBeNull();
  });
});

describe("who sees what", () => {
  it("the owner side is told each community sees only its own row, once two sell it", async () => {
    respond({ viewerRole: "community-leader", listings: [ih, sc] });
    view();
    expect(await screen.findByText("Each community sees only its own row and terms.")).toBeInTheDocument();
  });

  it("no terms line with one community", async () => {
    respond({ viewerRole: "community-leader", listings: [ih] });
    view();
    await screen.findByText("Impact Hub Lisboa");
    expect(screen.queryByText("Each community sees only its own row and terms.")).toBeNull();
  });

  it("a carrying community's leader is told they see only theirs", async () => {
    respond({ viewerRole: "carrier", listings: [sc] });
    view();
    expect(await screen.findByText("You see only your community's numbers. Each community's terms are private.")).toBeInTheDocument();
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
    // Their numbers never appear: only the carrier's own row is listed.
    expect(screen.getAllByTestId("community-conversion")).toHaveLength(1);
  });

  it("the owner side gets no name-only list (it has the full rows)", async () => {
    respond({ viewerRole: "community-leader", listings: [ih, sc] });
    renderWithConfig(<CommunitiesView event={{ ...event, communities: [{ status: "ACTIVE", communityId: "c-x", community: { name: "X" } }] }} communityTag="ih" onUpdate={vi.fn()} showToast={vi.fn()} />);
    await screen.findByText("Surf Club Ericeira");
    expect(screen.queryByTestId("also-selling")).toBeNull();
  });
});

describe("a row opens its listing", () => {
  it("links to the page the app names, says Manage listing, and navigates in the app", async () => {
    respond({ listings: [ih, sc] });
    const navigate = vi.fn();
    const listingManageUrl = vi.fn(({ eventSlug, listingId }) => `/events/${eventSlug}/manage/listing/${listingId}`);
    view({ navigate, listingManageUrl });
    const surf = (await screen.findByText("Surf Club Ericeira")).closest("a") as HTMLAnchorElement;
    expect(surf.getAttribute("href")).toBe("/events/founders-breakfast/manage/listing/l-sc");
    expect(surf).toHaveTextContent("Manage listing");
    await userEvent.setup().click(surf);
    expect(navigate).toHaveBeenCalledWith("/events/founders-breakfast/manage/listing/l-sc");
  });

  it("is announced as a link, inside its list item (not a list item instead of a link)", async () => {
    respond({ listings: [ih, sc] });
    const listingManageUrl = ({ eventSlug, listingId }: any) => `/events/${eventSlug}/manage/listing/${listingId}`;
    view({ navigate: vi.fn(), listingManageUrl });
    const link = await screen.findByRole("link", { name: /Surf Club Ericeira/ });
    expect(link.closest("[role=listitem]")).not.toBeNull();
    expect(link.getAttribute("role")).toBeNull();
  });

  it("is not a link when the app names no page", async () => {
    respond({ listings: [ih, sc] });
    view();
    await screen.findByText("Surf Club Ericeira");
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryByText("Manage listing")).toBeNull();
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

/*
 * List it here: the community whose app the host is on (the user, 11 Dec
 * 2026). The card, or the row once asked, sits above the rows; the rows then
 * go under "Also sold by".
 */
describe("list it here", () => {
  const fsc = { tag: "fsc", name: "Finance Social Club", iconUrl: null };
  const transport = () => ({
    packages: vi.fn().mockResolvedValue([]),
    categories: vi.fn().mockResolvedValue([]),
    request: vi.fn().mockResolvedValue({ ok: true, listingId: "l-new" }),
    selfList: vi.fn().mockResolvedValue({ ok: true, listingId: "l-new" }),
  });
  const future = { ...event, name: "Morning Markets Club", startDate: "2099-01-14T18:00:00Z", tiers: [] };
  const listHere = (over: Record<string, unknown> = {}) => ({ community: fsc, canSelfList: false, transport: transport(), viewUrl: "https://app.test/events/mmc", ...over });
  const fscPending = row({ listingId: "l-fsc", communityId: "c-fsc", communityName: "Finance Social Club", communityTag: "fsc", status: "PENDING", requestedAt: "2026-12-11T10:00:00Z", packageName: "Package B", commissionRate: 15 });

  it("offers the card when the community you are on does not sell it, the others under Also sold by", async () => {
    respond({ viewerRole: "owner", listings: [sc] });
    renderWithConfig(<CommunitiesView event={future} communityTag="fsc" onUpdate={vi.fn()} showToast={vi.fn()} listHere={listHere()} />);
    expect(await screen.findByText("Not sold in Finance Social Club yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ask to list it here/ })).toBeInTheDocument();
    expect(screen.getByText("Also sold by")).toBeInTheDocument();
    expect(screen.getByText("Surf Club Ericeira")).toBeInTheDocument();
  });

  it("offers the card alone when nobody sells it yet", async () => {
    respond({ viewerRole: "owner", listings: [] });
    renderWithConfig(<CommunitiesView event={future} communityTag="fsc" onUpdate={vi.fn()} showToast={vi.fn()} listHere={listHere()} />);
    expect(await screen.findByText("Not sold in Finance Social Club yet")).toBeInTheDocument();
    expect(screen.getByText("No community sells this event yet.")).toBeInTheDocument();
    expect(screen.queryByText("Also sold by")).toBeNull();
  });

  it("lists it now for someone who runs the community's listings", async () => {
    respond({ viewerRole: "owner", listings: [] });
    renderWithConfig(<CommunitiesView event={future} communityTag="fsc" onUpdate={vi.fn()} showToast={vi.fn()} listHere={listHere({ canSelfList: true })} />);
    expect(await screen.findByText("List it in Finance Social Club")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: /List it here/ }));
    expect(await screen.findByTestId("list-here-flow")).toBeInTheDocument();
  });

  it("opens the listing steps full screen and reloads the rows once asked", async () => {
    respond({ viewerRole: "owner", listings: [] });
    const tr = transport();
    const onUpdate = vi.fn();
    renderWithConfig(<CommunitiesView event={future} communityTag="fsc" onUpdate={onUpdate} showToast={vi.fn()} listHere={listHere({ transport: tr })} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Ask to list it here/ }));
    const ask = await screen.findByRole("button", { name: "Request listing" });
    await waitFor(() => expect(ask).not.toBeDisabled());
    await user.click(ask);
    expect(tr.request).toHaveBeenCalledWith({ packageId: null, categoryId: null });
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    expect((global.fetch as any).mock.calls.filter((c: any[]) => String(c[0]).includes("/overview")).length).toBeGreaterThan(1);
  });

  it("after asking, the whole row opens Manage listing", async () => {
    respond({ viewerRole: "owner", listings: [fscPending, sc] });
    const navigate = vi.fn();
    const listingManageUrl = vi.fn(({ listingId }) => `/events/mmc/manage/listing/${listingId}`);
    renderWithConfig(<CommunitiesView event={future} communityTag="fsc" onUpdate={vi.fn()} showToast={vi.fn()} listHere={listHere()} />, { config: { navigate, listingManageUrl } });
    const status = await screen.findByTestId("list-here-status");
    expect(status).toHaveAttribute("data-state", "waiting");
    expect(within(status).getByText("Waiting for Finance Social Club")).toBeInTheDocument();
    const link = within(status).getByRole("link");
    expect(link).toHaveAttribute("href", "/events/mmc/manage/listing/l-fsc");
    expect(link).toHaveTextContent("Manage listing");
    expect(screen.queryByRole("button", { name: /Ask to list it here/ })).toBeNull();
    expect(screen.getByText("Also sold by")).toBeInTheDocument();
  });

  it("says they said no, and the row still opens the listing", async () => {
    respond({ viewerRole: "owner", listings: [{ ...fscPending, status: "REVOKED" }] });
    renderWithConfig(<CommunitiesView event={future} communityTag="fsc" onUpdate={vi.fn()} showToast={vi.fn()} listHere={listHere()} />, { config: { listingManageUrl: () => "/l" } });
    expect(await screen.findByText("Finance Social Club said no")).toBeInTheDocument();
  });

  it("shows nothing extra once it sells there: it is one of the rows", async () => {
    respond({ viewerRole: "owner", listings: [{ ...fscPending, status: "ACTIVE", approvedAt: "2026-12-12T00:00:00Z" }] });
    renderWithConfig(<CommunitiesView event={future} communityTag="fsc" onUpdate={vi.fn()} showToast={vi.fn()} listHere={listHere()} />);
    await screen.findByText("Finance Social Club");
    expect(screen.queryByTestId("list-here-card")).toBeNull();
    expect(screen.queryByTestId("list-here-status")).toBeNull();
    expect(screen.queryByText("Also sold by")).toBeNull();
  });

  it("offers nothing on a past event, to a read-only viewer, or to a carrier", async () => {
    respond({ viewerRole: "owner", listings: [] });
    const { unmount } = renderWithConfig(<CommunitiesView event={{ ...future, startDate: "2020-01-01T10:00:00Z", endDate: "2020-01-01T12:00:00Z" }} communityTag="fsc" onUpdate={vi.fn()} showToast={vi.fn()} listHere={listHere()} />);
    await screen.findByText("No community sells this event yet.");
    expect(screen.queryByTestId("list-here-card")).toBeNull();
    unmount();
    respond({ viewerRole: "owner", listings: [] });
    const second = renderWithConfig(<CommunitiesView event={future} communityTag="fsc" onUpdate={vi.fn()} showToast={vi.fn()} listHere={listHere()} canEdit={false} />);
    await screen.findByText("No community sells this event yet.");
    expect(screen.queryByTestId("list-here-card")).toBeNull();
    second.unmount();
    respond({ viewerRole: "carrier", listings: [sc] });
    renderWithConfig(<CommunitiesView event={future} communityTag="fsc" onUpdate={vi.fn()} showToast={vi.fn()} listHere={listHere()} />);
    await screen.findByText("Surf Club Ericeira");
    expect(screen.queryByTestId("list-here-card")).toBeNull();
  });
});

describe("Pause listings (T-517)", () => {
  const paused = { ...sc, status: "PAUSED" };

  it("is offered above the rows and opens a confirmation naming what it pauses", async () => {
    const user = userEvent.setup();
    respond({ listings: [ih, sc, { ...nh, status: "PAUSED" }] });
    view();
    const button = await screen.findByTestId("pause-listings");
    expect(button).toHaveTextContent("Pause listings");
    expect((button as HTMLButtonElement).disabled).toBe(false);
    await user.click(button);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Pauses all 2 listings")).toBeInTheDocument();
    expect(within(dialog).getByText("Everyone keeps their place")).toBeInTheDocument();
    expect(within(dialog).queryByText("Nomad House Porto")).toBeNull();
  });

  it("is disabled when nothing is on sale", async () => {
    respond({ listings: [{ ...ih, status: "PAUSED" }, paused] });
    view();
    const button = (await screen.findByTestId("pause-listings")) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.title).toBe("No listing is on sale");
  });

  it("is not offered to a community that only carries the event", async () => {
    respond({ viewerRole: "carrier", listings: [sc] });
    view();
    await screen.findByText("Surf Club Ericeira");
    expect(screen.queryByTestId("pause-listings")).toBeNull();
  });

  it("posts pause-all and reloads the rows", async () => {
    const user = userEvent.setup();
    const showToast = vi.fn();
    const onUpdate = vi.fn();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/pause-all")) return { ok: true, json: async () => ({ paused: ["l-ih", "l-sc"], failed: [] }) };
      return { ok: true, json: async () => ({ listings: [ih, sc] }) };
    });
    global.fetch = fetchMock as any;
    renderWithConfig(<CommunitiesView event={event} communityTag="ih" onUpdate={onUpdate} showToast={showToast} />);
    await user.click(await screen.findByTestId("pause-listings"));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Pause listings" }));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith("2 listings paused"));
    const call = fetchMock.mock.calls.find(([u]) => String(u).includes("/pause-all"))!;
    expect(call[0]).toMatch(/\/api\/event-listings\/event\/e1\/pause-all$/);
    expect(call[1]?.method).toBe("POST");
    expect(onUpdate).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

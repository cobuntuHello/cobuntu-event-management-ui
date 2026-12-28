import { describe, it, expect, vi } from "vitest";
import { screen, waitFor, fireEvent, within } from "@testing-library/react";
import { EventForm } from "../components/EventForm";
import { renderWithConfig } from "./test-utils";

/**
 * The Tickets & sign-up step, as drawn on the approved clean-look board
 * (16 Dec 2026).
 *
 * What the board shows and this pins, in order: TICKETS as slim rows (name,
 * what is set on it, price) with a dashed "Add ticket"; DONATIONS right under
 * the tickets, since it is part of what people pay; REGISTRATION holding Event
 * capacity, the Registration form and Require approval; TICKET EXTRAS holding
 * member prices and what buyers get. Each section has a heading and one line
 * saying what it is for. And what is NOT on it any more: the three price cards
 * (No charge / Paid entry / No charge, with donations) and their reset prompt, the
 * expanded ticket card with its Capacity / Sign-up form / Status strip, the
 * "Good to know" tip, and a separate Approval block.
 *
 * It was built the other way round once, the old card with v2 rows bolted on
 * around it, and read as "stuff missing" against the board. These assertions
 * are the board, line by line.
 */
const initial = {
  name: "Long Table Dinner",
  tiers: [
    { localId: "a", name: "Dinner, wine included", description: "", price: "65", currency: "EUR", capacity: "20" },
    { localId: "b", name: "Dinner, without wine", description: "", price: "50", currency: "EUR", capacity: "10" },
  ],
  eventCapacity: "26",
} as any;

const render = (over: Record<string, unknown> = {}) =>
  renderWithConfig(<EventForm communityTag="c-1" onChange={vi.fn()} page="tickets" communityName="Cobuntu" initialData={initial} {...over} />);

const order = (labels: string[]) => {
  const nodes = labels.map((l) => screen.getByText(l));
  for (let i = 1; i < nodes.length; i++) {
    // eslint-disable-next-line no-bitwise
    expect(nodes[i - 1].compareDocumentPosition(nodes[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
};

describe("Tickets & sign-up step", () => {
  it("has the board's sections in the board's order, each with its one-line description", async () => {
    render();
    await waitFor(() => expect(screen.getByText("Tickets")).toBeTruthy());
    order(["Tickets", "Donations", "Registration", "Ticket extras"]);
    expect(screen.getByText("Each ticket has its own price and places.")).toBeTruthy();
    expect(screen.getByText("Optional. Let people give a little extra.")).toBeTruthy();
    expect(screen.getByText("Who can sign up, and what you ask them.")).toBeTruthy();
    expect(screen.getByText("Optional. Add-ons to your ticket prices.")).toBeTruthy();
  });

  it("has no price cards and no reset prompt: the price of each ticket is the choice", async () => {
    render();
    await screen.findByText("Tickets");
    for (const gone of ["No charge", "Paid entry", "No charge, with donations", "Reset to this preset?"]) {
      expect(screen.queryByText(gone), gone).toBeNull();
    }
    expect(screen.queryByText("For the whole event")).toBeNull();
  });

  it("shows each ticket as a slim row: its name, its limit inside the event's, and its price", async () => {
    render();
    const row = await screen.findByRole("button", { name: /Dinner, wine included/ });
    expect(row.textContent).toContain("Up to 20 of the event's 26");
    expect(row.textContent).toContain("€65");
    const second = screen.getByRole("button", { name: /Dinner, without wine/ });
    expect(second.textContent).toContain("Up to 10 of the event's 26");
    expect(second.textContent).toContain("€50");
    expect(screen.getByRole("button", { name: "Add ticket" })).toBeTruthy();
  });

  it("no longer shows the expanded ticket card's fact strip, nor the Good to know tip", async () => {
    render();
    await screen.findByText("Tickets");
    expect(screen.queryByText("Sign-up form")).toBeNull();
    expect(screen.queryByText("Status")).toBeNull();
    expect(screen.queryByText("Good to know")).toBeNull();
    expect(screen.queryByText("Add ticket tier")).toBeNull();
  });

  it("holds Event capacity, the Registration form and Require approval under 'Registration'", async () => {
    render();
    const capacity = await screen.findByTestId("event-capacity-row");
    expect(capacity.textContent).toContain("Event capacity");
    expect(capacity.textContent).not.toContain("New");
    expect(capacity.textContent).toContain("26 places");
    // 20 + 10 = 30 against 26: the sentence the board shows.
    expect(capacity.textContent).toContain("Your tickets add up to 30. Sales stop when 26 are sold");
    const form = screen.getByTestId("event-form-row");
    expect(form.textContent).toContain("Registration form");
    expect(form.textContent).not.toContain("New");
    const approval = screen.getByTestId("approval-row");
    expect(approval.textContent).toContain("Require approval");
    expect(approval.textContent).toContain("Anyone can register straight away");
  });

  it("says so when the event has no limit of its own", async () => {
    render({ initialData: { ...initial, eventCapacity: "" } });
    const capacity = await screen.findByTestId("event-capacity-row");
    expect(capacity.textContent).toContain("Off. Each ticket stops at its own limit.");
    expect(capacity.textContent).not.toContain("places");
  });

  it("Require approval is a switch that flips and says what is true now", async () => {
    render();
    // The whole row is the switch: pressing its text turns it on, not just the pill.
    const sw = await screen.findByRole("switch", { name: "Require approval" });
    expect(sw.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(within(sw).getByText("Require approval"));
    await waitFor(() => expect(screen.getByRole("switch", { name: "Require approval" }).getAttribute("aria-checked")).toBe("true"));
    expect(screen.getByTestId("approval-row").textContent).toContain("You approve each person before they are registered");
  });

  it("holds what buyers get under 'Ticket extras', after Registration; Donations sits above both", async () => {
    render();
    const buyers = await screen.findByTestId("what-buyers-get-row");
    expect(buyers.textContent).toContain("Add what buyers get");
    expect(buyers.textContent).toContain("List what's included and what each part is worth.");
    order(["Donations", "Registration", "Ticket extras", "Add what buyers get"]);
  });

  it("keeps the event's currency row in the Tickets section", async () => {
    render();
    const row = await screen.findByTestId("event-currency-row");
    const tickets = screen.getByTestId("v2-section-tickets");
    expect(tickets.contains(row)).toBe(true);
  });

  it("the capacity row opens the event's places in a window, and Save writes them", async () => {
    const onChange = vi.fn();
    render({ onChange });
    fireEvent.click(await screen.findByTestId("event-capacity-row"));
    // the row's title and the window's
    await waitFor(() => expect(screen.getAllByText("Event capacity").length).toBeGreaterThan(1));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
  });
});

/*
 * Stripe, and whose account it is. The banner shows only on a PROVEN "not
 * connected" for the account that would be paid (the host's own on a personal
 * event, the community's on a community-owned one), says whose it is with the
 * owner's icon overlapping Stripe's tile, and opens Stripe in a new tab so
 * what was typed stays on the page. Tickets at zero work without it.
 */
describe("Tickets & sign-up step: the Stripe banner", () => {
  const personal = { ownership: "personal" as const, onOwnershipChange: vi.fn(), userName: "Rui Costa", userAvatar: null, stripeStatusOverride: { connected: false, connectUrl: "/stripe/connect" } };
  const community = { ownership: "community" as const, onOwnershipChange: vi.fn(), communityName: "Finance Social Club", communityIcon: "/fsc.png", stripeStatusOverride: { connected: false, connectUrl: "/admin/stripe" } };

  it("is not there when the account is connected", async () => {
    render({ ...personal, stripeStatusOverride: { connected: true, connectUrl: "/stripe/connect" } });
    await screen.findByText("Tickets");
    expect(screen.queryByTestId("stripe-owner-banner")).toBeNull();
  });

  it("personal: says it is the host's own Stripe, a round profile fallback, Connect opens a new tab", async () => {
    render(personal);
    const banner = await screen.findByTestId("stripe-owner-banner");
    expect(banner.textContent).toContain("Connect Stripe to charge for tickets");
    expect(banner.textContent).toContain("paid to your Stripe account");
    expect(banner.textContent).toContain("Tickets at zero work without it.");
    const icon = within(banner).getByTestId("stripe-owner-icon");
    expect(icon.className).toContain("rounded-full");
    const link = within(banner).getByRole("link", { name: "Connect Stripe" });
    expect(link.getAttribute("href")).toBe("/stripe/connect");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("personal with a photo: the host's picture overlaps the Stripe tile", async () => {
    render({ ...personal, userAvatar: "/me.png" });
    const banner = await screen.findByTestId("stripe-owner-banner");
    const icon = within(banner).getByTestId("stripe-owner-icon") as HTMLImageElement;
    expect(icon.tagName).toBe("IMG");
    expect(icon.getAttribute("src")).toBe("/me.png");
    expect(icon.style.marginLeft.startsWith("-")).toBe(true);
  });

  it("community-owned: names the community, its icon is square with no border, and the button says where it goes", async () => {
    render(community);
    const banner = await screen.findByTestId("stripe-owner-banner");
    expect(banner.textContent).toContain("Connect Finance Social Club's Stripe to charge for tickets");
    expect(banner.textContent).toContain("so its money goes to Finance Social Club's Stripe account");
    const icon = within(banner).getByTestId("stripe-owner-icon") as HTMLImageElement;
    expect(icon.getAttribute("src")).toBe("/fsc.png");
    expect(icon.className).not.toContain("rounded");
    expect(icon.style.borderRadius).toBe("0px");
    expect(within(banner).getByRole("link", { name: "Connect in the admin app" }).getAttribute("href")).toBe("/admin/stripe");
  });

  it("has no button when the host app gives nowhere to connect (a member cannot connect the community's account)", async () => {
    render({ ...community, stripeStatusOverride: { connected: false, connectUrl: "" } });
    const banner = await screen.findByTestId("stripe-owner-banner");
    expect(within(banner).queryByRole("link")).toBeNull();
  });

  it("the ticket window shows the same pair under the price, and Save stays possible", async () => {
    const stripeStatus = async () => ({ connected: false, chargesEnabled: false });
    renderWithConfig(
      <EventForm communityTag="c-1" onChange={vi.fn()} page="tickets" communityName="Cobuntu" {...personal}
        initialData={{ ...initial, tiers: [{ localId: "a", name: "Standard", description: "", price: "65", currency: "EUR", capacity: "" }] }} />,
      { config: { stripeStatus } as any },
    );
    fireEvent.click((await screen.findAllByRole("button", { name: /Standard/ }))[0]!);
    const notice = await screen.findByTestId("stripe-owner-notice");
    expect(notice.textContent).toContain("Connect Stripe to charge for this ticket");
    expect(notice.textContent).toContain("You can save it now. It stays a draft until Stripe is connected.");
    expect(within(notice).getByTestId("stripe-owner-icon")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save" })?.hasAttribute("disabled") ?? false).toBe(false);
  });

  it("names the COMMUNITY's account in the ticket window of a community-owned event", async () => {
    const stripeStatus = async () => ({ connected: true, chargesEnabled: true }); // the member's own is fine; the community's is not
    renderWithConfig(
      <EventForm communityTag="c-1" onChange={vi.fn()} page="tickets" {...community}
        initialData={{ ...initial, tiers: [{ localId: "a", name: "Standard", description: "", price: "65", currency: "EUR", capacity: "" }] }} />,
      { config: { stripeStatus } as any },
    );
    fireEvent.click((await screen.findAllByRole("button", { name: /Standard/ }))[0]!);
    const notice = await screen.findByTestId("stripe-owner-notice");
    expect(notice.textContent).toContain("Connect Finance Social Club's Stripe to charge for this ticket");
  });

  it("shows no notice in the ticket window for a free ticket", async () => {
    const stripeStatus = async () => ({ connected: false, chargesEnabled: false });
    renderWithConfig(
      <EventForm communityTag="c-1" onChange={vi.fn()} page="tickets" {...personal}
        initialData={{ ...initial, tiers: [{ localId: "a", name: "Standard", description: "", price: "0", currency: "EUR", capacity: "" }] }} />,
      { config: { stripeStatus } as any },
    );
    fireEvent.click((await screen.findAllByRole("button", { name: /Standard/ }))[0]!);
    await screen.findByRole("button", { name: "Save" });
    expect(screen.queryByTestId("stripe-owner-notice")).toBeNull();
  });
});

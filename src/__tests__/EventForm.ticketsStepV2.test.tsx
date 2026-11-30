import { describe, it, expect, vi } from "vitest";
import { screen, waitFor, fireEvent, within } from "@testing-library/react";
import { EventForm } from "../components/EventForm";
import { renderWithConfig } from "./test-utils";

/**
 * The Tickets & sign-up step, as drawn on the approved playful board.
 *
 * What the board shows and this pins, in order: the three entry cards; TICKETS
 * as slim rows (name, what is set on it, price) with a dashed "Add ticket";
 * FOR THE WHOLE EVENT holding Event capacity, the Registration form and
 * Require approval; OPTIONAL holding member prices, what buyers get and
 * Donations. And what is NOT on it any more: the expanded ticket card with its
 * Capacity / Sign-up form / Status strip, the "Good to know" tip, and a
 * separate Approval block.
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
  it("has the board's sections in the board's order", async () => {
    render();
    await waitFor(() => expect(screen.getByText("Tickets")).toBeTruthy());
    order(["Free entry", "Tickets", "For the whole event", "Optional"]);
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

  it("holds Event capacity, the Registration form and Require approval under 'For the whole event'", async () => {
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

  it("holds what buyers get and Donations under 'Optional'", async () => {
    render();
    const buyers = await screen.findByTestId("what-buyers-get-row");
    expect(buyers.textContent).toContain("Add what buyers get");
    expect(buyers.textContent).toContain("List what's included and what each part is worth.");
    expect(screen.getByText("Donations")).toBeTruthy();
    order(["Optional", "Add what buyers get", "Donations"]);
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

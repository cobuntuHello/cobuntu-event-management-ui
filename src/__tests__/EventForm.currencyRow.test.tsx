import { describe, it, expect } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { EventForm, type EventFormData, type TierItem } from "../components/EventForm";
import { renderWithConfig, mockFetch } from "./test-utils";

/**
 * T-519: ONE currency for the whole event, set from the "Currency" row under
 * "For the whole event" on the Tickets & sign-up step. Saving it moves every
 * ticket and the donation together, a ticket added later follows it, and the
 * wizard's ticket editor names it instead of offering a control of its own.
 */

const ticket = (o: Partial<TierItem> = {}): TierItem => ({
  localId: crypto.randomUUID(), name: "Standard", description: "", price: "40", currency: "USD",
  capacity: "", isRecurring: false, recurringInterval: "monthly", publishedAt: new Date().toISOString(), ...o,
});

function setup(tiers: TierItem[]) {
  mockFetch([{ url: /\/stripe\/connected/, body: { connected: true } }]);
  const emitted: EventFormData[] = [];
  renderWithConfig(
    <EventForm communityTag="pathseekers" page="tickets"
      initialData={{ tiers } as any}
      onChange={(d) => emitted.push(d)} />,
  );
  return { emitted, last: () => emitted[emitted.length - 1] };
}

describe("EventForm: one currency for the whole event (T-519)", () => {
  it("shows a Currency row first under 'For the whole event', naming the event's currency", () => {
    setup([ticket()]);
    const row = screen.getByTestId("event-currency-row");
    expect(row.textContent).toMatch(/US Dollar \(\$\)/);
    const capacity = screen.getByTestId("event-capacity-row");
    expect(row.compareDocumentPosition(capacity) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("saving a currency moves every ticket and the donation together", async () => {
    const { last } = setup([ticket(), ticket({ name: "VIP", price: "80" })]);
    fireEvent.click(screen.getByTestId("event-currency-row"));
    fireEvent.click(screen.getByTestId("currency-option-EUR"));
    fireEvent.click(screen.getByTestId("currency-save"));
    await waitFor(() => {
      const d = last() as any;
      expect(d.tiers.map((t: TierItem) => t.currency)).toEqual(["EUR", "EUR"]);
      expect(d.donation.currency).toBe("EUR");
    });
    expect(screen.getByTestId("event-currency-row").textContent).toMatch(/Euro \(€\)/);
  });

  it("away from the euro the window says payouts arrive in euros", () => {
    setup([ticket({ currency: "EUR" })]);
    fireEvent.click(screen.getByTestId("event-currency-row"));
    expect(screen.queryByTestId("payouts-in-euros-note")).toBeNull();
    fireEvent.click(screen.getByTestId("currency-option-GBP"));
    expect(screen.getByTestId("payouts-in-euros-note")).toBeTruthy();
  });

  it("the wizard's ticket editor names the event's currency and has no currency control", async () => {
    setup([ticket({ currency: "EUR" })]);
    fireEvent.click(screen.getByText("Standard"));
    const hint = await screen.findByTestId("tier-currency-hint");
    expect(hint.textContent).toBe("Euro, set for the whole event");
    expect(screen.queryByLabelText("Currency")).toBeNull();
  });

  it("a ticket added after the switch follows the event's currency, not a fixed EUR", async () => {
    setup([ticket({ currency: "EUR" })]);
    fireEvent.click(screen.getByTestId("event-currency-row"));
    fireEvent.click(screen.getByTestId("currency-option-GBP"));
    fireEvent.click(screen.getByTestId("currency-save"));
    await waitFor(() => expect(screen.getByTestId("event-currency-row").textContent).toMatch(/British Pound/));
    fireEvent.click(screen.getByText("Add ticket"));
    const hint = await screen.findByTestId("tier-currency-hint");
    expect(hint.textContent).toBe("British Pound, set for the whole event");
  });
});

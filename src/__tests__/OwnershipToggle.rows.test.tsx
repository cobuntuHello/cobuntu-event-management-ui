import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OwnershipToggle } from "../create-wizard/OwnershipToggle";

/**
 * The who-is-hosting cards in their scannable form. Both cards carry the same
 * four labelled rows, and the outcome band follows the community's own
 * approval setting instead of saying a review "might" happen.
 */

const FEES = { platformRate: 0.08, memberSellerRate: 0.025, memberSellerFixed: 5, stripeRate: 0.015, stripeFixed: 25, stripeTaxRate: 0 };

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => FEES })));
});
afterEach(() => vi.unstubAllGlobals());

function renderToggle(over: Partial<React.ComponentProps<typeof OwnershipToggle>> = {}) {
  return render(
    <OwnershipToggle
      value={undefined as never}
      onChange={() => undefined}
      playful
      communityName="Orbis"
      communityTag={`orbis-${Math.random().toString(36).slice(2)}`}
      {...over}
    />,
  );
}

describe("OwnershipToggle playful rows", () => {
  it("gives both cards the same four row labels", () => {
    renderToggle();
    for (const label of ["Payouts", "Commission", "Cobuntu fee", "Stripe fee"]) {
      expect(screen.getAllByText(label)).toHaveLength(2);
    }
  });

  it("says the community's own item goes live at once", () => {
    renderToggle({ requiresReview: true });
    const cards = screen.getAllByRole("radio");
    expect(cards[0]!.textContent).toContain("Live as soon as you create it");
  });

  it("says the personal item waits for leaders when the community reviews", () => {
    renderToggle({ requiresReview: true });
    const personal = screen.getAllByRole("radio")[1]!;
    expect(personal.textContent).toContain("Leaders review it first");
    expect(personal.textContent).not.toContain("Live as soon as you create it");
  });

  it("says the personal item is live at once when the community does not review", () => {
    renderToggle({ requiresReview: false });
    const personal = screen.getAllByRole("radio")[1]!;
    expect(personal.textContent).toContain("Live as soon as you create it");
  });

  it("quotes the fees from the fee config", async () => {
    renderToggle({ requiresReview: false });
    await waitFor(() => expect(screen.getAllByText("1.5% + €0.25")).toHaveLength(2));
    expect(screen.getByText("2.5% + €0.05")).toBeInTheDocument();
  });

  it("shows the no-Stripe notice once, under the cards, when the community has none", () => {
    renderToggle({ communityStripeConnected: false });
    expect(screen.getAllByText(/has no Stripe yet/)).toHaveLength(1);
  });

  it("makes the no-Stripe notice a link to connect Stripe when it knows where", () => {
    renderToggle({ communityStripeConnected: false, connectStripeHref: "https://admin.example/orbis/connect-stripe" });
    const notice = document.querySelector("[data-stripe-notice]") as HTMLAnchorElement;
    expect(notice.tagName).toBe("A");
    expect(notice.getAttribute("href")).toBe("https://admin.example/orbis/connect-stripe");
    expect(notice.textContent).toContain("Connect Stripe");
  });

  it("leaves the notice as plain text with no link target", () => {
    renderToggle({ communityStripeConnected: false });
    const notice = document.querySelector("[data-stripe-notice]") as HTMLElement;
    expect(notice.tagName).toBe("P");
  });

  it("keeps the sentence form for a single card", () => {
    renderToggle({ singleOption: "community" });
    expect(screen.queryByText("Stripe fee")).toBeNull();
  });
});

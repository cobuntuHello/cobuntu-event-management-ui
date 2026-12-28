import { beforeEach, describe, it, expect, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EventForm } from "../components/EventForm";
import { renderWithConfig, mockFetch } from "./test-utils";
import { __resetStripeStatusCache } from "../components/stripe-status";

/**
 * Pricing-step presets: "No charge" / "Paid entry" / "No charge, with donations".
 *
 * Covers the three things the spec calls out as non-visual logic:
 *   1. Which card shows selected, derived purely from tiers[0].price +
 *      donation.enabled (no separate "active preset" state to drift).
 *   2. The dirty/pristine reset-confirm gate: a preset applies immediately
 *      while nothing would be lost, and goes through DiscardPrompt once the
 *      host has hand-edited tiers/donation.
 *   3. The dismissible tip banner's own dismiss behavior.
 */

const FREE_TIER = {
  localId: "t1", name: "Standard", description: "", price: "0", currency: "EUR",
  capacity: "", isRecurring: false, recurringInterval: "monthly" as const,
  publishedAt: new Date().toISOString(),
};

function renderForm(overrides: { tiers?: unknown[]; donation?: unknown } = {}) {
  return renderWithConfig(
    <EventForm
      communityTag="c-1"
      page="commerce"
      onChange={vi.fn()}
      initialData={{ tiers: overrides.tiers ?? [FREE_TIER], donation: overrides.donation as any } as any}
    />,
  );
}

describe("EventForm — pricing presets", () => {
  beforeEach(() => __resetStripeStatusCache());

  it("selects No charge when price is 0 and donations are off", async () => {
    mockFetch([{ url: /\/stripe\/connected/, body: { connected: true, chargesEnabled: true } }]);
    renderForm();
    await waitFor(() => expect(screen.getByRole("button", { name: /^No charge(?!, with)/ })).toHaveAttribute("aria-pressed", "true"));
    expect(screen.getByRole("button", { name: /Paid entry/ })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: /No charge, with donations/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("selects No charge, with donations when price is 0 and donations are enabled", async () => {
    mockFetch([{ url: /\/stripe\/connected/, body: { connected: true, chargesEnabled: true } }]);
    renderForm({ donation: { enabled: true, mode: "fixed", amounts: ["5"], minAmount: "", currency: "EUR", label: "" } });
    await waitFor(() => expect(screen.getByRole("button", { name: /No charge, with donations/ })).toHaveAttribute("aria-pressed", "true"));
    expect(screen.getByRole("button", { name: /^No charge(?!, with)/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("selects Paid entry when price > 0 and donations are off", async () => {
    mockFetch([{ url: /\/stripe\/connected/, body: { connected: true, chargesEnabled: true } }]);
    renderForm({ tiers: [{ ...FREE_TIER, price: "20" }] });
    await waitFor(() => expect(screen.getByRole("button", { name: /Paid entry/ })).toHaveAttribute("aria-pressed", "true"));
  });

  it("selects Paid entry (closest match) when price > 0 AND donations are enabled", async () => {
    mockFetch([{ url: /\/stripe\/connected/, body: { connected: true, chargesEnabled: true } }]);
    renderForm({
      tiers: [{ ...FREE_TIER, price: "20" }],
      donation: { enabled: true, mode: "fixed", amounts: ["5"], minAmount: "", currency: "EUR", label: "" },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: /Paid entry/ })).toHaveAttribute("aria-pressed", "true"));
  });

  it("Paid entry stays clickable (not disabled) and confirms before sending the host to Stripe Connect", async () => {
    mockFetch([{ url: /\/stripe\/connected/, body: { connected: false, chargesEnabled: false } }]);
    const user = userEvent.setup();
    renderForm();
    await waitFor(() => expect(screen.getByRole("button", { name: /Paid entry/ })).not.toBeDisabled());

    const hrefSpy = vi.spyOn(window.location, "href", "set");

    await user.click(screen.getByRole("button", { name: /Paid entry/ }));
    // No immediate navigation — a confirm dialog interrupts first.
    expect(hrefSpy).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Continue to Stripe/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Continue to Stripe/i }));
    expect(hrefSpy).toHaveBeenCalledWith(expect.stringContaining("stripe"));

    hrefSpy.mockRestore();
  });

  it("with connectInNewTab, Continue to Stripe opens a new tab and the form stays (0.109.2)", async () => {
    mockFetch([{ url: /\/stripe\/connected/, body: { connected: false, chargesEnabled: false } }]);
    const user = userEvent.setup();
    renderWithConfig(
      <EventForm
        communityTag="c-1"
        page="commerce"
        onChange={vi.fn()}
        initialData={{ tiers: [FREE_TIER] } as any}
        stripeStatusOverride={{ connected: false, connectUrl: "/account/payouts/onboard", connectInNewTab: true }}
      />,
    );
    const hrefSpy = vi.spyOn(window.location, "href", "set");
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);

    await user.click(screen.getByRole("button", { name: /Paid entry/ }));
    expect(screen.getByText(/Stripe opens in a new tab/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Continue to Stripe/i }));

    expect(openSpy).toHaveBeenCalledWith("/account/payouts/onboard", "_blank", "noopener");
    expect(hrefSpy).not.toHaveBeenCalled();
    // The pricing step is still here, untouched.
    expect(screen.getByRole("button", { name: /^No charge(?!, with)/ })).toBeInTheDocument();

    openSpy.mockRestore();
    hrefSpy.mockRestore();
  });

  /*
   * Choosing Paid blanks the price (no invented amount). The card used to be
   * derived from the price alone, so it stayed on Free right after the click
   * and hosts read it as "I can't select Paid entry" (PBN, 2026-11-05).
   */
  it("Paid entry shows selected right after the click, while the price is still blank", async () => {
    mockFetch([{ url: /\/stripe\/connected/, body: { connected: true, chargesEnabled: true } }]);
    const user = userEvent.setup();
    renderForm();
    await waitFor(() => expect(screen.getByRole("button", { name: /^No charge(?!, with)/ })).toHaveAttribute("aria-pressed", "true"));

    await user.click(screen.getByRole("button", { name: /Paid entry/ }));

    await waitFor(() => expect(screen.getByRole("button", { name: /Paid entry/ })).toHaveAttribute("aria-pressed", "true"));
    expect(screen.getByRole("button", { name: /^No charge(?!, with)/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("going back to Free after choosing Paid selects Free again", async () => {
    mockFetch([{ url: /\/stripe\/connected/, body: { connected: true, chargesEnabled: true } }]);
    const user = userEvent.setup();
    renderForm();
    await waitFor(() => expect(screen.getByRole("button", { name: /^No charge(?!, with)/ })).toHaveAttribute("aria-pressed", "true"));

    await user.click(screen.getByRole("button", { name: /Paid entry/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: /Paid entry/ })).toHaveAttribute("aria-pressed", "true"));
    await user.click(screen.getByRole("button", { name: /^No charge(?!, with)/ }));

    await waitFor(() => expect(screen.getByRole("button", { name: /^No charge(?!, with)/ })).toHaveAttribute("aria-pressed", "true"));
    expect(screen.getByRole("button", { name: /Paid entry/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("No charge click applies immediately when nothing is dirty (no confirm)", async () => {
    mockFetch([{ url: /\/stripe\/connected/, body: { connected: true, chargesEnabled: true } }]);
    const user = userEvent.setup();
    renderForm({ tiers: [{ ...FREE_TIER, price: "20" }] });
    await waitFor(() => expect(screen.getByRole("button", { name: /Paid entry/ })).toHaveAttribute("aria-pressed", "true"));

    await user.click(screen.getByRole("button", { name: /^No charge(?!, with)/ }));

    // No dirty edit happened yet, so this applies without a confirm dialog.
    expect(screen.queryByText(/Reset to this preset/i)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: /^No charge(?!, with)/ })).toHaveAttribute("aria-pressed", "true"));
  });

  it("shows DiscardPrompt before applying a preset once the host has hand-edited donations", async () => {
    mockFetch([{ url: /\/stripe\/connected/, body: { connected: true, chargesEnabled: true } }]);
    const user = userEvent.setup();
    renderForm();
    await waitFor(() => expect(screen.getByRole("button", { name: /^No charge(?!, with)/ })).toHaveAttribute("aria-pressed", "true"));

    // Hand-edit donations via the row below the presets — this is the "any
    // path other than a preset click" the spec calls out, so it must dirty.
    // Since T-529 the switch lives in the donations window: open the row,
    // turn it on, Save. Saving is a manual edit through the donations UI.
    await user.click(screen.getByTestId("donations-row"));
    await user.click(screen.getByRole("switch", { name: /enable donations/i }));
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await user.click(screen.getByRole("button", { name: /Paid entry/ }));

    expect(await screen.findByText(/Reset to this preset/i)).toBeInTheDocument();
    // Cancel leaves the manual edit in place.
    await user.click(screen.getByRole("button", { name: /Keep editing/i }));
    expect(screen.queryByText(/Reset to this preset/i)).not.toBeInTheDocument();
  });

  it("No charge, with donations is locked the same way as Paid entry when Stripe isn't connected", async () => {
    // Donations collect money too, so the gate that was added for "Paid
    // entry" has to cover this card the same way — it previously had none.
    mockFetch([{ url: /\/stripe\/connected/, body: { connected: false, chargesEnabled: false } }]);
    const user = userEvent.setup();
    renderForm();
    await waitFor(() => expect(screen.getByText(/Connect Stripe to accept donations/i)).toBeInTheDocument());

    const hrefSpy = vi.spyOn(window.location, "href", "set");
    await user.click(screen.getByRole("button", { name: /No charge, with donations/ }));
    // Same confirm-before-redirect flow as Paid entry, not an inert click.
    expect(screen.getByRole("button", { name: /Continue to Stripe/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Continue to Stripe/i }));
    expect(hrefSpy).toHaveBeenCalledWith(expect.stringContaining("stripe"));
    hrefSpy.mockRestore();
  });

  it("No charge, with donations applies normally once Stripe is connected", async () => {
    mockFetch([{ url: /\/stripe\/connected/, body: { connected: true, chargesEnabled: true } }]);
    const user = userEvent.setup();
    renderForm();
    await waitFor(() => expect(screen.getByRole("button", { name: /No charge, with donations/ })).not.toHaveClass(/opacity-70/));
    await user.click(screen.getByRole("button", { name: /No charge, with donations/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: /No charge, with donations/ })).toHaveAttribute("aria-pressed", "true"));
  });

  it("stripeStatusOverride unlocks Paid entry even when the internal (community-scoped) check says not connected", async () => {
    // The internal /stripe/connected check reports not-connected (e.g. a
    // member who gets a 403 from the admin-gated endpoint) — the override
    // is what the host app passes when it already knows THIS USER's own
    // Stripe is ready, and it must win.
    mockFetch([{ url: /\/stripe\/connected/, body: { connected: false, chargesEnabled: false } }]);
    renderWithConfig(
      <EventForm
        communityTag="c-1"
        page="commerce"
        onChange={vi.fn()}
        initialData={{ tiers: [FREE_TIER] } as any}
        stripeStatusOverride={{ connected: true }}
      />,
    );

    await waitFor(() => expect(screen.getByRole("button", { name: /Paid entry/ })).not.toBeDisabled());
    expect(screen.queryByText(/Connect Stripe to accept payments/i)).not.toBeInTheDocument();
  });
});

describe("EventForm — dismissible pricing-step tip", () => {
  beforeEach(() => __resetStripeStatusCache());

  it("renders the Good to know tip and dismisses it on click", async () => {
    mockFetch([{ url: /\/stripe\/connected/, body: { connected: true, chargesEnabled: true } }]);
    const user = userEvent.setup();
    renderForm();

    expect(await screen.findByText(/Good to know/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Dismiss/i }));
    // Dismissal now plays a short close animation before unmounting (see
    // DismissibleTipBanner / TIP_CLOSE_MS), so the text disappears
    // asynchronously rather than on the same tick as the click.
    await waitFor(() => expect(screen.queryByText(/Good to know/i)).not.toBeInTheDocument());
  });
});

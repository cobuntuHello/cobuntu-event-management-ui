/**
 * Donations on the EVENT create-wizard pricing step (T-529).
 *
 * The editor lives in @cobuntu/management-ui-shared; this pins what is the
 * EVENT's about it: the row, the window that holds the switch AND every
 * setting, the ticket-tier wording, and the "when to ask" moments.
 *
 * T-529 reversed the older design (switch on the row, window only once on):
 * hosts found a card with a toggle confusing. Now the row is plain (state on
 * the right, a chevron) and the window owns the on/off switch.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, within, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DonationsField } from "../components/PriceEditModal/DonationsField";
import type { DonationDraft } from "../components/PriceEditModal/types";

afterEach(() => cleanup());

const draft = (over: Partial<DonationDraft> = {}): DonationDraft => ({
  enabled: false,
  mode: "fixed",
  amounts: [""],
  minAmount: "",
  label: "",
  currency: "EUR",
  ...(over as any),
});

function setup(over: Partial<DonationDraft> = {}) {
  const onUpdate = vi.fn();
  render(<DonationsField donation={draft(over)} onUpdate={onUpdate} defaultCurrency="EUR" />);
  return { onUpdate, user: userEvent.setup() };
}

describe("DonationsField: the row is plain, the window owns the switch", () => {
  it("has no switch on the row; nothing expands inline", () => {
    setup();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(screen.getByTestId("donations-row")).toBeInTheDocument();
    expect(screen.queryByText(/how buyers give/i)).not.toBeInTheDocument();
  });

  it("states Off, and says what it is for", () => {
    setup({ enabled: false });
    expect(screen.getByText("Off")).toBeInTheDocument();
    expect(screen.getByText(/optional extra on top of any ticket tier price/i)).toBeInTheDocument();
  });

  it("opens the window even while off, with the switch inside", async () => {
    const { user } = setup({ enabled: false });
    await user.click(screen.getByTestId("donations-row"));
    expect(screen.getByRole("switch", { name: /enable donations/i })).toBeInTheDocument();
    expect(screen.queryByText(/how buyers give/i)).not.toBeInTheDocument();
  });

  it("turning it on in the window shows the settings, and Save sends one update", async () => {
    const { onUpdate, user } = setup({ enabled: false });
    await user.click(screen.getByTestId("donations-row"));
    await user.click(screen.getByRole("switch", { name: /enable donations/i }));
    expect(screen.getByText(/how buyers give/i)).toBeInTheDocument();
    expect(onUpdate).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /^save$/i }));
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate.mock.calls[0][0]).toMatchObject({ enabled: true });
  });

  it("Cancel throws the draft away", async () => {
    const { onUpdate, user } = setup({ enabled: false });
    await user.click(screen.getByTestId("donations-row"));
    await user.click(screen.getByRole("switch", { name: /enable donations/i }));
    await user.click(screen.getByRole("button", { name: /^cancel$/i }));
    expect(onUpdate).not.toHaveBeenCalled();
    expect(screen.queryByText(/how buyers give/i)).not.toBeInTheDocument();
  });

  it("an event asks WHEN: both moments are offered", async () => {
    const { user } = setup({ enabled: true, amounts: ["5"] });
    await user.click(screen.getByTestId("donations-row"));
    expect(screen.getByText(/when to ask/i)).toBeInTheDocument();
  });
});

describe("DonationsField: the row summarises the live config", () => {
  it("says On and lists the suggested amounts", () => {
    setup({ enabled: true, amounts: ["5", "10", "25"] });
    expect(screen.getByText("On")).toBeInTheDocument();
    expect(screen.getByText(/€5 · €10 · €25$/)).toBeInTheDocument();
  });

  it("reports a pay-what-you-want minimum", () => {
    setup({ enabled: true, mode: "pwyw", minAmount: "3" });
    expect(screen.getByText(/Any amount · min €3$/)).toBeInTheDocument();
  });

  it("reports an unbounded pay-what-you-want", () => {
    setup({ enabled: true, mode: "pwyw", minAmount: "" });
    expect(screen.getByText(/Any amount$/)).toBeInTheDocument();
  });
});

describe("DonationsField: Stripe not connected", () => {
  function noStripe(over: Partial<DonationDraft> = {}, onConnect = vi.fn()) {
    const onUpdate = vi.fn();
    render(
      <DonationsField donation={draft(over)} onUpdate={onUpdate} defaultCurrency="EUR" receive={{ ready: false, onConnect }} />,
    );
    return { onUpdate, onConnect, user: userEvent.setup() };
  }

  it("the row says Needs Stripe", () => {
    noStripe();
    expect(screen.getByText("Needs Stripe")).toBeInTheDocument();
    expect(screen.getByText(/connect stripe first/i)).toBeInTheDocument();
  });

  it("the window shows the notice, locks the switch and blocks Save", async () => {
    const { onConnect, user } = noStripe();
    await user.click(screen.getByTestId("donations-row"));
    expect(screen.getByTestId("donations-stripe-notice")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: /enable donations/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled();
    // The row's own text also says "Connect Stripe first", so scope to the notice.
    await user.click(within(screen.getByTestId("donations-stripe-notice")).getByRole("button", { name: /connect stripe/i }));
    expect(onConnect).toHaveBeenCalledTimes(1);
  });

  it("renders the owner pair the wizard hands it", async () => {
    const onUpdate = vi.fn();
    render(
      <DonationsField
        donation={draft()}
        onUpdate={onUpdate}
        defaultCurrency="EUR"
        receive={{ ready: false, onConnect: vi.fn() }}
        stripePair={<span data-testid="owner-pair" />}
      />,
    );
    await userEvent.setup().click(screen.getByTestId("donations-row"));
    expect(screen.getByTestId("owner-pair")).toBeInTheDocument();
  });
});

describe("DonationsField: the copy is an EVENT's copy", () => {
  it("never says variant, on the row or in the window", async () => {
    const { user } = setup({ enabled: true, amounts: ["5"] });
    expect(screen.queryByText(/variant/i)).not.toBeInTheDocument();
    await user.click(screen.getByTestId("donations-row"));
    expect(screen.queryByText(/variant/i)).not.toBeInTheDocument();
  });
});

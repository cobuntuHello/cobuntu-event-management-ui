/**
 * Price to be announced (docs/features/price-tba.md in the backend; boards
 * PtWizard, PtManagePricing, PtPrice): the wizard's switch, the Price tile
 * and window on Manage > Pricing, and Open sign-up waiting for the price.
 */
import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithConfig, mockFetch } from "./test-utils";
import { EventForm, type EventFormData, type TierItem } from "../components/EventForm";
import { PriceWindow } from "../signup/PriceWindow";
import { OpenSignupWindow } from "../signup/OpenSignupWindow";
import { SignupOpensWindow } from "../signup/SignupOpensWindow";
import { SignupApiError, type EventSignup, type SignupApi } from "../signup/api";
import { SIGNUP_DEFAULT, withPriceTba } from "../signup/format";

describe("the rule the wizard follows", () => {
  it("on means sign-up later (a date is kept); off leaves the timing alone", () => {
    expect(withPriceTba(SIGNUP_DEFAULT, true)).toMatchObject({ priceTba: true, opensLater: true, opensAt: null });
    const dated = { opensLater: true, opensAt: "2027-02-01T18:00:00.000Z", interestList: true };
    expect(withPriceTba(dated, true)).toMatchObject({ priceTba: true, opensLater: true, opensAt: dated.opensAt });
    expect(withPriceTba({ ...dated, priceTba: true }, false)).toMatchObject({ priceTba: false, opensLater: true, opensAt: dated.opensAt });
  });
});

describe("the wizard: Tickets & sign-up", () => {
  const ticket = (o: Partial<TierItem> = {}): TierItem => ({
    localId: crypto.randomUUID(), name: "Standard", description: "", price: "8", currency: "EUR",
    capacity: "", isRecurring: false, recurringInterval: "monthly", publishedAt: new Date().toISOString(), ...o,
  });

  function setup(tiers: TierItem[] = []) {
    mockFetch([{ url: /\/stripe\/connected/, body: { connected: true } }]);
    const emitted: EventFormData[] = [];
    renderWithConfig(
      <EventForm communityTag="fuckupnightsporto" page="tickets" initialData={{ tiers } as any} onChange={(d) => emitted.push(d)} />,
    );
    return { last: () => emitted[emitted.length - 1] };
  }

  it("the switch starts off and the sign-up row says Now", () => {
    setup([ticket()]);
    expect(screen.getByTestId("price-tba-row")).toHaveTextContent("Price to be announced");
    expect(screen.getByTestId("signup-opens-row")).toHaveTextContent("Now");
    expect(screen.queryByTestId("price-tba-add-hint")).toBeNull();
  });

  it("turning it on hides the prices, makes sign-up wait, and goes out with the create", async () => {
    const { last } = setup([ticket()]);
    fireEvent.click(screen.getByTestId("price-tba-row"));
    await waitFor(() => expect(last()?.signup).toMatchObject({ priceTba: true, opensLater: true }));
    expect(screen.getByTestId("price-tba-add-hint")).toHaveTextContent("only you see their prices");
    const row = screen.getByTestId("signup-opens-row");
    expect(row).toHaveTextContent("Later");
    expect(row).toHaveTextContent("After you announce the price");
  });

  it("the Sign-up opens window then has no Now, and keeps the price hidden on save", async () => {
    const { last } = setup([ticket()]);
    fireEvent.click(screen.getByTestId("price-tba-row"));
    fireEvent.click(screen.getByTestId("signup-opens-row"));
    expect(screen.queryByTestId("signup-choice-now")).toBeNull();
    expect(screen.getByTestId("signup-choice-manual")).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByTestId("signup-opens-save"));
    await waitFor(() => expect(last()?.signup).toMatchObject({ priceTba: true, opensLater: true }));
  });
});

describe("the Price window", () => {
  it("names the price people will see and what sign-up follows", async () => {
    const onSave = vi.fn();
    renderWithConfig(<PriceWindow priceTba shownPrice="€8" signupSetting="When I open it" onSave={onSave} onClose={vi.fn()} />);
    expect(screen.getByTestId("price-choice-tba")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("price-choice-show")).toHaveTextContent("€8 on the event page and in lists");
    expect(screen.getByTestId("price-note")).toHaveTextContent("set to When I open it");
    const user = userEvent.setup();
    await user.click(screen.getByTestId("price-choice-show"));
    await user.click(screen.getByTestId("price-save"));
    expect(onSave).toHaveBeenCalledWith(false);
  });
});

describe("Open sign-up waits for the price", () => {
  const api = (over: Partial<SignupApi> = {}): SignupApi => ({
    update: vi.fn(async () => ({})),
    open: vi.fn(async () => ({ opened: true, scheduledFor: null, notified: 0 })),
    preview: vi.fn(async () => ({ from: "x", subject: "s", html: "<p/>" })),
    list: vi.fn(async () => ({ entries: [], count: 0, thisWeek: 0 })),
    ...over,
  });
  const closed: EventSignup = { opensLater: true, opensAt: null, interestList: true, notifyList: true, openedAt: null, interest: { total: 0, thisWeek: 0 } };

  it("says to announce the price first and does not call the backend", () => {
    const a = api();
    renderWithConfig(<OpenSignupWindow api={a} signup={{ ...closed, priceTba: true }} onDone={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByTestId("open-signup-needs-price")).toHaveTextContent("Announce the price first");
    expect(screen.getByTestId("open-signup-go")).toBeDisabled();
    fireEvent.click(screen.getByTestId("open-signup-go"));
    expect(a.open).not.toHaveBeenCalled();
  });

  it("the backend's PRICE_NOT_ANNOUNCED reads the same way", async () => {
    const a = api({ open: vi.fn(async () => { throw new SignupApiError(409, "PRICE_NOT_ANNOUNCED", "Announce the price before opening sign-up."); }) });
    renderWithConfig(<OpenSignupWindow api={a} signup={closed} onDone={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByTestId("open-signup-go"));
    await waitFor(() => expect(screen.getByTestId("open-signup-error")).toHaveTextContent("Announce the price first"));
  });

  it("a paid event with no date says to set the date first", async () => {
    const a = api({ open: vi.fn(async () => { throw new SignupApiError(409, "EVENT_NOT_SCHEDULED", "server text"); }) });
    renderWithConfig(<OpenSignupWindow api={a} signup={closed} onDone={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByTestId("open-signup-go"));
    await waitFor(() => expect(screen.getByTestId("open-signup-error")).toHaveTextContent("Set a date first"));
  });

  it("a plain sign-up save from Manage carries no price field", async () => {
    const onSave = vi.fn();
    renderWithConfig(<SignupOpensWindow value={{ opensLater: true, opensAt: null, interestList: true }} onSave={onSave} onClose={vi.fn()} />);
    fireEvent.click(screen.getByTestId("signup-opens-save"));
    expect(onSave).toHaveBeenCalledWith({ opensLater: true, opensAt: null, interestList: true });
  });
});

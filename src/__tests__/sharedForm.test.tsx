import { describe, it, expect, vi } from "vitest";
import { useCallback, useRef, useState } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PriceEditModal } from "../components/PriceEditModal";
import { EventForm } from "../components/EventForm";
import { FormStep } from "../components/PriceEditModal/steps/FormStep";
import { FooterSlotContext, PendingCommitContext, type PendingCommit } from "../components/PriceEditModal/footer-slot";
import { blankTier, draftTiersToCreatePayload, formSummary, tierFormMode } from "../components/PriceEditModal/helpers";
import { renderWithConfig, mockFetch } from "./test-utils";

/**
 * T-421: one sign-up form for the whole event (creation wizard v2 canvas,
 * approved 28 Nov 2026). The event's form is asked by every ticket that has
 * none of its own, tickets added later too; any ticket can have its own
 * instead ("This ticket asks: The event's form / Its own form"). No switch.
 */

const DIETARY = { fields: [{ id: "diet", type: "SINGLE_CHOICE", label: "Dietary needs", required: true }], stepLabels: [""] };
const WINE = { fields: [{ id: "wine", type: "SHORT_TEXT", label: "Favourite wine" }], stepLabels: [""] };

const draftProps = (overrides: any = {}) => ({
  communityTag: "c-1",
  onClose: vi.fn(),
  onSaved: vi.fn(),
  showToast: vi.fn(),
  draftMode: true,
  onDraftCommit: vi.fn(),
  ...overrides,
});

describe("what a ticket asks", () => {
  it("a ticket from before the event form asks its own staged form, else the event's", () => {
    expect(tierFormMode({ draftForm: WINE })).toBe("own");
    expect(tierFormMode({ draftForm: null })).toBe("event");
    expect(tierFormMode({ formMode: "event", draftForm: WINE })).toBe("event");
  });

  it("the create payload carries only a ticket's OWN form; the event's rides sharedForm", () => {
    const [follows, own, legacy] = draftTiersToCreatePayload([
      { ...blankTier(), name: "Dinner, wine included", price: "65", formMode: "event", draftForm: WINE },
      { ...blankTier(), name: "Dinner, without wine", price: "50", formMode: "own", draftForm: WINE },
      { ...blankTier(), name: "Old draft", price: "10", draftForm: WINE },
    ]);
    expect(follows.form).toBeUndefined();
    expect(own.form).toEqual(WINE);
    // A v1 draft's per-ticket form is kept.
    expect(legacy.form).toEqual(WINE);
  });

  it("a form's questions read as a list", () => {
    expect(formSummary({ fields: [{ label: "Name" }, { label: "Email" }, { label: " Dietary needs " }] })).toBe("Name, Email, Dietary needs");
    expect(formSummary(null)).toBe("");
  });
});

/**
 * A bug found while building this: in the create wizard a ticket has no id,
 * and the builder's save returned on `!t.id` before its draft branch, so
 * every question added to a ticket's form was dropped without a word.
 */
describe("the form builder while creating", () => {
  function Harness({ onDraftFormChange }: { onDraftFormChange: (f: any) => void }) {
    const [slot, setSlot] = useState<HTMLElement | null>(null);
    const commits = useRef(new Set<PendingCommit>());
    const register = useCallback((fn: PendingCommit) => {
      commits.current.add(fn);
      return () => { commits.current.delete(fn); };
    }, []);
    const tier = { ...blankTier("EUR", 1), name: "Standard", price: "30" }; // no id: not created yet
    return (
      <FooterSlotContext.Provider value={slot}>
        <PendingCommitContext.Provider value={register}>
          <FormStep t={tier} communityTag="c-1" showToast={() => {}} draftMode onDraftFormChange={onDraftFormChange} />
          <div ref={setSlot} />
        </PendingCommitContext.Provider>
      </FooterSlotContext.Provider>
    );
  }

  it("keeps a question added to a ticket that does not exist yet", async () => {
    const user = userEvent.setup();
    const fetchFn = mockFetch([]);
    const onDraftFormChange = vi.fn();
    renderWithConfig(<Harness onDraftFormChange={onDraftFormChange} />);

    await user.click(await screen.findByRole("button", { name: /Add question/i }));
    await user.click(screen.getByRole("button", { name: /Short Text/i }));
    const label = (await screen.findByLabelText("Question")) as HTMLInputElement;
    await user.clear(label);
    await user.type(label, "Dietary needs");
    await user.click(screen.getByRole("button", { name: /^Add question$/i }));

    await waitFor(() => expect(onDraftFormChange).toHaveBeenCalled());
    const staged = onDraftFormChange.mock.calls.at(-1)![0];
    expect(staged.fields).toHaveLength(1);
    expect(staged.fields[0]).toMatchObject({ type: "SHORT_TEXT", label: "Dietary needs" });
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("the event's form while creating", () => {
  const tiers = () => [
    { ...blankTier(), localId: "t1", name: "Dinner, wine included", price: "65" },
    { ...blankTier(), localId: "t2", name: "Dinner, without wine", price: "50", formMode: "own" as const, draftForm: WINE },
  ];

  it("opens on the event's form and says who asks it", async () => {
    mockFetch([]);
    renderWithConfig(<PriceEditModal {...draftProps({ initialDraftTiers: tiers(), initialDraftSharedForm: DIETARY, openEventForm: true })} />);
    const coverage = await screen.findByTestId("event-form-coverage");
    expect(coverage.textContent).toContain("Asked by Dinner, wine included and tickets you add later.");
    expect(coverage.textContent).toContain("Dinner, without wine has its own form.");
    expect(screen.getAllByText("Registration form").length).toBeGreaterThan(0);
  });

  it("hands the event's form back on Save, with each ticket's choice", async () => {
    mockFetch([]);
    const user = userEvent.setup();
    const props = draftProps({ initialDraftTiers: tiers(), initialDraftSharedForm: DIETARY, openEventForm: true });
    renderWithConfig(<PriceEditModal {...props} />);
    await screen.findByTestId("event-form-coverage");
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(props.onDraftCommit).toHaveBeenCalled());
    const committed = props.onDraftCommit.mock.calls[0][0];
    expect(committed.sharedForm).toEqual(DIETARY);
    expect(committed.tiers.map((t: any) => tierFormMode(t))).toEqual(["event", "own"]);
  });

  it("a ticket shows the event's questions and can ask its own instead", async () => {
    mockFetch([]);
    renderWithConfig(<PriceEditModal {...draftProps({ initialDraftTiers: tiers(), initialDraftSharedForm: DIETARY, openTierLocalId: "t1" })} />);
    expect(await screen.findByText("This ticket asks")).toBeTruthy();
    expect((screen.getByRole("combobox", { name: "This ticket asks" }) as HTMLSelectElement).value).toBe("event");
    expect(screen.getByRole("button", { name: /Questions/ }).textContent).toContain("Dietary needs");
  });

  it("v1's wizard, which passes no event form, keeps each ticket's own form row", async () => {
    mockFetch([]);
    renderWithConfig(<PriceEditModal {...draftProps({ initialDraftTiers: tiers(), openTierLocalId: "t1" })} />);
    expect(await screen.findByRole("button", { name: /Registration form/i })).toBeTruthy();
    expect(screen.queryByText("This ticket asks")).toBeNull();
  });
});

describe("the event's form on a saved event", () => {
  const event = { id: "ev-1", communityId: "c1", tiers: [] };
  const tierRow = (id: string, name: string) => ({
    id, name, description: null, capacity: null, priceMode: "fixed", publishedAt: "2026-11-01T00:00:00Z",
    products: { price: 0, currency: "EUR" },
  });
  const manageProps = (overrides: any = {}) => ({
    event, communityTag: "c-1", onClose: vi.fn(), onSaved: vi.fn(), showToast: vi.fn(), ...overrides,
  });

  it("tells which tickets follow it, and puts one back on it", async () => {
    const user = userEvent.setup();
    const fetchFn = mockFetch([
      { method: "GET", url: /\/events\/ev-1\/tiers$/, body: [tierRow("a", "Wine"), tierRow("b", "No wine")] },
      { method: "GET", url: /\/events\/ev-1\/shared-form$/, body: { formData: DIETARY, ownFormTierIds: ["b"] } },
      { method: "GET", url: /\/tiers\/a\/form$/, body: { formData: DIETARY, followsShared: true } },
      { method: "GET", url: /\/tiers\/b\/form$/, body: { formData: WINE, followsShared: false } },
      { method: "PUT", url: /\/tiers\/b\/form\/follow-event$/, body: { formData: DIETARY, followsShared: true } },
    ]);
    renderWithConfig(<PriceEditModal {...manageProps({ openTierLocalId: "b" })} />);

    const asks = (await screen.findByRole("combobox", { name: "This ticket asks" })) as HTMLSelectElement;
    await waitFor(() => expect(asks.value).toBe("own"));
    expect(screen.getByRole("button", { name: /Questions/ }).textContent).toContain("Favourite wine");

    await user.selectOptions(asks, "event");
    await waitFor(() => expect(fetchFn.mock.calls.some(([url, init]: any) => /follow-event$/.test(url) && init?.method === "PUT")).toBe(true));
    await waitFor(() => expect(screen.getByRole("button", { name: /Questions/ }).textContent).toContain("Dietary needs"));
  });

  it("an older core without the endpoint keeps every form per ticket", async () => {
    mockFetch([
      { method: "GET", url: /\/events\/ev-1\/tiers$/, body: [tierRow("a", "Wine")] },
      { method: "GET", url: /\/events\/ev-1\/shared-form$/, status: 404, body: { error: "Route not found" } },
      { method: "GET", url: /\/tiers\/a\/form$/, body: { formData: WINE } },
    ]);
    renderWithConfig(<PriceEditModal {...manageProps({ openTierLocalId: "a" })} />);
    expect(await screen.findByRole("button", { name: /Registration form/i })).toBeTruthy();
    expect(screen.queryByText("This ticket asks")).toBeNull();
  });
});

describe("event-wide rows (TEJÁ 0.109.5, eventWideRows)", () => {
  /*
   * This line has no v2 wizard. A host app turns the event-wide rows on for
   * the pricing (commerce) step with `eventWideRows`. One mounted form serves
   * every step and the wizard creates from its LAST emit, so once on, the
   * event's places and form must ride every emit, on every step.
   */
  it("still carries the event's places and form while on a later step", async () => {
    const onChange = vi.fn();
    renderWithConfig(
      <EventForm communityTag="c-1" onChange={onChange} page="settings" eventWideRows communityName="Cobuntu"
        initialData={{ eventCapacity: "26", sharedForm: DIETARY } as any} />,
    );
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const last = onChange.mock.calls.at(-1)![0];
    expect(last.eventCapacity).toBe("26");
    expect(last.sharedForm).toEqual(DIETARY);
  });

  it("the pricing step shows the event's form row with what it asks", async () => {
    renderWithConfig(
      <EventForm communityTag="c-1" onChange={vi.fn()} page="commerce" eventWideRows communityName="Cobuntu"
        initialData={{ sharedForm: DIETARY } as any} />,
    );
    const row = await screen.findByTestId("event-form-row");
    expect(row.textContent).toContain("Registration form");
    expect(row.textContent).toContain("Dietary needs");
  });

  it("off (the default), the pricing step is 0.109.4's: no row, nothing sent", async () => {
    const onChange = vi.fn();
    renderWithConfig(
      <EventForm communityTag="c-1" onChange={onChange} page="commerce" communityName="Cobuntu"
        initialData={{ eventCapacity: "26", sharedForm: DIETARY } as any} />,
    );
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(screen.queryByTestId("event-form-row")).toBeNull();
    const last = onChange.mock.calls.at(-1)![0];
    expect("sharedForm" in last).toBe(false);
    expect("eventCapacity" in last).toBe(false);
  });

  it("the manage drawer and admin (page all) neither show it nor send it", async () => {
    const onChange = vi.fn();
    renderWithConfig(<EventForm communityTag="c-1" onChange={onChange} page="all" communityName="Cobuntu" />);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(screen.queryByTestId("event-form-row")).toBeNull();
    const last = onChange.mock.calls.at(-1)![0];
    expect("sharedForm" in last).toBe(false);
    expect("eventCapacity" in last).toBe(false);
  });
});

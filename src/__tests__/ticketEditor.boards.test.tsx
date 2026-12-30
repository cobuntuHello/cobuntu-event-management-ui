import { describe, it, expect, vi, afterEach } from "vitest";
import { WHOLE_ROW_TONES, lightLook } from "@cobuntu/management-ui-shared";
import * as React from "react";
import { screen, fireEvent, within, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { V2WindowProvider, scrollLockCount } from "@cobuntu/management-ui-shared";
import { renderWithConfig, mockFetch } from "./test-utils";
import { PriceEditModal } from "../components/PriceEditModal";
import { TierEditView } from "../components/PriceEditModal/TierEditView";
import { PlacesField } from "../components/PriceEditModal/PlacesField";
import { BasicsStep } from "../components/PriceEditModal/steps/BasicsStep";
import { DeleteTicketButton, DeleteTicketConfirm, deleteBlockReason } from "../components/PriceEditModal/DeleteTicket";
import { capacityToSend, isSoldOutByLimit, parseCapacity, ticketLimitLabel } from "../components/PriceEditModal/capacity";
import { blankTier, buildTierBody, draftTiersToCreatePayload } from "../components/PriceEditModal/helpers";
import { ModalShell as PageModalShell } from "../page/helpers";
import { Dialog, DialogContent, DialogTitle } from "../ui/dialog";
import { EventForm } from "../components/EventForm";
import type { DraftTier } from "../components/PriceEditModal/types";

/**
 * The Edit ticket window as approved on the 1 Dec boards (T-449, T-451,
 * T-456, T-457, T-450, T-458). Each block names its board.
 */

afterEach(() => cleanup());

const tier = (over: Partial<DraftTier> = {}): DraftTier => ({ ...blankTier("EUR", 1), name: "Standard", price: "40", ...over });

describe("T-449: a limit of 0 is a limit", () => {
  it("reads blank as unlimited and 0 as zero places", () => {
    expect(parseCapacity("")).toBeNull();
    expect(parseCapacity("  ")).toBeNull();
    expect(parseCapacity(null)).toBeNull();
    expect(parseCapacity("0")).toBe(0);
    expect(parseCapacity("26")).toBe(26);
    expect(capacityToSend("0")).toBe(0);
    expect(capacityToSend("")).toBeNull();
  });

  it("calls a ticket sold out once its limit is at or under what it sold", () => {
    expect(isSoldOutByLimit("0")).toBe(true);
    expect(isSoldOutByLimit("4", 4)).toBe(true);
    expect(isSoldOutByLimit("5", 4)).toBe(false);
    expect(isSoldOutByLimit("", 99)).toBe(false);
  });

  it("saves 0 as 0 and Unlimited as null, on update and on create", () => {
    expect(buildTierBody(tier({ capacity: "0" }), {}).capacity).toBe(0);
    expect(buildTierBody(tier({ capacity: "" }), {}).capacity).toBeNull();
    const [zero, open] = draftTiersToCreatePayload([tier({ capacity: "0" }), tier({ name: "Open", capacity: "" })]);
    expect(zero.capacity).toBe(0);
    expect(open.capacity).toBeUndefined();
  });

  it("labels a 0 ticket row as sold out, never as Unlimited", () => {
    const tf = (k: string, v?: Record<string, number>) => `${k}${v ? JSON.stringify(v) : ""}`;
    expect(ticketLimitLabel("0", null, tf)).toBe("soldOutZero");
    expect(ticketLimitLabel("0", 30, tf)).toBe("soldOutZero");
    expect(ticketLimitLabel("", null, tf)).toBe("unlimited");
    expect(ticketLimitLabel("12", null, tf)).toBe('spots{"count":12}');
    expect(ticketLimitLabel("", 30, tf)).toBe('anyOfEvent{"total":30}');
  });

  it("shows 0 left on the Tickets step row (board T449-PlacesLimitedZero)", () => {
    renderWithConfig(
      <EventForm communityTag="c-1" onChange={vi.fn()} page="tickets" communityName="Cobuntu"
        initialData={{ name: "Dinner", tiers: [{ localId: "a", name: "Closed", description: "", price: "10", currency: "EUR", capacity: "0" }] } as any} />,
    );
    expect(screen.getByText(/0 left, sold out/)).toBeTruthy();
  });
});

describe("T-449: Places is Unlimited | Limited (boards T449-PlacesUnlimited, T449-PlacesLimitedZero)", () => {
  function Harness({ initial = "", min = 0, max }: { initial?: string; min?: number; max?: number }) {
    const [v, setV] = React.useState(initial);
    return (
      <>
        <PlacesField value={v} onChange={setV} min={min} max={max} />
        <output data-testid="stored">{JSON.stringify(v)}</output>
      </>
    );
  }
  const stored = () => JSON.parse(screen.getByTestId("stored").textContent!);

  it("starts Unlimited with no stepper, and says who can buy", () => {
    renderWithConfig(<Harness />);
    expect(screen.getByRole("button", { name: "Unlimited" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Limited" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText("Anyone can buy this ticket until sales close.")).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Places" })).toBeNull();
  });

  it("Limited shows the stepper; 0 is allowed and says the ticket is sold out", () => {
    renderWithConfig(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Limited" }));
    expect(stored()).toBe("0");
    expect((screen.getByRole("textbox", { name: "Places" }) as HTMLInputElement).value).toBe("0");
    expect(screen.getByText("How many tickets can be sold before this tier is sold out.")).toBeTruthy();
    expect(screen.getByTestId("places-sold-out").textContent).toContain("0 places left. This ticket is sold out.");
    expect((screen.getByRole("button", { name: "One fewer place" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "One more place" }));
    expect(stored()).toBe("1");
    expect(screen.queryByTestId("places-sold-out")).toBeNull();
  });

  it("a cleared box is 0, never blank (blank would save as unlimited)", () => {
    renderWithConfig(<Harness initial="12" />);
    fireEvent.change(screen.getByRole("textbox", { name: "Places" }), { target: { value: "" } });
    expect(stored()).toBe("0");
  });

  it("Unlimited stores blank, and Limited again brings the last number back", () => {
    renderWithConfig(<Harness initial="12" />);
    fireEvent.click(screen.getByRole("button", { name: "Unlimited" }));
    expect(stored()).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Limited" }));
    expect(stored()).toBe("12");
  });

  it("never goes under what is sold, nor over the event's places", () => {
    renderWithConfig(<Harness initial="5" min={5} max={6} />);
    expect((screen.getByRole("button", { name: "One fewer place" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "One more place" }));
    expect(stored()).toBe("6");
    expect((screen.getByRole("button", { name: "One more place" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("T-451: the ticket stub (boards EditTicket-Top, -Full, -StubFocus)", () => {
  const renderV2 = (t: DraftTier, onUpdate = vi.fn(), onChooseMode = vi.fn()) =>
    renderWithConfig(
      <V2WindowProvider>
        <TierEditView
          t={t}
          onUpdate={onUpdate}
          onEnterStep={vi.fn()}
          draftMode
          eventForm={{ form: null, mode: "event", onChooseMode, onOpenEventForm: vi.fn() }}
        />
      </V2WindowProvider>,
    );

  it("keeps TICKET | PRICE, with a visibly editable name and the amount as the headline", () => {
    renderV2(tier());
    expect(screen.getByTestId("tier-editor-v2")).toBeTruthy();
    const name = screen.getByLabelText("Ticket") as HTMLInputElement;
    expect(name.value).toBe("Standard");
    expect(name.maxLength).toBe(80);
    const price = screen.getByLabelText("Price") as HTMLInputElement;
    expect(price.value).toBe("40");
    expect(price.style.fontSize).toBe("34px");
    expect(price.style.fontWeight).toBe("700");
    // The currency sits small beside it.
    const symbol = within(screen.getByTestId("tier-v2-price")).getByText("€");
    expect(symbol.style.fontSize).toBe("17px");
  });

  it("the name box takes the wizard focus ring and shows n / 80 while editing", () => {
    renderV2(tier({ name: "Early-bird founders pass" }));
    const box = screen.getByTestId("tier-v2-name-box");
    expect(screen.queryByTestId("tier-v2-name-count")).toBeNull();
    fireEvent.focus(screen.getByLabelText("Ticket"));
    expect(box.getAttribute("data-focused")).toBe("true");
    expect(box.style.borderColor === "#cc8450" || box.style.border.includes("rgb(204, 132, 80)")).toBe(true);
    expect(screen.getByTestId("tier-v2-name-count").textContent).toBe("24 / 80");
  });

  it("a long amount steps down so it still fits", () => {
    renderV2(tier({ price: "1250.50" }));
    expect((screen.getByLabelText("Price") as HTMLInputElement).style.fontSize).toBe("28px");
  });

  it("the description is out of the stub, in its own box with a live n/200 count", () => {
    const onUpdate = vi.fn();
    renderV2(tier({ description: "Dinner and wine" }), onUpdate);
    const desc = screen.getByLabelText("Description") as HTMLTextAreaElement;
    expect(desc.tagName).toBe("TEXTAREA");
    expect(desc.maxLength).toBe(200);
    expect(desc.placeholder).toBe("Add what's included (optional)");
    expect(screen.getByTestId("tier-v2-desc-count").textContent).toBe("15 / 200");
    // Not inside the ticket card any more.
    expect(desc.closest(".cw2-ticketcard")).toBeNull();
    fireEvent.change(desc, { target: { value: "Dinner" } });
    expect(onUpdate).toHaveBeenCalledWith({ description: "Dinner" });
  });

  it("the rest keeps its order: more pricing, availability, sign-up form", () => {
    renderV2(tier());
    const labels = ["Description", "More pricing options", "Places", "Sales window", "This ticket asks", "Questions"];
    const nodes = labels.map((l) => screen.getAllByText(l)[0]!);
    for (let i = 1; i < nodes.length; i++) {
      // eslint-disable-next-line no-bitwise
      expect(nodes[i - 1]!.compareDocumentPosition(nodes[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("T-456: 'This ticket asks' is the shared wizard Select, not a native one (board EditTicket-AsksOpen)", async () => {
    const user = userEvent.setup();
    const onChooseMode = vi.fn();
    renderV2(tier(), vi.fn(), onChooseMode);
    expect(document.querySelector("select")).toBeNull();
    const asks = screen.getByRole("combobox", { name: "This ticket asks" });
    expect(asks.getAttribute("data-variant")).toBe("wizard");
    expect(asks.textContent).toContain("The event's form");
    await user.click(asks);
    await user.click(screen.getByRole("option", { name: "Its own form" }));
    expect(onChooseMode).toHaveBeenCalledWith("own");
  });
});

describe("T-456: no native or Radix selects left in the editor", () => {
  it("the currency is the shared Select, codes only (no emoji flags)", async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn();
    mockFetch([]);
    renderWithConfig(<BasicsStep t={tier()} onUpdate={onUpdate} draftMode />);
    const cur = screen.getByRole("combobox", { name: "Currency" });
    expect(document.querySelector("select")).toBeNull();
    await user.click(cur);
    const usd = screen.getByRole("option", { name: "USD" });
    expect(usd.textContent).toBe("USD");
    await user.click(usd);
    expect(onUpdate).toHaveBeenCalledWith({ currency: "USD" });
  });
});

describe("T-457: Delete (boards EditTicket-LastTicket, -DeleteFocus, -DeleteConfirm)", () => {
  it("knows when a ticket cannot go", () => {
    expect(deleteBlockReason(tier(), 1)).toBe("lastTicket");
    expect(deleteBlockReason(tier({ id: "t1", salesCount: 3 }), 3)).toBe("hasSales");
    expect(deleteBlockReason(tier({ id: "t1" }), 2)).toBeNull();
    // An unsaved ticket has no sales to protect.
    expect(deleteBlockReason(tier({ salesCount: 3 }), 2)).toBeNull();
  });

  it("the last ticket: Delete is disabled with its reason beside it", () => {
    const onAsk = vi.fn();
    renderWithConfig(<DeleteTicketButton v2 reason="lastTicket" onAsk={onAsk} />);
    const del = screen.getByRole("button", { name: "Delete" }) as HTMLButtonElement;
    expect(del.disabled).toBe(true);
    const why = screen.getByTestId("delete-ticket-reason");
    expect(why.textContent).toBe("An event needs at least one ticket.");
    expect(del.getAttribute("aria-describedby")).toBe(why.id);
    fireEvent.click(del);
    expect(onAsk).not.toHaveBeenCalled();
  });

  it("a ticket with sales: the same treatment, with the refund reason", () => {
    renderWithConfig(<DeleteTicketButton v2 reason="hasSales" onAsk={vi.fn()} />);
    expect((screen.getByRole("button", { name: "Delete" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("delete-ticket-reason").textContent).toBe("This ticket has sales. Refund them before deleting it.");
  });

  it("uses the wizard's own focus ring, not the browser blue", () => {
    renderWithConfig(<DeleteTicketButton v2 reason={null} onAsk={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Delete" }).className).toContain("emui-wfocus");
    const css = Array.from(document.querySelectorAll("style")).map((s) => s.textContent).join("\n");
    expect(css).toContain(".emui-wfocus:focus-visible{outline:none!important;box-shadow:0 0 0 2px #fff,0 0 0 4px #cc8450!important}");
  });

  it("asks inside the footer: Delete <name>?, Cancel, Delete ticket", () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    renderWithConfig(<DeleteTicketConfirm name="Standard" onCancel={onCancel} onConfirm={onConfirm} />);
    const q = screen.getByRole("alertdialog", { name: "Delete Standard?" });
    fireEvent.click(within(q).getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalled();
    fireEvent.click(within(q).getByRole("button", { name: "Delete ticket" }));
    expect(onConfirm).toHaveBeenCalled();
  });

  const draftProps = (overrides: any = {}) => ({
    communityTag: "c-1", onClose: vi.fn(), onSaved: vi.fn(), showToast: vi.fn(), draftMode: true, onDraftCommit: vi.fn(),
    ...overrides,
  });

  it("in the wizard window: the only ticket cannot be deleted, and says why", async () => {
    mockFetch([]);
    renderWithConfig(
      <V2WindowProvider>
        <PriceEditModal {...draftProps({ initialDraftTiers: [{ ...tier(), localId: "a" }], openTierLocalId: "a", initialDraftSharedForm: null })} />
      </V2WindowProvider>,
    );
    const del = (await screen.findByTestId("delete-ticket")) as HTMLButtonElement;
    expect(del.disabled).toBe(true);
    expect(screen.getByText("An event needs at least one ticket.")).toBeTruthy();
  });

  it("in the wizard window: Delete asks first, and Cancel keeps the ticket", async () => {
    mockFetch([]);
    const user = userEvent.setup();
    renderWithConfig(
      <V2WindowProvider>
        <PriceEditModal {...draftProps({
          initialDraftTiers: [{ ...tier(), localId: "a" }, { ...tier({ name: "Early bird", price: "30" }), localId: "b" }],
          openTierLocalId: "a",
          initialDraftSharedForm: null,
        })} />
      </V2WindowProvider>,
    );
    await user.click(await screen.findByTestId("delete-ticket"));
    const q = screen.getByRole("alertdialog", { name: "Delete Standard?" });
    // No browser dialog was used.
    expect(within(q).getByRole("button", { name: "Delete ticket" })).toBeTruthy();
    await user.click(within(q).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByTestId("delete-ticket")).toBeTruthy();
  });
});

describe("T-450: the page behind a popup does not scroll", () => {
  it("the page's modal shell holds the lock while open and lets go on close", () => {
    const before = scrollLockCount();
    const { unmount } = renderWithConfig(<PageModalShell onClose={vi.fn()}><p>hi</p></PageModalShell>);
    expect(scrollLockCount()).toBe(before + 1);
    unmount();
    expect(scrollLockCount()).toBe(before);
  });

  it("a Dialog holds the lock while it is open", async () => {
    const before = scrollLockCount();
    renderWithConfig(
      <Dialog open>
        <DialogContent><DialogTitle>Title</DialogTitle></DialogContent>
      </Dialog>,
    );
    await waitFor(() => expect(scrollLockCount()).toBeGreaterThan(before));
  });
});

describe("T-458 + refined look: every 'For the whole event' row has an icon tile, all one calm grey well", () => {
  it("capacity, form, approval and what buyers get each show a tile, in the same grey", () => {
    renderWithConfig(
      <EventForm communityTag="c-1" onChange={vi.fn()} page="tickets" communityName="Cobuntu"
        initialData={{ name: "Dinner", tiers: [{ localId: "a", name: "Standard", description: "", price: "40", currency: "EUR", capacity: "" }] } as any} />,
    );
    const bub = (testId: string) => screen.getByTestId(testId).querySelector(".cw2-bub") as HTMLElement;
    // The pastel per-row tones (sky, violet, teal, green) gave way to one grey
    // well in the refined look: the icon says which row it is, not a colour.
    // The test browser drops a colour written as a name (ENG-006), so the row says
    // which tone it wears and the tone itself is read from the table.
    for (const [id, tone] of [["event-capacity-row", "capacity"], ["event-form-row", "form"], ["approval-row", "approval"], ["what-buyers-get-row", "included"]] as const) {
      expect(bub(id).dataset.tint).toBe(tone);
      expect(lightLook(WHOLE_ROW_TONES[tone].bg)).toBe("rgba(21,21,21,.06)");
    }
  });
});

import { describe, it, expect, vi } from "vitest";
import type { ComponentProps } from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { ItemMemberPricesModal, type ItemPricesTier } from "../components/ItemMemberPricesModal";
import { renderWithConfig } from "./test-utils";

/**
 * The whole-event "Member prices" window (T-448, boards T448-WholeModal and
 * T448-WholeModalPersonal).
 */

const SEGMENTS = [
  { id: "seg-free", name: "Free", isFree: true },
  { id: "seg-creators", name: "Creators membership", isFree: false },
  { id: "seg-coach", name: "Pathseekers Coach", isFree: false },
];

const TIERS: ItemPricesTier[] = [
  { key: "t-std", name: "Standard", price: "40", currency: "EUR" },
  { key: "t-early", name: "Early bird", price: "30", currency: "EUR", memberPricingSource: "OWN" },
];

function open(overrides: Partial<ComponentProps<typeof ItemMemberPricesModal>> = {}) {
  const onSave = vi.fn();
  const onClose = vi.fn();
  const onEditTier = vi.fn();
  renderWithConfig(
    <ItemMemberPricesModal
      segments={SEGMENTS}
      value={[]}
      currency="EUR"
      tiers={TIERS}
      scope="community"
      onSave={onSave}
      onClose={onClose}
      onEditTier={onEditTier}
      {...overrides}
    />,
  );
  return { onSave, onClose, onEditTier, modal: screen.getByTestId("item-member-prices") };
}

const save = () => screen.getByTestId("item-member-prices-save");
const toggle = (name: string) => screen.getByRole("switch", { name: `Member price for ${name}` });
const value = (name: string) => screen.getByLabelText(`Discount for ${name}`);

describe("ItemMemberPricesModal", () => {
  it("one flat list of every membership, free ones included, with the muted kind line; off rows are one line", () => {
    const { modal } = open();
    expect(within(modal).getByText("Free")).toBeInTheDocument();
    expect(within(modal).getByText("Free membership")).toBeInTheDocument();
    expect(within(modal).getAllByText("Paid membership")).toHaveLength(2);
    expect(screen.queryByLabelText("Discount for Creators membership")).not.toBeInTheDocument();
  });

  it("Save is off until something changes", () => {
    open({ value: [{ id: "r1", segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 }] });
    expect(save()).toBeDisabled();
    fireEvent.change(value("Creators membership"), { target: { value: "25" } });
    expect(save()).toBeEnabled();
    fireEvent.change(value("Creators membership"), { target: { value: "20" } });
    expect(save()).toBeDisabled();
  });

  it("result line for the first inheriting paid ticket; 100% off reads Free for members", () => {
    open();
    fireEvent.click(toggle("Creators membership"));
    fireEvent.change(value("Creators membership"), { target: { value: "20" } });
    expect(screen.getByTestId("item-price-result")).toHaveTextContent("Standard €40 → €32");
    fireEvent.change(value("Creators membership"), { target: { value: "100" } });
    expect(screen.getByTestId("item-price-result")).toHaveTextContent("Standard €40 → Free for members");
  });

  it("over 100% shows the error and holds Save", () => {
    open();
    fireEvent.click(toggle("Creators membership"));
    fireEvent.change(value("Creators membership"), { target: { value: "120" } });
    expect(screen.getByRole("alert")).toHaveTextContent("A discount can go up to 100%.");
    expect(save()).toBeDisabled();
  });

  it("€ off above the lowest inheriting price is an error naming the membership and the ticket, and holds Save", () => {
    open();
    fireEvent.click(toggle("Pathseekers Coach"));
    const row = screen.getByTestId("item-price-row-seg-coach");
    fireEvent.click(within(row).getByRole("button", { name: "€ off" }));
    fireEvent.change(value("Pathseekers Coach"), { target: { value: "45" } });
    expect(within(row).getByRole("alert")).toHaveTextContent(
      "Pathseekers Coach gets €45 off, more than Standard costs (€40). Lower the amount off or give this ticket its own member prices.",
    );
    expect(save()).toBeDisabled();
  });

  it("€ off EQUAL to the lowest inheriting price is allowed (members get it free): no error, Save on", () => {
    open();
    fireEvent.click(toggle("Pathseekers Coach"));
    const row = screen.getByTestId("item-price-row-seg-coach");
    fireEvent.click(within(row).getByRole("button", { name: "€ off" }));
    fireEvent.change(value("Pathseekers Coach"), { target: { value: "40" } });
    expect(within(row).queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByTestId("item-price-result")).toHaveTextContent("Standard €40 → Free for members");
    expect(save()).toBeEnabled();
  });

  it("a decimal percent shows and saves the same whole percent: 12.5 is 13% off", async () => {
    const { onSave } = open();
    fireEvent.click(toggle("Creators membership"));
    fireEvent.change(value("Creators membership"), { target: { value: "12.5" } });
    expect(screen.getByTestId("item-price-result")).toHaveTextContent("Standard €40 → €34.80");
    fireEvent.change(value("Creators membership"), { target: { value: "99.6" } });
    expect(screen.getByTestId("item-price-result")).toHaveTextContent("Standard €40 → Free for members");
    fireEvent.click(save());
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toEqual([{ segmentId: "seg-creators", mode: "PERCENT_OFF", value: 100 }]);
  });

  it("Save hands back the rows in the API's shape", async () => {
    const { onSave } = open();
    fireEvent.click(toggle("Creators membership"));
    fireEvent.change(value("Creators membership"), { target: { value: "20" } });
    fireEvent.click(toggle("Pathseekers Coach"));
    fireEvent.change(value("Pathseekers Coach"), { target: { value: "30" } });
    fireEvent.click(save());
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toEqual([
      { segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 },
      { segmentId: "seg-coach", mode: "PERCENT_OFF", value: 30 },
    ]);
  });

  it("Turn off clears every membership", async () => {
    const { onSave } = open({ value: [
      { id: "r1", segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 },
      { id: "r2", segmentId: "seg-coach", mode: "PERCENT_OFF", value: 30 },
    ] });
    fireEvent.click(screen.getByTestId("item-member-prices-turn-off"));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith([]));
  });

  it("names a ticket that keeps its own member prices, with Edit opening it", () => {
    const { onEditTier } = open();
    const line = screen.getByTestId("item-prices-own-line");
    expect(line).toHaveTextContent("Early bird keeps its own member prices.");
    fireEvent.click(within(line).getByRole("button", { name: /Edit/ }));
    expect(onEditTier).toHaveBeenCalledWith("t-early");
  });

  it("a seller's own event: the approval note (board T448-WholeModalPersonal)", () => {
    open({ scope: "seller" });
    expect(screen.getByText("The community approves your member prices along with your listing.")).toBeInTheDocument();
  });

  it("a save that fails keeps the window open with the message", async () => {
    open({ onSave: vi.fn(async () => { throw new Error("Nope"); }) });
    fireEvent.click(toggle("Creators membership"));
    fireEvent.change(value("Creators membership"), { target: { value: "20" } });
    fireEvent.click(save());
    expect(await screen.findByText("Nope")).toBeInTheDocument();
  });
});

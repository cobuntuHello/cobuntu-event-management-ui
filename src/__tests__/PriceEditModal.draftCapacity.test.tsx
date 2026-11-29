import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PriceEditModal } from "../components/PriceEditModal";
import { capacityOutcome } from "../components/PriceEditModal/EventCapacitySection";
import { Stepper } from "../components/PriceEditModal/_primitives";
import { blankTier } from "../components/PriceEditModal/helpers";
import { renderWithConfig, mockFetch } from "./test-utils";

/**
 * Creation wizard v2: the event's places while creating (T-440), and the rule
 * approved on 28 Nov: same rule (whichever fills first stops sales), but the
 * screen stops contradictions. A ticket can never have more places than the
 * event; lowering the event lowers a ticket above it; one line says what the
 * numbers add up to.
 */
const props = (over: any = {}) => ({
  communityTag: "c-1",
  onClose: vi.fn(),
  onSaved: vi.fn(),
  showToast: vi.fn(),
  draftMode: true,
  onDraftCommit: vi.fn(),
  ...over,
});

describe("event capacity while creating (v2)", () => {
  it("shows the section when the wizard holds the places, and reads nothing", async () => {
    const fetchMock = mockFetch([]);
    renderWithConfig(<PriceEditModal {...props({ initialDraftEventCapacity: "26" })} />);
    expect(await screen.findByText("Event capacity (optional)")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Not set")).toHaveValue("26");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lowering the event's places lowers a ticket above them, and Save hands both back", async () => {
    const user = userEvent.setup();
    mockFetch([]);
    const onDraftCommit = vi.fn();
    renderWithConfig(
      <PriceEditModal
        {...props({
          onDraftCommit,
          initialDraftEventCapacity: "40",
          initialDraftTiers: [{ ...blankTier(), name: "Dinner", price: "65", capacity: "30" }],
        })}
      />,
    );
    const cap = await screen.findByPlaceholderText("Not set");
    fireEvent.change(cap, { target: { value: "26" } });
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(onDraftCommit).toHaveBeenCalled());
    const payload = onDraftCommit.mock.calls[0][0];
    expect(payload.eventCapacity).toBe("26");
    expect(payload.tiers.find((t: any) => t.name === "Dinner").capacity).toBe("26");
  });

  it("v1's wizard (no places passed) still hands back no capacity", async () => {
    const user = userEvent.setup();
    mockFetch([]);
    const onDraftCommit = vi.fn();
    renderWithConfig(
      <PriceEditModal {...props({ onDraftCommit, initialDraftTiers: [{ ...blankTier(), name: "Dinner", price: "65" }] })} />,
    );
    await screen.findByRole("button", { name: /Dinner/ });
    expect(screen.queryByText("Event capacity (optional)")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(onDraftCommit).toHaveBeenCalled());
    expect(onDraftCommit.mock.calls[0][0].eventCapacity).toBeUndefined();
  });
});

describe("Stepper max: a ticket's places stop at the event's", () => {
  it("caps a typed number and a step up", () => {
    const onChange = vi.fn();
    const { rerender } = renderWithConfig(<Stepper value="25" onChange={onChange} max={26} ariaLabel="Places" />);
    fireEvent.change(screen.getByLabelText("Places"), { target: { value: "30" } });
    expect(onChange).toHaveBeenLastCalledWith("26");
    rerender(<Stepper value="26" onChange={onChange} max={26} ariaLabel="Places" />);
    fireEvent.click(screen.getAllByRole("button")[1]!);
    expect(onChange).toHaveBeenLastCalledWith("26");
  });
});

describe("capacityOutcome: which fills first", () => {
  it("tickets add up to more: the event's places stop sales", () => {
    expect(capacityOutcome(26, [20, 10])).toEqual({ kind: "over", total: 30, capacity: 26 });
  });
  it("a ticket with no limit: the event's places decide", () => {
    expect(capacityOutcome(26, [20, null])).toEqual({ kind: "uncapped", capacity: 26 });
  });
  it("tickets add up to less: the event's places are never reached", () => {
    expect(capacityOutcome(26, [10, 10])).toEqual({ kind: "under", total: 20, capacity: 26 });
  });
  it("exactly the event's places", () => {
    expect(capacityOutcome(26, [16, 10])).toEqual({ kind: "exact", capacity: 26 });
  });
});

/**
 * Cancel event and Reopen event (T-517), which replaced Publish/Unpublish.
 */
import { describe, it, expect, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CancelEventModal } from "../components/CancelEventModal";
import { renderWithConfig, mockFetch } from "./test-utils";

const baseProps = (overrides: any = {}) => ({
  event: { id: "evt-1" },
  communityTag: "c-1",
  isCancelled: false,
  isPaid: false,
  attendeeCount: 0,
  onClose: vi.fn(),
  onDone: vi.fn(),
  showToast: vi.fn(),
  ...overrides,
});

describe("CancelEventModal", () => {
  it("posts to /cancel and says the event is cancelled", async () => {
    const user = userEvent.setup();
    const fetchMock = mockFetch([{ method: "POST", url: /\/events\/evt-1\/cancel$/, body: {} }]);
    const props = baseProps();
    renderWithConfig(<CancelEventModal {...props} />);

    await user.click(screen.getByRole("button", { name: "Cancel event" }));

    await waitFor(() => expect(props.onDone).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/events\/evt-1\/cancel$/);
    expect(props.showToast).toHaveBeenCalledWith("Event cancelled");
  });

  it("posts to /reopen on a cancelled event", async () => {
    const user = userEvent.setup();
    const fetchMock = mockFetch([{ method: "POST", url: /\/events\/evt-1\/reopen$/, body: {} }]);
    const props = baseProps({ isCancelled: true });
    renderWithConfig(<CancelEventModal {...props} />);

    await user.click(screen.getByRole("button", { name: "Reopen event" }));

    await waitFor(() => expect(props.onDone).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/events\/evt-1\/reopen$/);
    expect(props.showToast).toHaveBeenCalledWith("Event reopened");
  });

  it("says reopening brings nobody back and leaves the listings paused", () => {
    renderWithConfig(<CancelEventModal {...baseProps({ isCancelled: true })} />);
    expect(screen.getByText("Nobody gets their place back, and nobody is charged again.")).toBeInTheDocument();
    expect(screen.getByText(/Its listings stay paused/)).toBeInTheDocument();
  });

  it("warns that buyers are refunded on a paid event", () => {
    renderWithConfig(<CancelEventModal {...baseProps({ isPaid: true, attendeeCount: 3 })} />);
    expect(screen.getByText("Every buyer is refunded")).toBeInTheDocument();
    expect(screen.getByText("3 people lose their place")).toBeInTheDocument();
  });

  it("tells the host to cancel on Luma too when the event came from Luma", () => {
    renderWithConfig(<CancelEventModal {...baseProps({ event: { id: "evt-1", originPlatform: "LUMA" } })} />);
    expect(screen.getByText("Cancel it on Luma too")).toBeInTheDocument();
    expect(screen.getByText(/People who signed up on Luma keep their place/)).toBeInTheDocument();
  });

  it("says a Luma copy of a Cobuntu event is cancelled too, and Reopen will not bring it back there", () => {
    renderWithConfig(<CancelEventModal {...baseProps({ event: { id: "evt-1", lumaCopy: true } })} />);
    expect(screen.getByText("Cancelled on Luma too")).toBeInTheDocument();
    expect(screen.getByText(/back here only, not on Luma/)).toBeInTheDocument();
    expect(screen.queryByText("Cancel it on Luma too")).toBeNull();
  });

  it("counts only the places booked on Cobuntu: Luma's guests are left to Luma", () => {
    const attendees = [
      { status: "APPROVED", importedFrom: null, saleId: "s-1" },
      { status: "APPROVED", importedFrom: null, saleId: null },
      { status: "APPROVED", importedFrom: "LUMA", saleId: null },
      { status: "APPROVED", importedFrom: "LUMA", saleId: "s-2" },
      { status: "CANCELLED", importedFrom: null, saleId: null },
    ];
    renderWithConfig(<CancelEventModal {...baseProps({ event: { id: "evt-1", originPlatform: "LUMA", attendees }, attendeeCount: 4 })} />);
    expect(screen.getByText("3 people lose their place")).toBeInTheDocument();
  });

  it("shows the backend's reason when it refuses", async () => {
    const user = userEvent.setup();
    mockFetch([{ method: "POST", url: /\/cancel$/, status: 400, body: { error: "This event has already started." } }]);
    const props = baseProps();
    renderWithConfig(<CancelEventModal {...props} />);
    await user.click(screen.getByRole("button", { name: "Cancel event" }));
    await waitFor(() => expect(props.showToast).toHaveBeenCalledWith("This event has already started."));
    expect(props.onDone).not.toHaveBeenCalled();
  });

  it("Keep the event closes without calling anything", async () => {
    const user = userEvent.setup();
    const fetchMock = mockFetch([]);
    const props = baseProps();
    renderWithConfig(<CancelEventModal {...props} />);
    await user.click(screen.getByRole("button", { name: "Keep the event" }));
    expect(props.onClose).toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

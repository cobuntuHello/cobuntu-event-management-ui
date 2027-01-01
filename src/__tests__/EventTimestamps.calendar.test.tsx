import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { EventTimestamps } from "../ui/event-timestamps";
import { renderWithConfig } from "./test-utils";

/**
 * Creation wizard v2's calendar-page layout (approved 28 Nov 2026, canvas
 * PlayDateB): the start day as a tear-off page that opens the start date,
 * Starts and Ends each with their date AND time (the user asked "what about
 * the start date?" when only the end had one), how long it runs, the timezone.
 */
const base = (over: Record<string, unknown> = {}) => ({
  startDate: new Date(2026, 11, 13),
  endDate: new Date(2026, 11, 13),
  startTime: "20:00",
  endTime: "23:00",
  timezone: "Europe/Lisbon",
  onStartDateChange: vi.fn(),
  onEndDateChange: vi.fn(),
  onStartTimeChange: vi.fn(),
  onEndTimeChange: vi.fn(),
  onTimezoneChange: vi.fn(),
  calendar: true,
  ...over,
});

describe("EventTimestamps calendar layout", () => {
  it("shows the start day as a calendar page", () => {
    renderWithConfig(<EventTimestamps {...base()} />);
    expect(screen.getByText("Dec")).toBeTruthy();
    expect(screen.getByText("13")).toBeTruthy();
    expect(screen.getByText("Sunday")).toBeTruthy();
  });

  it("gives Starts and Ends each a date and a time, and says how long it runs", () => {
    renderWithConfig(<EventTimestamps {...base()} />);
    expect(screen.getByText("Starts")).toBeTruthy();
    expect(screen.getByText("Ends")).toBeTruthy();
    expect(screen.getAllByText("Sun, 13 Dec")).toHaveLength(2);
    expect(screen.getByText("20:00")).toBeTruthy();
    expect(screen.getByText("23:00")).toBeTruthy();
    expect(screen.getByText("3 hours")).toBeTruthy();
  });

  it("the page itself opens the start date", () => {
    renderWithConfig(<EventTimestamps {...base()} />);
    fireEvent.click(screen.getByRole("button", { name: "Change the start date" }));
    expect(screen.getByRole("grid")).toBeTruthy();
  });

  it("Date to be announced hides the pickers and keeps the choice", () => {
    renderWithConfig(<EventTimestamps {...base({ tba: true, onTbaChange: vi.fn() })} />);
    expect(screen.queryByText("Starts")).toBeNull();
    expect(screen.getByRole("radio", { name: "Add date later" })).toBeChecked();
  });

  it("the default layout is unchanged (manage drawer, admin)", () => {
    renderWithConfig(<EventTimestamps {...base({ calendar: false })} />);
    expect(screen.getByText("Start")).toBeTruthy();
    expect(screen.queryByText("Starts")).toBeNull();
  });
});

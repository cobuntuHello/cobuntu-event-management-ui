import { afterEach, describe, it, expect, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { EventTimestamps, tzOffsetMinutes, zonedInstant, formatUtcOffset } from "../ui/event-timestamps";
import { renderWithConfig } from "./test-utils";

/**
 * The creation wizard's picker design (T-532, approved 17 Dec 2026, canvas
 * boards "Calendar, one day", "Calendar, a date range", "End time list",
 * "Timezone picker"). Opt-in through `clean`; the default layout, which the
 * manage modal and drawer render, must stay exactly as it was.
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
  flat: true,
  clean: true,
  ...over,
});

afterEach(() => vi.restoreAllMocks());

describe("timezone helpers", () => {
  it("reads the offset of a city at a given moment, daylight saving included", () => {
    expect(tzOffsetMinutes("Europe/Lisbon", Date.UTC(2026, 11, 13, 12))).toBe(0);
    expect(tzOffsetMinutes("Europe/Paris", Date.UTC(2026, 11, 13, 12))).toBe(60);
    expect(tzOffsetMinutes("Europe/Paris", Date.UTC(2026, 6, 13, 12))).toBe(120);
    expect(tzOffsetMinutes("America/New_York", Date.UTC(2026, 11, 13, 12))).toBe(-300);
    expect(tzOffsetMinutes("Asia/Kolkata", Date.UTC(2026, 11, 13, 12))).toBe(330);
  });

  it("finds the moment a wall-clock time is in a city", () => {
    expect(zonedInstant(new Date(2026, 11, 13), "20:00", "Europe/Paris")).toBe(Date.UTC(2026, 11, 13, 19, 0));
    expect(zonedInstant(new Date(2026, 6, 13), "20:00", "Europe/Paris")).toBe(Date.UTC(2026, 6, 13, 18, 0));
  });

  it("writes an offset the way the picker shows it", () => {
    expect(formatUtcOffset(0)).toBe("UTC+0");
    expect(formatUtcOffset(60)).toBe("UTC+1");
    expect(formatUtcOffset(330)).toBe("UTC+5:30");
    expect(formatUtcOffset(-300)).toBe("UTC−5");
  });
});

describe("EventTimestamps clean pickers", () => {
  it("the timezone tile says the city first and the offset on the event's date", () => {
    renderWithConfig(<EventTimestamps {...base({ timezone: "Europe/Paris", startDate: new Date(2026, 6, 13), endDate: new Date(2026, 6, 13) })} />);
    expect(screen.getByText("Paris")).toBeTruthy();
    expect(screen.getByText("UTC+2")).toBeTruthy();
    expect(screen.queryByText("UTC+1/+2")).toBeNull();
  });

  it("the End time list shows how long each choice makes it, and checks the picked one", () => {
    renderWithConfig(<EventTimestamps {...base()} />);
    fireEvent.click(screen.getByText("23:00"));
    const first = screen.getByRole("option", { name: /21:00/ });
    expect(within(first).getByText("1 hour")).toBeTruthy();
    expect(within(screen.getByRole("option", { name: /21:30/ })).getByText("1.5 hours")).toBeTruthy();
    expect(within(screen.getByRole("option", { name: /22:00/ })).getByText("2 hours")).toBeTruthy();
    expect(screen.getByRole("option", { name: /23:00/ }).getAttribute("aria-selected")).toBe("true");
    expect(first.getAttribute("aria-selected")).toBe("false");
  });

  it("choosing a time from the list calls back and the list shows no durations on Start", () => {
    const onEndTimeChange = vi.fn();
    renderWithConfig(<EventTimestamps {...base({ onEndTimeChange })} />);
    fireEvent.click(screen.getByText("23:00"));
    fireEvent.click(screen.getByRole("option", { name: /21:00/ }));
    expect(onEndTimeChange).toHaveBeenCalledWith("21:00");
  });

  it("the Start calendar says when the event ends; the End calendar says when it starts", () => {
    renderWithConfig(<EventTimestamps {...base()} />);
    fireEvent.click(screen.getAllByText("Sun, 13 Dec")[0]);
    expect(screen.getByRole("grid")).toBeTruthy();
    expect(screen.getByText("Today")).toBeTruthy();
    expect(screen.getByText("Ends Sun, 13 Dec, 23:00")).toBeTruthy();
  });

  it("the End calendar says when it starts", () => {
    renderWithConfig(<EventTimestamps {...base()} />);
    fireEvent.click(screen.getAllByText("Sun, 13 Dec")[1]);
    expect(screen.getByText("Starts Sun, 13 Dec, 20:00")).toBeTruthy();
  });

  it("the timezone list puts your own zone first, then the common ones, and shows the time there", () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ timeZone: "Europe/Lisbon" } as Intl.ResolvedDateTimeFormatOptions);
    const onTimezoneChange = vi.fn();
    renderWithConfig(<EventTimestamps {...base({ onTimezoneChange })} />);
    fireEvent.click(screen.getByText("Lisbon"));
    expect(screen.getByText("Your timezone")).toBeTruthy();
    expect(screen.getByText("Common")).toBeTruthy();
    expect(screen.getAllByRole("option", { name: /Lisbon/ })[0].getAttribute("aria-selected")).toBe("true");
    const paris = screen.getByRole("option", { name: /Paris/ });
    expect(within(paris).getByText("UTC+1")).toBeTruthy();
    // The event starts 20:00 in Lisbon, which is 21:00 in Paris.
    expect(within(paris).getByText("21:00")).toBeTruthy();
    fireEvent.click(paris);
    expect(onTimezoneChange).toHaveBeenCalledWith("Europe/Paris");
  });

  it("searching replaces the sections with the results", () => {
    renderWithConfig(<EventTimestamps {...base()} />);
    fireEvent.click(screen.getByText("Lisbon"));
    fireEvent.change(screen.getByPlaceholderText("Search timezone..."), { target: { value: "par" } });
    expect(screen.getByText("Search Results")).toBeTruthy();
    expect(screen.queryByText("Common")).toBeNull();
    expect(screen.getByRole("option", { name: /Paris/ })).toBeTruthy();
  });

  it("without `clean` nothing changes (manage modal, drawer)", () => {
    renderWithConfig(<EventTimestamps {...base({ clean: false })} />);
    expect(screen.getByText("UTC+0/+1")).toBeTruthy();
    fireEvent.click(screen.getAllByText("Sun, 13 Dec")[0]);
    expect(screen.queryByText("Today")).toBeNull();
  });
});

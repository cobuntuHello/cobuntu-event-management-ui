/**
 * Every window looks the same at its edges: the icon well, title and line in
 * the header with the X chip at the top right, and right-aligned footer
 * buttons where the secondary (Cancel / Close / Back) is a MUTED FILL, never a
 * ghost word, and the primary is the brand colour.
 *
 * Plus the Edit location window's own redesign: one line per location, no
 * repeated pins, and no suggestion list opening by itself.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { screen, fireEvent, act } from "@testing-library/react";
import { renderWithConfig } from "./test-utils";

vi.mock("../lib/google-maps", async (orig) => {
  const real: any = await orig();
  return {
    ...real,
    isGoogleMapsConfigured: () => true,
    searchLocations: vi.fn(async () => [
      { place_id: "p1", description: "TEJÁ House, Lisboa", main_text: "TEJÁ HOUSE", secondary_text: "Lisboa" },
    ]),
  };
});

import { searchLocations } from "../lib/google-maps";
import { ModalHeading, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE, MODAL_BUTTON_PRIMARY } from "../ui/modal-heading";
import { EventLocationsField, type EventLocationValue } from "../ui/event-locations-field";

const src = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");

const EDIT_WINDOWS = [
  "Accessibility", "AfterCheckout", "DateTime", "Distribution", "Location",
  "Name", "RefundPolicy", "Slug", "Tags", "Viewability",
].map((n) => `components/${n}EditModal.tsx`);

describe("the footer buttons", () => {
  it("make the secondary a muted fill, the same height as the primary", () => {
    expect(MODAL_BUTTON_SECONDARY).toContain("h-10");
    expect(MODAL_BUTTON_PRIMARY).toContain("h-10");
    expect(MODAL_BUTTON_SECONDARY).not.toContain("bg-transparent");
    expect(String(MODAL_BUTTON_SECONDARY_STYLE.background)).toContain("7%");
  });

  it.each(EDIT_WINDOWS)("%s uses them, with no ghost Cancel left", (f) => {
    const s = src(f);
    expect(s).toContain("MODAL_BUTTON_SECONDARY");
    expect(s).toContain("MODAL_BUTTON_PRIMARY");
    expect(s).not.toContain("text-zinc-500 rounded-lg hover:bg-zinc-100");
  });

  it("the ticket editor's Duplicate is a secondary, not a second dark button", () => {
    const s = src("components/PriceEditModal.tsx");
    expect(s).not.toContain('bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 cursor-pointer transition-colors"');
    expect(s).not.toContain("text-zinc-600 hover:text-zinc-900");
  });

  it.each(["page/modals/AddAttendeesModal.tsx", "page/modals/InviteGuestsModal.tsx", "components/PromoteAttendeeModal.tsx", "components/EventImagesDialog.tsx"])(
    "%s uses them too",
    (f) => {
      expect(src(f)).toContain("MODAL_BUTTON_SECONDARY");
    },
  );
});

describe("the X", () => {
  it("ModalHeading draws it when given onClose, and it closes", () => {
    const onClose = vi.fn();
    renderWithConfig(<ModalHeading icon={<span />} title="Edit event name" onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(EDIT_WINDOWS)("%s passes onClose to its heading", (f) => {
    expect(src(f)).toContain("<ModalHeading onClose={onClose}");
  });
});

describe("Edit location", () => {
  const saved: EventLocationValue = {
    key: "a", kind: "PHYSICAL", address: "TEJÁ House, Cais do Sodré 5, 1200-450 Lisboa, Portugal",
    latitude: 38.7, longitude: -9.1, url: "", isPrimary: true,
  };

  beforeEach(() => {
    vi.useFakeTimers();
    (searchLocations as any).mockClear();
  });

  it("does not open the place list by itself for a saved address", async () => {
    renderWithConfig(<EventLocationsField compact value={[saved]} onChange={() => {}} />);
    await act(async () => { vi.advanceTimersByTime(500); });
    expect(searchLocations).not.toHaveBeenCalled();
    expect(screen.queryByText("TEJÁ HOUSE")).toBeNull();
    vi.useRealTimers();
  });

  it("searches once the host types", async () => {
    const onChange = vi.fn();
    const { rerender } = renderWithConfig(<EventLocationsField compact value={[saved]} onChange={onChange} />);
    fireEvent.change(screen.getByDisplayValue(saved.address), { target: { value: "TEJÁ" } });
    const next = onChange.mock.calls[0][0];
    rerender(<EventLocationsField compact value={next} onChange={onChange} />);
    await act(async () => { vi.advanceTimersByTime(400); });
    expect(searchLocations).toHaveBeenCalledWith("TEJÁ");
    vi.useRealTimers();
  });

  it("is one line per location: no 'In person' heading", () => {
    renderWithConfig(<EventLocationsField compact value={[saved]} onChange={() => {}} />);
    expect(screen.getByTestId("location-row-compact")).toBeTruthy();
    expect(screen.queryByText("In person")).toBeNull();
    vi.useRealTimers();
  });

  it("is switched on by the window only, so the classic create dialog is unchanged", () => {
    expect(src("components/LocationEditModal.tsx")).toContain("compact");
    expect(src("components/EventForm.tsx")).not.toMatch(/<EventLocationsField[^/]*compact/);
  });
});

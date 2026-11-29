import { describe, it, expect, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LocationEditModal } from "../components/LocationEditModal";
import { renderWithConfig, mockFetch, putCalls } from "./test-utils";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const event = {
  id: "evt-1",
  physicalLocation: "123 Main St",
  onlineUrl: "https://meet.example.com/room",
};

const baseProps = (overrides: Record<string, unknown> = {}) => ({
  event,
  communityTag: "c-1",
  onClose: vi.fn(),
  onSaved: vi.fn(),
  showToast: vi.fn(),
  ...overrides,
});

describe("LocationEditModal", () => {
  it("renders the heading and preloads the existing physical + online locations", () => {
    renderWithConfig(<LocationEditModal {...baseProps()} />);
    expect(screen.getByText(/edit location/i)).toBeInTheDocument();
    expect(screen.getByDisplayValue("123 Main St")).toBeInTheDocument();
    expect(screen.getByDisplayValue("https://meet.example.com/room")).toBeInTheDocument();
  });

  it("on Save: PUTs the full locations[] set (Phase 2), toasts, calls onSaved", async () => {
    const fetchMock = mockFetch([
      { method: "PUT", url: "/events/evt-1", body: { ok: true } },
    ]);
    const user = userEvent.setup();
    const props = baseProps();
    renderWithConfig(<LocationEditModal {...props} />);

    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(props.onSaved).toHaveBeenCalled());
    expect(props.showToast).toHaveBeenCalledWith("Location updated");

    // Phase 2: the modal sends locations[] (the source of truth), not the flat
    // fields — so editing never drops the event's other locations.
    const body = JSON.parse((putCalls(fetchMock)[0][1] as RequestInit).body as string);
    expect(Object.keys(body)).toEqual(["locations"]);
    expect(body.locations).toEqual([
      { kind: "PHYSICAL", address: "123 Main St", latitude: null, longitude: null, url: null, isPrimary: true, sortOrder: 0 },
      { kind: "ONLINE", address: null, latitude: null, longitude: null, url: "https://meet.example.com/room", isPrimary: false, sortOrder: 1 },
    ]);
  });

  it("on backend error: surfaces the error via showToast, does NOT call onSaved", async () => {
    mockFetch([
      { method: "PUT", url: "/events/evt-1", status: 400, body: { error: "Bad URL" } },
    ]);
    const user = userEvent.setup();
    const props = baseProps();
    renderWithConfig(<LocationEditModal {...props} />);

    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(props.showToast).toHaveBeenCalledWith("Bad URL"));
    expect(props.onSaved).not.toHaveBeenCalled();
  });

  it("an event with no location saves an empty locations[]", async () => {
    const fetchMock = mockFetch([
      { method: "PUT", url: "/events/evt-1", body: { ok: true } },
    ]);
    const user = userEvent.setup();
    renderWithConfig(<LocationEditModal {...baseProps({ event: { id: "evt-1", physicalLocation: "", onlineUrl: "" } })} />);

    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(putCalls(fetchMock)).toHaveLength(1));
    const body = JSON.parse((putCalls(fetchMock)[0][1] as RequestInit).body as string);
    expect(body).toEqual({ locations: [] });
  });

  it("preloaded physicalLatitude/Longitude are forwarded to the backend on save", async () => {
    // Regression guard for the previous bug where the modal dropped
    // coordinates on the floor — the community-app event detail map
    // requires both lat AND lng to render, so any save that omitted
    // them silently disabled the map for that event.
    const fetchMock = mockFetch([
      { method: "PUT", url: "/events/evt-1", body: { ok: true } },
    ]);
    const user = userEvent.setup();
    renderWithConfig(
      <LocationEditModal
        {...baseProps({
          event: {
            id: "evt-1",
            physicalLocation: "Casa Capitão",
            onlineUrl: "",
            physicalLatitude: 38.7223,
            physicalLongitude: -9.1393,
          },
        })}
      />,
    );

    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(putCalls(fetchMock)).toHaveLength(1));
    const body = JSON.parse((putCalls(fetchMock)[0][1] as RequestInit).body as string);
    // Coordinates now ride on the physical location row.
    const physical = body.locations.find((l: any) => l.kind === "PHYSICAL");
    expect(physical.latitude).toBe(38.7223);
    expect(physical.longitude).toBe(-9.1393);
  });
});

describe("the location field's affordances", () => {
  /*
   * The clear control was a bare 16px X pinned to `right-3` — the same
   * coordinate as the loading spinner, so the two sat on top of each other
   * mid-search — and it carried no accessible name at all.
   */
  it("names the in-field clear control", async () => {
    const { EventLocationSelector } = await import("../ui/event-location-selector");
    renderWithConfig(
      <EventLocationSelector
        physicalLocation="Rua Garrett 10"
        onlineUrl=""
        onPhysicalLocationChange={vi.fn()}
        onOnlineUrlChange={vi.fn()}
        hideHeader
      />,
    );
    expect(screen.getByLabelText("Remove location")).toBeInTheDocument();
  });

  it("offers a named Remove once an address is in", async () => {
    const { EventLocationSelector } = await import("../ui/event-location-selector");
    const onChange = vi.fn();
    renderWithConfig(
      <EventLocationSelector
        physicalLocation="Rua Garrett 10"
        onlineUrl=""
        onPhysicalLocationChange={onChange}
        onOnlineUrlChange={vi.fn()}
        hideHeader
      />,
    );
    const remove = screen.getByRole("button", { name: "Remove" });
    await userEvent.click(remove);
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("shows nothing to remove when the field is empty", async () => {
    const { EventLocationSelector } = await import("../ui/event-location-selector");
    renderWithConfig(
      <EventLocationSelector
        physicalLocation=""
        onlineUrl=""
        onPhysicalLocationChange={vi.fn()}
        onOnlineUrlChange={vi.fn()}
        hideHeader
      />,
    );
    expect(screen.queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Remove location")).not.toBeInTheDocument();
  });
});

describe("the location modal's chrome", () => {
  /*
   * These two read the modal's JSX, so they read it with COMMENTS STRIPPED.
   *
   * The `hideClose` assertion below used to run against the raw source, and
   * when the prop was removed the test kept passing -- because the comment
   * left in its place explained why it had gone, and the word was still in
   * the file. A source assertion that a comment can satisfy is not an
   * assertion.
   */
  const locationModalCode = () => {
    const src = readFileSync(resolve(__dirname, "../components/EventForm.tsx"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:])\/\/.*$/gm, "$1");
    return src.slice(src.indexOf("open={isLocationOpen}"), src.indexOf("open={isTagsOpen}"));
  };

  it("has a top-right X, and it is the muted circular one", () => {
    // Reversed by request. The house rule it used to cite (bottom actions, no
    // top-right X) still holds for short confirm dialogs; this is a form you
    // can open, change your mind about, and want out of without reading to
    // the end of it.
    expect(locationModalCode()).not.toContain("hideClose");
  });

  it("closes with a secondary button labelled Close, not an outline Cancel", () => {
    // Secondary, not outline: an outline button reads as equal weight to Done
    // and competes with it.
    //
    // "Close", not "Cancel": both buttons call setIsLocationOpen(false) and
    // nothing is rolled back, so "Cancel" promised a discard it never did.
    const modal = locationModalCode();
    expect(modal).toMatch(/variant="secondary"[\s\S]*?>\{tf\("close"\)\}</);
    expect(modal).not.toMatch(/>Cancel</);
    expect(modal).not.toMatch(/\{tf\("cancel"\)\}/);
  });
});

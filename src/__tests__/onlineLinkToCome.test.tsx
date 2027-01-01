/**
 * An event can be online before its link exists [ENG-010], and the link field
 * looks the same creating as editing [ENG-009].
 */
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EventForm, type EventFormData } from "../components/EventForm";
import { EventLocationWindow } from "../components/EventLocationWindow";
import { LocationEditModal } from "../components/LocationEditModal";
import {
  completeOnlineUrl, locationErrors, locationHasContent, locationsFromSaved, locationsPayloadOf, makeLocation,
  type EventLocationValue,
} from "../ui/event-locations-field";
import { mockFetch, putCalls, renderWithConfig } from "./test-utils";

const LATER = "I'll add the link later";
const online = (patch: Partial<EventLocationValue> = {}): EventLocationValue => ({ ...makeLocation("ONLINE", true), ...patch });

/** The create window with real state behind it, as the form holds it. */
function CreateWindow({ start = [], onSave, seen }: { start?: EventLocationValue[]; onSave: () => void; seen?: (v: EventLocationValue[]) => void }) {
  const [value, setValue] = useState(start);
  return <EventLocationWindow value={value} onChange={(v) => { setValue(v); seen?.(v); }} onSave={onSave} onClose={() => {}} />;
}

describe("[ENG-009] the field in the create window", () => {
  it.each([["ONLINE", "Meeting link"], ["PHYSICAL", "Address"]] as const)("%s sits inside a framed row, inside its card", (kind, label) => {
    renderWithConfig(<CreateWindow start={[{ ...makeLocation(kind, true), url: "zoom.us/j/1", address: "Porto" }]} onSave={() => {}} />);
    const input = screen.getByLabelText(label);
    const frame = input.closest('[data-testid="location-row-frame"]')!;
    expect(frame).toBeTruthy();
    expect(screen.getByTestId(`location-card-${kind.toLowerCase()}`).contains(frame)).toBe(true);
    // The icon and the X are inside the same frame, not beside it.
    expect(frame.querySelector("svg")).toBeTruthy();
    expect(frame.contains(screen.getByRole("button", { name: "Remove location" }))).toBe(true);
    // The window's general style draws a border round every input but these.
    expect(input.className).toContain("cw2-bare");
  });

  it("draws the same frame in the edit window", () => {
    renderWithConfig(<LocationEditModal event={{ id: "e", onlineUrl: "https://zoom.us/j/1" }} communityTag="c" onClose={() => {}} onSaved={() => {}} showToast={() => {}} />);
    expect(screen.getByDisplayValue("https://zoom.us/j/1").closest('[data-testid="location-row-frame"]')).toBeTruthy();
  });

  it("completes a link pasted without https://", () => {
    expect(completeOnlineUrl(" meet.google.com/abc-defg-hij ")).toBe("https://meet.google.com/abc-defg-hij");
    expect(completeOnlineUrl("zoom.us:443/j/1")).toBe("https://zoom.us:443/j/1");
    expect(completeOnlineUrl("http://my.site/live")).toBe("http://my.site/live");
    expect(locationErrors([online({ url: "meet.google.com/abc-defg-hij" })])).toEqual({});
    expect(locationsPayloadOf([online({ url: "meet.google.com/abc-defg-hij" })])[0].url).toBe("https://meet.google.com/abc-defg-hij");
  });

  it("still refuses what is not a link", () => {
    for (const bad of ["zoom", "ask me", "ana@gmail.com", "mailto:a@b.com", "javascript:alert(1)", "https://localhost"]) {
      const row = online({ url: bad });
      expect(locationErrors([row])[row.key], bad).toMatch(/doesn't look like a link/);
    }
  });

  it("shows the full link once the host leaves the field, and no error while typing", async () => {
    const user = userEvent.setup();
    renderWithConfig(<CreateWindow start={[online()]} onSave={() => {}} />);
    const input = screen.getByLabelText("Meeting link");
    await user.type(input, "zoom.us/j/1");
    expect(screen.queryByRole("alert")).toBeNull();
    await user.tab();
    expect(input).toHaveValue("https://zoom.us/j/1");
  });
});

describe("[ENG-010] I'll add the link later", () => {
  it("is refused without the link until the host chooses it", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const seen = vi.fn();
    renderWithConfig(<CreateWindow start={[online()]} onSave={onSave} seen={seen} />);
    await user.click(screen.getByTestId("location-window-save"));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toMatch(/Add a link, or choose/);

    await user.click(screen.getByRole("switch", { name: LATER }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText(/People see "Online, link to come" until you add it/)).toBeTruthy();
    await user.click(screen.getByTestId("location-window-save"));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(locationsPayloadOf(seen.mock.lastCall![0])).toEqual([
      { kind: "ONLINE", address: null, latitude: null, longitude: null, url: null, isPrimary: true, sortOrder: 0 },
    ]);
  });

  it("typing a link switches it off, and switching it on takes the link out", async () => {
    const user = userEvent.setup();
    const seen = vi.fn();
    renderWithConfig(<CreateWindow start={[online({ linkLater: true })]} onSave={() => {}} seen={seen} />);
    const later = screen.getByRole("switch", { name: LATER });
    await user.type(screen.getByLabelText("Meeting link"), "https://zoom.us/j/1");
    expect(later).not.toBeChecked();
    expect(locationsPayloadOf(seen.mock.lastCall![0])[0].url).toBe("https://zoom.us/j/1");
    await user.click(later);
    expect(screen.getByLabelText("Meeting link")).toHaveValue("");
    expect(locationsPayloadOf(seen.mock.lastCall![0])[0].url).toBeNull();
  });

  it("is only for the online row", () => {
    renderWithConfig(<CreateWindow start={[makeLocation("PHYSICAL", true)]} onSave={() => {}} />);
    expect(screen.queryByRole("switch", { name: LATER })).toBeNull();
  });

  it("an empty row that did not choose it is still dropped, and an empty address always", () => {
    expect(locationsPayloadOf([online(), makeLocation("PHYSICAL")])).toEqual([]);
    expect(locationHasContent(online())).toBe(false);
    expect(locationHasContent(online({ linkLater: true }))).toBe(true);
  });

  it("reads a saved online place without a link as chosen", () => {
    expect(locationsFromSaved([{ kind: "ONLINE", url: null, isPrimary: true }, { kind: "ONLINE", url: "https://zoom.us/j/1" }]).map((r) => r.linkLater)).toEqual([true, false]);
  });

  it("a link the server withheld is not read as missing, so saving cannot erase it", () => {
    const rows = locationsFromSaved([{ kind: "ONLINE", url: null, isPrimary: true, hidden: true }]);
    expect(rows[0]!.linkLater).toBe(false);
    expect(Object.keys(locationErrors(rows))).toHaveLength(1);
  });

  it("editing: the host pastes the link into an event that had none, with nothing to switch first", async () => {
    const fetchMock = mockFetch([{ method: "PUT", url: "/events/evt-1", body: { ok: true } }]);
    const user = userEvent.setup();
    const onSaved = vi.fn();
    renderWithConfig(<LocationEditModal event={{ id: "evt-1", locations: [{ kind: "ONLINE", url: null, isPrimary: true }] }} communityTag="c" onClose={() => {}} onSaved={onSaved} showToast={() => {}} />);
    expect(screen.getByRole("switch", { name: LATER })).toBeChecked();
    await user.type(screen.getByLabelText("Meeting link"), "zoom.us/j/9");
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const body = JSON.parse((putCalls(fetchMock)[0][1] as RequestInit).body as string);
    expect(body.locations).toEqual([expect.objectContaining({ kind: "ONLINE", url: "https://zoom.us/j/9" })]);
  });

  it("editing: saves the event as online with no link, and keeps the address beside it", async () => {
    const fetchMock = mockFetch([{ method: "PUT", url: "/events/evt-1", body: { ok: true } }]);
    const user = userEvent.setup();
    renderWithConfig(<LocationEditModal event={{ id: "evt-1", physicalLocation: "Rua Augusta 1" }} communityTag="c" onClose={() => {}} onSaved={() => {}} showToast={() => {}} />);
    await user.click(screen.getByRole("checkbox", { name: /Online/ }));
    await user.click(screen.getByRole("switch", { name: LATER }));
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(putCalls(fetchMock)).toHaveLength(1));
    const body = JSON.parse((putCalls(fetchMock)[0][1] as RequestInit).body as string);
    expect(body.locations.map((l: any) => [l.kind, l.address, l.url])).toEqual([["PHYSICAL", "Rua Augusta 1", null], ["ONLINE", null, null]]);
  });

  it("the create form sends it, and opens a saved draft with it still chosen", async () => {
    const onChange = vi.fn();
    renderWithConfig(<EventForm communityTag="c-1" onChange={onChange} initialData={{ locations: [{ kind: "ONLINE", url: null, isPrimary: true }] } as any} />);
    await waitFor(() => expect((onChange.mock.lastCall![0] as EventFormData).locations).toEqual([expect.objectContaining({ kind: "ONLINE", url: null })]));
    expect(screen.getByText("Online, link to come")).toBeTruthy();
  });
});

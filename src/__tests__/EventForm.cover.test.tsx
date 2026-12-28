import { describe, it, expect, vi } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import * as React from "react";

/*
 * The event's cover in the form (backend docs/features/listing-covers.md).
 * With the event's id (the wizard's draft row) the photos offer the cover
 * picker, drawn from what the form holds; the choice is emitted only once the
 * host makes it, so a form that never offered the picker never clears one.
 * The photo manager is the shared one (tested in management-ui-shared); it is
 * stubbed to report the cover it is given and to choose.
 */

const h = vi.hoisted(() => ({ cover: undefined as any }));
vi.mock("@cobuntu/management-ui-shared", async (orig) => {
  const real = await orig<Record<string, unknown>>();
  return {
    ...real,
    MediaManager: (p: any) => {
      h.cover = p.cover;
      return p.cover ? <button type="button" onClick={() => p.cover.onStyleChange("plate-brand")}>use a made cover</button> : null;
    },
  };
});

import { EventForm, type EventFormData } from "../components/EventForm";
import { renderWithConfig } from "./test-utils";

const lastEmit = (onChange: ReturnType<typeof vi.fn>): EventFormData =>
  onChange.mock.calls[onChange.mock.calls.length - 1][0] as EventFormData;

describe("EventForm: the cover", () => {
  it("offers no cover without the event's id, as before", async () => {
    const onChange = vi.fn();
    renderWithConfig(<EventForm communityTag="c-1" onChange={onChange} />);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(h.cover ?? null).toBeNull();
  });

  it("draws the made cover from the form: the event's id, name, start and place", async () => {
    const onChange = vi.fn();
    renderWithConfig(
      <EventForm
        communityTag="c-1"
        listingId="ev-1"
        onChange={onChange}
        initialData={{
          name: "Supper club",
          startDate: new Date(2027, 2, 4),
          startTime: "19:30",
          timezone: "Europe/Lisbon",
          locationVisibility: "ATTENDEES_ONLY",
          locations: [{ kind: "ONLINE", url: "https://meet.example/x", isPrimary: true }],
        }}
      />,
    );
    await waitFor(() => expect(h.cover).toBeTruthy());
    const l = h.cover.listing;
    expect(l).toMatchObject({ kind: "event", id: "ev-1", name: "Supper club", locationFormat: "ONLINE", locationHidden: true, coverStyle: null });
    expect(new Date(l.startDate).getHours()).toBe(19);
    expect(new Date(l.startDate).getMinutes()).toBe(30);
    expect(h.cover.style).toBeNull();
  });

  it("emits no coverStyle until the host chooses, then the choice", async () => {
    const onChange = vi.fn();
    renderWithConfig(<EventForm communityTag="c-1" listingId="ev-1" onChange={onChange} initialData={{ name: "Supper club" }} />);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(lastEmit(onChange)).not.toHaveProperty("coverStyle");
    fireEvent.click(await screen.findByRole("button", { name: "use a made cover" }));
    await waitFor(() => expect(lastEmit(onChange).coverStyle).toBe("plate-brand"));
    expect(h.cover.style).toBe("plate-brand");
  });

  it("seeds from initialData (a resumed draft), and emits it so the create keeps it", async () => {
    const onChange = vi.fn();
    renderWithConfig(<EventForm communityTag="c-1" listingId="ev-1" onChange={onChange} initialData={{ name: "Supper club", coverStyle: "seal-page" }} />);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(lastEmit(onChange).coverStyle).toBe("seal-page");
    expect(h.cover.style).toBe("seal-page");
  });

  it("a date to be announced draws the cover with no date", async () => {
    const onChange = vi.fn();
    renderWithConfig(
      <EventForm communityTag="c-1" listingId="ev-1" onChange={onChange} initialData={{ name: "Supper club", dateTba: true, startDate: new Date(2027, 2, 4) }} />,
    );
    await waitFor(() => expect(h.cover).toBeTruthy());
    expect(h.cover.listing.startDate).toBeNull();
  });
});

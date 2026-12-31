/**
 * The Event Location window in the creation wizard (v2): the two ways to hold an
 * event as cards, what each one needs inside its own card, and one Save that
 * refuses an empty place.
 */
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EventLocationWindow } from "../components/EventLocationWindow";
import { makeLocation, type EventLocationValue } from "../ui/event-locations-field";
import { renderWithConfig } from "./test-utils";

const setup = (value: any[] = []) => {
  const onChange = vi.fn();
  const onSave = vi.fn();
  const onClose = vi.fn();
  renderWithConfig(<EventLocationWindow value={value} onChange={onChange} onSave={onSave} onClose={onClose} />);
  return { onChange, onSave, onClose };
};

describe("EventLocationWindow", () => {
  it("is a window with a title, a line under it and a single Save (no second Close or Done)", () => {
    setup();
    expect(screen.getByTestId("location-window-v2")).toBeTruthy();
    expect(screen.getByText("Where is it?")).toBeTruthy();
    expect(screen.getByText("Add a place, an online link, or both.")).toBeTruthy();
    expect(screen.getByTestId("location-window-save").textContent).toBe("Save");
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  });

  it("offers In person and Online as cards that add a place of that kind", async () => {
    const { onChange } = setup();
    await userEvent.click(screen.getByRole("checkbox", { name: /In person/ }));
    expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ kind: "PHYSICAL", isPrimary: true })]);
    await userEvent.click(screen.getByRole("checkbox", { name: /Online/ }));
    expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ kind: "ONLINE" })]);
  });

  it("refuses to save an empty row and says why, then saves once it has an address", async () => {
    const empty = makeLocation("PHYSICAL", true);
    const first = setup([empty]);
    await userEvent.click(screen.getByTestId("location-window-save"));
    expect(first.onSave).not.toHaveBeenCalled();
    expect(await screen.findByText("Add an address, or remove this location.")).toBeTruthy();

    const filled = { ...makeLocation("PHYSICAL", true), address: "Cais do Sodré 5, Lisboa" };
    const second = setup([filled]);
    await userEvent.click(screen.getAllByTestId("location-window-save")[1]);
    expect(second.onSave).toHaveBeenCalledTimes(1);
  });
});

/** With real state behind it, as the form holds it. */
function Held({ start, seen }: { start: EventLocationValue[]; seen?: (v: EventLocationValue[]) => void }) {
  const [value, setValue] = useState(start);
  return <EventLocationWindow value={value} onChange={(v) => { setValue(v); seen?.(v); }} onSave={() => {}} onClose={() => {}} />;
}
const at = (address: string, isPrimary = false): EventLocationValue => ({ ...makeLocation("PHYSICAL", isPrimary), address });
const link = (url: string): EventLocationValue => ({ ...makeLocation("ONLINE"), url });
const card = (kind: "physical" | "online") => within(screen.getByTestId(`location-card-${kind}`));

describe("the cards", () => {
  it("open what they need inside themselves, and say nothing more when empty", async () => {
    renderWithConfig(<Held start={[]} />);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByText("No location yet. Add a place or an online link.")).toBeNull();
    await userEvent.click(screen.getByRole("checkbox", { name: /Online/ }));
    expect(card("online").getByLabelText("Meeting link")).toBeTruthy();
    expect(card("physical").queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("checkbox", { name: /Online/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /In person/ })).not.toBeChecked();
  });

  it("picking a card again takes it off, and once more brings back what was typed", async () => {
    const seen = vi.fn();
    renderWithConfig(<Held start={[at("Rua Augusta 1", true), link("https://zoom.us/j/1")]} seen={seen} />);
    await userEvent.click(screen.getByRole("checkbox", { name: /In person/ }));
    // The one that is left becomes the main place.
    expect(seen.mock.lastCall![0]).toEqual([expect.objectContaining({ kind: "ONLINE", isPrimary: true })]);
    await userEvent.click(screen.getByRole("checkbox", { name: /In person/ }));
    expect(screen.getByLabelText("Address")).toHaveValue("Rua Augusta 1");
    expect(seen.mock.lastCall![0].filter((r: EventLocationValue) => r.isPrimary)).toHaveLength(1);
  });

  it("the X takes a place out, and is only there once there is something to take out", async () => {
    const seen = vi.fn();
    renderWithConfig(<Held start={[makeLocation("PHYSICAL", true)]} seen={seen} />);
    expect(screen.queryByRole("button", { name: "Remove location" })).toBeNull();
    await userEvent.type(screen.getByLabelText("Address"), "Porto");
    await userEvent.click(screen.getByRole("button", { name: "Remove location" }));
    expect(seen.mock.lastCall![0]).toEqual([]);
    expect(screen.getByRole("checkbox", { name: /In person/ })).not.toBeChecked();
  });

  it("offers another of a kind only once the first says something", async () => {
    const seen = vi.fn();
    renderWithConfig(<Held start={[makeLocation("PHYSICAL", true)]} seen={seen} />);
    expect(screen.queryByRole("button", { name: "Add another" })).toBeNull();
    await userEvent.type(screen.getByLabelText("Address"), "Porto");
    await userEvent.click(screen.getByRole("button", { name: "Add another" }));
    expect(card("physical").getAllByLabelText("Address")).toHaveLength(2);
    expect(seen.mock.lastCall![0].map((r: EventLocationValue) => r.isPrimary)).toEqual([true, false]);
  });

  it("does not offer another link while the first is still to come", () => {
    renderWithConfig(<Held start={[{ ...makeLocation("ONLINE", true), linkLater: true }]} />);
    expect(screen.queryByRole("button", { name: "Add another" })).toBeNull();
  });

  it("asks which one is the main place once two of them say something", async () => {
    const seen = vi.fn();
    renderWithConfig(<Held start={[at("Rua Augusta 1", true), makeLocation("ONLINE")]} seen={seen} />);
    expect(screen.queryByText("Primary")).toBeNull();
    await userEvent.type(screen.getByLabelText("Meeting link"), "https://zoom.us/j/1");
    expect(card("physical").getByText("Primary")).toBeTruthy();
    await userEvent.click(card("online").getByRole("button", { name: "Make primary" }));
    expect(seen.mock.lastCall![0].map((r: EventLocationValue) => [r.kind, r.isPrimary])).toEqual([["PHYSICAL", false], ["ONLINE", true]]);
  });

  it("leaves the question about the link out when the event already has one", () => {
    renderWithConfig(<Held start={[link("https://zoom.us/j/1")]} />);
    expect(screen.queryByRole("switch")).toBeNull();
  });
});

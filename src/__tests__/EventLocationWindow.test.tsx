/**
 * The Event Location window in the creation wizard (v2): the same window as the
 * capacity and sign-up form windows, with the two ways to hold an event as
 * tiles, the field's own rows, and one Save that refuses an empty row.
 */
import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EventLocationWindow } from "../components/EventLocationWindow";
import { makeLocation } from "../ui/event-locations-field";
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

  it("offers In person and Online as tiles that add a row of that kind", async () => {
    const { onChange } = setup();
    await userEvent.click(screen.getByTestId("location-tile-physical"));
    expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ kind: "PHYSICAL", isPrimary: true })]);
    await userEvent.click(screen.getByTestId("location-tile-online"));
    expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ kind: "ONLINE" })]);
  });

  it("shows how many of each kind are added on its tile", () => {
    const a = makeLocation("PHYSICAL", true);
    const b = makeLocation("PHYSICAL");
    setup([{ ...a, address: "Cais do Sodré 5, Lisboa" }, { ...b, address: "Rua Augusta 1" }]);
    expect(screen.getByTestId("location-tile-physical").textContent).toContain("2");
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

describe("EventLocationWindow, bare rows", () => {
  it("says nothing extra when empty: the tiles already do", () => {
    setup();
    expect(screen.queryByText("No location yet. Add a place or an online link.")).toBeNull();
  });

  it("shows a row without its own 'In person' heading or frame", () => {
    const loc = { ...makeLocation("PHYSICAL", true), address: "Cais do Sodré 5, Lisboa" };
    setup([loc]);
    expect(screen.getByTestId("location-row-bare")).toBeTruthy();
    // the only 'In person' text left is the tile's
    expect(screen.getAllByText("In person")).toHaveLength(1);
  });
});

/**
 * The facts under the manage title (board B1, 10 Dec 2026): the owner, when
 * and where, each a 44px tile with two short lines. It replaced one line
 * joined by "·" and "|", which on a phone could leave a separator alone at the
 * end of a line.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { EventManageHeader } from "../page/EventManageHeader";
import { eventHeaderMeta, eventWhenParts, splitPlace } from "../page/headerMeta";

describe("when, in the date tile's pieces", () => {
  it("one day: the month and day on the tile, the long date, then the hours", () => {
    expect(eventWhenParts("2026-11-29T17:00:00Z", "2026-11-29T18:00:00Z", "UTC")).toEqual({
      month: "NOV", day: "29", primary: "Sunday, November 29", secondary: "5:00 PM–6:00 PM",
    });
  });

  it("across days: the second line carries the end", () => {
    expect(eventWhenParts("2026-12-13T09:00:00Z", "2026-12-14T11:00:00Z", "UTC")?.secondary).toBe("9:00 AM – Mon Dec 14, 11:00 AM");
  });

  it("in the event's own time zone, and nothing without a start", () => {
    // 23:30 UTC on the 31st is already the 1st in Lisbon summer time.
    expect(eventWhenParts("2026-07-31T23:30:00Z", null, "Europe/Lisbon")).toMatchObject({ month: "AUG", day: "1", secondary: "12:30 AM" });
    expect(eventWhenParts(null)).toBeNull();
  });

  it("is filled in with the one-line form", () => {
    const meta = eventHeaderMeta({ startDate: "2026-11-29T17:00:00Z", endDate: "2026-11-29T18:00:00Z", timezone: "UTC" });
    expect(meta.when).toBe("Sun Nov 29 · 5:00 PM–6:00 PM");
    expect(meta.date?.primary).toBe("Sunday, November 29");
  });
});

describe("an address in two lines", () => {
  it("the venue, then the rest", () => {
    expect(splitPlace("Impact Hub Lisboa, Penha de França, Lisboa")).toEqual({ primary: "Impact Hub Lisboa", secondary: "Penha de França, Lisboa" });
    expect(splitPlace("Online room")).toEqual({ primary: "Online room", secondary: null });
    expect(splitPlace(", Lisboa")).toEqual({ primary: ", Lisboa", secondary: null });
  });
});

const header = (meta: any) =>
  render(
    <EventManageHeader
      breadcrumbs={[{ label: "Events", onClick: vi.fn() }]}
      title="Sessão de Boas-Vindas"
      owner={{ kind: "community", id: "c1", name: "Finance Social Club", communityTag: "fsc", iconUrl: "https://cdn.example/fsc.png" }}
      meta={meta}
      onBack={vi.fn()}
      backLabel="Events"
      onPreview={vi.fn()}
      previewLabel="Preview"
    />,
  );

describe("the three tiles", () => {
  it("owner, date and place, with no separators to strand", () => {
    const { container } = header(eventHeaderMeta({
      startDate: "2026-11-29T17:00:00Z", endDate: "2026-11-29T18:00:00Z", timezone: "UTC",
      locations: [{ kind: "ONLINE", isPrimary: true }],
    }));
    const owner = screen.getByTestId("manage-owner-line");
    expect(owner.textContent).toBe("Finance Social ClubCommunity-owned");
    // The community's own icon at tile size, with no ring around it.
    const mark = owner.querySelector("img[data-owner-mark='community']") as HTMLElement;
    expect(mark.style.width).toBe("44px");
    expect(mark.style.borderRadius).toBe("12px");
    expect(mark.className).not.toContain("ring-");

    const when = screen.getByTestId("header-when");
    expect(when.querySelector(".emui-hd-mon")!.textContent).toBe("NOV");
    expect(when.querySelector(".emui-hd-day")!.textContent).toBe("29");
    expect(when.textContent).toContain("Sunday, November 29");
    expect(when.textContent).toContain("5:00 PM–6:00 PM");

    expect(screen.getByTestId("header-where").textContent).toBe("Online");
    expect(container.textContent).not.toMatch(/[·|]/);
  });

  it("an app's own one-line when still shows, beside a clock", () => {
    header({ when: "Sat 13 Dec · 09:00–11:00", places: [] });
    const when = screen.getByTestId("header-when");
    expect(when.textContent).toBe("Sat 13 Dec · 09:00–11:00");
    expect(when.querySelector(".emui-hd-mon")).toBeNull();
    expect(screen.queryByTestId("header-where")).toBeNull();
  });
});

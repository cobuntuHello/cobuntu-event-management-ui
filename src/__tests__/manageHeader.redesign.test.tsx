/**
 * The manage page header and tab strip, redesigned (feat/manage-page-redesign).
 *
 * - Under the title: the owner with what kind of owner it is, then when and
 *   where, with every extra location behind a "+N" chip.
 * - On the right, "Your access": why this viewer sees the page. It replaced
 *   the relationship on the owner line and the read-only banner.
 * - Communities is the second tab, and the active tab is marked for assistive
 *   technology, not only by colour.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, fireEvent } from "@testing-library/react";
import { EventManageHeader } from "../page/EventManageHeader";
import { SectionsNav } from "../page/sections/SectionsNav";
import { eventPlaces, formatEventWhen } from "../page/headerMeta";

describe("when", () => {
  it("one day: the day, then the start and end times", () => {
    expect(formatEventWhen("2026-12-13T09:00:00Z", "2026-12-13T11:00:00Z", "UTC")).toBe("Sun Dec 13 · 9:00 AM–11:00 AM");
  });
  it("across days: both days with their times", () => {
    expect(formatEventWhen("2026-12-13T09:00:00Z", "2026-12-14T11:00:00Z", "UTC")).toBe("Sun Dec 13, 9:00 AM – Mon Dec 14, 11:00 AM");
  });
  it("reads the time in the event's own zone", () => {
    expect(formatEventWhen("2026-07-01T08:00:00Z", "2026-07-01T10:00:00Z", "Europe/Lisbon")).toBe("Wed Jul 1 · 9:00 AM–11:00 AM");
  });
  it("says nothing for a missing or broken date", () => {
    expect(formatEventWhen(null)).toBeNull();
    expect(formatEventWhen("not a date")).toBeNull();
  });
});

describe("where", () => {
  it("puts the primary location first", () => {
    const places = eventPlaces({
      locations: [
        { kind: "PHYSICAL", address: "Second place" },
        { kind: "PHYSICAL", address: "Impact Hub Lisboa", isPrimary: true },
        { kind: "ONLINE", url: "https://meet.example" },
      ],
    });
    expect(places).toEqual([
      { kind: "PHYSICAL", label: "Impact Hub Lisboa" },
      { kind: "PHYSICAL", label: "Second place" },
      { kind: "ONLINE", label: "" },
    ]);
  });
  it("falls back to the legacy flat fields", () => {
    expect(eventPlaces({ physicalLocation: "Porto", onlineUrl: "https://x.example" })).toEqual([
      { kind: "PHYSICAL", label: "Porto" },
      { kind: "ONLINE", label: "" },
    ]);
  });
});

const header = (over: Partial<Parameters<typeof EventManageHeader>[0]> = {}) =>
  render(
    <EventManageHeader
      breadcrumbs={[{ label: "Events", onClick: vi.fn() }, { label: "Founders Breakfast" }]}
      title="Founders Breakfast"
      owner={{ kind: "community", id: "c1", name: "Impact Hub Lisboa", communityTag: "ih", iconUrl: null }}
      meta={{
        when: "Sat 13 Dec · 09:00–11:00",
        places: [
          { kind: "PHYSICAL", label: "Impact Hub Lisboa, Penha de França" },
          { kind: "PHYSICAL", label: "Second place" },
          { kind: "ONLINE", label: "" },
        ],
      }}
      onBack={vi.fn()}
      backLabel="Events"
      onPreview={vi.fn()}
      previewLabel="Preview event"
      {...over}
    />,
  );

describe("the header", () => {
  it("shows when and the first place, with the rest behind a +N chip", () => {
    header();
    expect(screen.getByTestId("header-when").textContent).toContain("Sat 13 Dec · 09:00–11:00");
    // The place tile's two lines: the venue, then the rest of the address.
    expect(screen.getByTestId("header-where").textContent).toContain("Impact Hub Lisboa");
    expect(screen.getByTestId("header-where").textContent).toContain("Penha de França");
    const chip = screen.getByRole("button", { name: "Show all 3 locations" });
    expect(chip.textContent).toBe("+2");
    expect(chip).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Second place")).toBeNull();
    fireEvent.click(chip);
    expect(chip).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Second place")).toBeInTheDocument();
    expect(screen.getAllByText("Online")).toHaveLength(1);
  });

  it("has no chip for a single place", () => {
    header({ meta: { when: null, places: [{ kind: "ONLINE", label: "" }] } });
    expect(screen.getByTestId("header-where").textContent).toContain("Online");
    expect(screen.queryByRole("button", { name: /locations/i })).toBeNull();
    expect(screen.queryByTestId("header-when")).toBeNull();
  });

  it("says what kind of owner it is", () => {
    header();
    expect(screen.getByTestId("manage-owner-line").textContent).toContain("Community-owned");
    header({ owner: { kind: "person", id: "u1", name: "Marta", usertag: "marta", profileImage: null } });
    expect(screen.getAllByTestId("manage-owner-line")[1].textContent).toContain("Member's event");
  });

  it("puts the read-only explanation in Your access", () => {
    header({ access: { title: "This event has ended", body: "Its details are kept as a record." } });
    const card = screen.getByTestId("header-access");
    expect(card.textContent).toContain("Your access");
    expect(card.textContent).toContain("This event has ended");
    expect(card.textContent).toContain("Its details are kept as a record.");
  });

  it("has no Your access card when there is nothing to say", () => {
    header();
    expect(screen.queryByTestId("header-access")).toBeNull();
  });
});

describe("the page wiring", () => {
  const page = readFileSync(resolve(__dirname, "../page/EventManagePage.tsx"), "utf8");
  it("fills the header's when and where from the event", () => {
    expect(page).toContain("meta={headerProps.meta ?? eventHeaderMeta(event)}");
  });
  it("moves the read-only notice into the card, keeping it for a custom header slot", () => {
    expect(page).toContain("(hasEnded ? endedNoticeCopy() : readOnlyNoticeCopy(event, !!forceModerator))");
    expect(page).toContain("{!effectiveCanEdit && !(headerProps && !header) && (");
  });
  it("sends the old listings key to the Communities tab", () => {
    expect(page).toContain('const wanted: ViewKey = view === "listings" ? "communities" : view;');
  });
  it("shows the Communities table on Communities", () => {
    expect(page).toMatch(/case "communities":\s*content = <CommunitiesView/);
  });
});

describe("the tab strip", () => {
  it("puts Communities second and selects it", () => {
    const onViewChange = vi.fn();
    render(<SectionsNav communityTag="c" activeView="overview" onViewChange={onViewChange} visibleViews={["overview", "communities", "details"]} />);
    const tabs = screen.getAllByRole("button");
    expect(tabs.map((b) => b.textContent)).toEqual(["Overview", "Communities", "Details"]);
    fireEvent.click(tabs[1]);
    expect(onViewChange).toHaveBeenCalledWith("communities");
  });

  it("marks the active tab with aria-current, not only with colour", () => {
    render(<SectionsNav communityTag="c" activeView="communities" onViewChange={vi.fn()} visibleViews={["overview", "communities"]} />);
    expect(screen.getByRole("button", { name: "Communities" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Overview" })).not.toHaveAttribute("aria-current");
  });
});

describe("the Preview button", () => {
  const src = readFileSync(resolve(__dirname, "../page/EventManageHeader.tsx"), "utf8");

  it("is one labelled button at every width, never an icon-only twin", () => {
    // Width classes cannot switch .emui-hd-btn: its unlayered <style> beats Tailwind v4's layered
    // md:hidden / hidden, which is how two Preview buttons showed side by side on /manage.
    expect(src).not.toMatch(/emui-hd-btn[^"]*\bmd:hidden\b/);
    expect(src).not.toMatch(/emui-hd-btn hidden\b/);
    expect(src.match(/onClick=\{onPreview\}/g)?.length).toBe(2); // the breadcrumb row's and the no-breadcrumb row's
  });
});

describe("the app's own buttons", () => {
  it("sit on the breadcrumb row, before Preview", () => {
    render(
      <EventManageHeader
        breadcrumbs={[{ label: "Events", onClick: () => {} }, { label: "Supper club" }]}
        title="Supper club"
        onBack={() => {}}
        backLabel="Back"
        onPreview={() => {}}
        previewLabel="Preview"
        actions={<button className="emui-hd-btn">Manage listing</button>}
      />,
    );
    const names = screen.getAllByRole("button").map((b) => b.textContent);
    expect(names.indexOf("Manage listing")).toBeGreaterThan(-1);
    expect(names.indexOf("Manage listing")).toBeLessThan(names.indexOf("Preview"));
  });
});

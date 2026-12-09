import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { screen } from "@testing-library/react";
import { renderWithConfig } from "./test-utils";
import { OverviewActionCards } from "../page/sections/OverviewActionCards";
import { hasPaidSales } from "../page/sections/EventActionsBar";

const src = (p: string) => readFileSync(resolve(__dirname, p), "utf8");

describe("Delete locks on real sales", () => {
  const status = (isPaid: boolean, attendeeCount: number) => ({ isPaid, attendeeCount });

  it("a priced event with attendees but zero sales is NOT locked", () => {
    expect(hasPaidSales({ _count: { sales: 0 } }, status(true, 7))).toBe(false);
  });
  it("any sale locks it", () => {
    expect(hasPaidSales({ _count: { sales: 1 } }, status(false, 0))).toBe(true);
  });
  it("without the backend count it keeps the old conservative guess", () => {
    expect(hasPaidSales({}, status(true, 7))).toBe(true);
    expect(hasPaidSales({}, status(true, 0))).toBe(false);
    expect(hasPaidSales({}, status(false, 7))).toBe(false);
  });
});

describe("the actions sit above the tabs", () => {
  it("EventManagePage mounts the bar before the tab strip", () => {
    const page = src("../page/EventManagePage.tsx");
    expect(page.indexOf("<EventActionsBar")).toBeGreaterThan(-1);
    expect(page.indexOf("<EventActionsBar")).toBeLessThan(page.indexOf("<SectionsNav"));
  });
  it("DetailsView no longer renders them", () => {
    const details = src("../page/views/DetailsView.tsx");
    expect(details).not.toContain("<OverviewActionCards");
    expect(details).not.toContain("<SettingsDrawer");
  });
});

describe("the cards are two groups, every action visible", () => {
  const props = {
    isPublished: true, isEventPast: false, isEventLive: false, hasPaidAttendees: false, groupChatExists: false,
    onShare: vi.fn(), onEdit: vi.fn(), onDuplicate: vi.fn(), onPublish: vi.fn(), onUnpublish: vi.fn(),
    onDelete: vi.fn(), onGroupChat: vi.fn(), onPrivateHire: vi.fn(), onEventAddons: vi.fn(),
  };
  it("puts the everyday actions first and the two that take it down after", () => {
    renderWithConfig(<OverviewActionCards {...props} />);
    const [everyday, takeDown] = screen.getAllByRole("group");
    expect(everyday).toHaveAccessibleName("Everyday");
    expect(takeDown).toHaveAccessibleName("Take it down");
    expect(takeDown.textContent).toBe("UnpublishDelete");
    // Share, Settings, Group chat, Duplicate (Private hire and Add-ons hidden, T-503).
    expect(everyday.querySelectorAll("button")).toHaveLength(4);
  });
  it("no longer hides actions behind scroll arrows", () => {
    renderWithConfig(<OverviewActionCards {...props} />);
    expect(screen.queryByRole("button", { name: /show more actions/i })).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(6);
  });
});

describe("the description has no heading", () => {
  it("drops the title and subtitle", () => {
    const section = src("../page/sections/DescriptionSection.tsx");
    expect(section).not.toContain('t("title")');
    expect(section).not.toContain('t("subtitle")');
  });
});

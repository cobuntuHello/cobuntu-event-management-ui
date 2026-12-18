/**
 * What a site that draws the manage page in its own design needs from it
 * (tejahouse.com): two opt-out props and stable style hooks.
 *
 *   - publishedNote={false} drops only the Details card's "Event is published"
 *     line. "Not published yet" and its list still show: they ask for work.
 *   - raised={false} leaves out the T-533 depth class and its stylesheet.
 *   - data-emui / data-variant attributes mark the cards, tabs, icon wells,
 *     the Guests search and its buttons, so a host stylesheet never has to
 *     match utility classes that change between releases.
 *
 * Both props default to today's look, and the hooks are attributes only: the
 * apps pass nothing and see no change.
 */
import { describe, it, expect, vi } from "vitest";
import { screen, within } from "@testing-library/react";

vi.mock("../page/sections/EventActionsBar", () => ({ EventActionsBar: () => <div data-testid="actions-bar" /> }));

import { EventCard } from "../page/sections/EventCard";
import { EventManagePage } from "../page/EventManagePage";
import { SectionsNav } from "../page/sections/SectionsNav";
import { ManageCard } from "../components/manageTable";
import { AttendeesAndInvitationsSection } from "../components/AttendeesAndInvitationsSection";
import { ManageAccessProvider } from "../lib/manageAccess";
import { renderWithConfig, mockFetch } from "./test-utils";

const noop = () => {};
const cardProps = {
  event: { id: "e1", name: "Supper club", slug: "supper-club", startDate: "2099-01-20T19:00:00Z", endDate: "2099-01-20T22:00:00Z" },
  communityTag: "c",
  isPast: false,
  isLive: false,
  isPaid: false,
  attendeeCount: 0,
  onEditName: noop, onEditDateTime: noop, onEditLocation: noop, onEditPrice: noop, onEditSlug: noop, onEditBanner: noop, onEditTags: noop,
};

describe("publishedNote", () => {
  it("default: a published event says so", () => {
    renderWithConfig(<EventCard {...cardProps} isPublished missingRequirements={[]} />);
    expect(screen.getByText("Event is published")).toBeTruthy();
  });

  it("false hides only the published line", () => {
    renderWithConfig(<EventCard {...cardProps} isPublished missingRequirements={[]} publishedNote={false} />);
    expect(screen.queryByText("Event is published")).toBeNull();
    expect(screen.queryByTestId("event-publish-status")).toBeNull();
    // The rest of the card is still there.
    expect(screen.getByText("Supper club")).toBeTruthy();
  });

  it("false keeps Not published yet and what is missing", () => {
    renderWithConfig(
      <EventCard {...cardProps} isPublished={false} missingRequirements={["add a location"]} publishedNote={false} />,
    );
    const status = screen.getByTestId("event-publish-status");
    expect(status.textContent).toContain("Not published yet");
    expect(within(status).getAllByRole("listitem").length).toBe(1);
  });
});

describe("raised", () => {
  const event = { id: "e1", slug: "e1", name: "Supper club", hosts: [{ userId: "u1" }] };
  const page = (over: Record<string, unknown> = {}) => (
    <EventManagePage
      communityTag="c" eventId="e1" event={event}
      onUpdate={noop} onDelete={noop} showToast={noop}
      view="host:x" onViewChange={noop} viewerUserId="u1"
      extraViews={[{ key: "host:x", label: "X", after: "overview", content: <div data-testid="host-view" /> }]}
      {...over}
    />
  );

  it("default: the page root wears the depth class and mounts its stylesheet", () => {
    const { container } = renderWithConfig(page());
    const root = container.querySelector('[data-emui="manage"]')!;
    expect(root.classList.contains("mg-depth")).toBe(true);
    expect(Array.from(root.children).some((c) => c.tagName === "STYLE")).toBe(true);
  });

  it("false: neither the class nor the stylesheet", () => {
    const { container } = renderWithConfig(page({ raised: false }));
    const root = container.querySelector('[data-emui="manage"]')!;
    expect(root).not.toBeNull();
    expect(container.querySelector(".mg-depth")).toBeNull();
    expect(Array.from(root.children).some((c) => c.tagName === "STYLE")).toBe(false);
    expect(screen.getByTestId("host-view")).toBeTruthy();
  });
});

describe("style hooks", () => {
  it("the tab strip and each tab", () => {
    renderWithConfig(<SectionsNav communityTag="c" activeView="overview" onViewChange={noop} visibleViews={["overview", "details"]} />);
    const tabs = screen.getAllByRole("button");
    expect(tabs.every((t) => t.getAttribute("data-emui") === "tab")).toBe(true);
    expect(tabs[0].closest('[data-emui="tabs"]')).not.toBeNull();
  });

  it("ManageCard, without losing a caller's own attributes", () => {
    renderWithConfig(<ManageCard data-testid="mine">x</ManageCard>);
    expect(screen.getByTestId("mine").getAttribute("data-emui")).toBe("card");
  });

  it("the Guests search, the Export trigger's pill and the filter toolbar", async () => {
    mockFetch([
      { url: "/invitations/stats", body: { totalInvited: 0, accepted: 0, pending: 0, expired: 0, cancelled: 0, byInviter: [] } },
      { url: "/invitations", body: { invitations: [] } },
      { url: /\/sales/, body: { sales: [] } },
    ]);
    renderWithConfig(
      <ManageAccessProvider canEdit>
        <AttendeesAndInvitationsSection
          event={{ id: "evt-1", slug: "evt-1", requiresApproval: false, price: 0, currency: "EUR", tiers: [],
            attendees: [{ id: "a1", status: "APPROVED", name: "Hugo", email: "h@x.pt" }] }}
          communityTag="c" isPublished={true} isPast={false} />
      </ManageAccessProvider>,
    );
    const search = await screen.findByRole("searchbox");
    expect(search.closest("label")!.getAttribute("data-emui")).toBe("search");
    expect(screen.getByTestId("attendees-export").closest('[data-variant="outline"]')).not.toBeNull();
    const filter = screen.queryByTestId("filter-open");
    if (filter) {
      // F: the toolbar can shrink on a phone, so its labels truncate instead of overflowing.
      expect(filter.getAttribute("data-variant")).toBe("muted");
      expect(filter.className).toMatch(/\bmin-w-0\b/);
      expect(filter.parentElement!.className).toMatch(/\bmin-w-0\b/);
    }
    expect(document.querySelectorAll('[data-variant="primary"], [data-variant="outline"]').length).toBeGreaterThan(1);
  });
});

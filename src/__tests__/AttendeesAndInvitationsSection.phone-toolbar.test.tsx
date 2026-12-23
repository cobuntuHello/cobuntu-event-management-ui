/**
 * The Attendees tab on a phone: one tidy row per job.
 *
 *   - Sort and Group are buttons from sm up only; on a phone they sit at the
 *     top of the Filter sheet, drafted like the filters and applied by
 *     "Show N people".
 *   - Add people is a pill from sm up; on a phone it lives in More, a bottom
 *     sheet with a visible "More" label.
 *   - The "People registered or invited" line is hidden on a phone (the lists
 *     below say the same).
 *
 * jsdom applies no media queries, so these check the breakpoint classes and
 * what each sheet holds, not pixels.
 */

import { describe, it, expect, afterEach } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AttendeesAndInvitationsSection } from "../components/AttendeesAndInvitationsSection";
import { ManageAccessProvider } from "../lib/manageAccess";
import { renderWithConfig, mockFetch } from "./test-utils";

const VIP = { id: "t-vip", name: "VIP" };
const EB = { id: "t-eb", name: "Early bird" };
const attendee = (id: string, name: string, tier: { id: string; name: string }, registeredAt: string) => ({
  id, userId: `u-${id}`, status: "APPROVED", name, email: `${id}@example.com`,
  user: { id: `u-${id}`, name, usertag: id, email: `${id}@example.com` },
  tier, registeredAt,
});

function renderSection() {
  mockFetch([{ url: "/invitations", body: { invitations: [] } }]);
  const event = {
    id: "evt-1", slug: "evt-1", requiresApproval: false, price: 0, currency: "EUR",
    tiers: [EB, VIP],
    attendees: [
      attendee("tiago", "Tiago Mendes", VIP, "2026-12-02T10:00:00Z"),
      attendee("ana", "Ana Barros", EB, "2026-11-29T10:00:00Z"),
    ],
  };
  return renderWithConfig(
    <ManageAccessProvider canEdit={true}>
      <AttendeesAndInvitationsSection event={event} communityTag="c" isPublished={true} isPast={false} />
    </ManageAccessProvider>,
  );
}

const rowNames = () => within(screen.getByTestId("attendee-list"))
  .getAllByRole("button", { name: /Mendes|Barros/ })
  .map((b) => (b.textContent || "").match(/Tiago|Ana/)![0]);

describe("Attendees on a phone", () => {
  it("keeps Sort and Group off the phone row, and offers them in the Filter sheet", async () => {
    const user = userEvent.setup();
    renderSection();
    await screen.findByTestId("attendee-list");

    // The two buttons are wrapped to show from sm up only.
    expect(screen.getByTestId("sort-open").closest(".hidden")).toHaveClass("sm:flex");
    expect(screen.getByTestId("group-open").closest(".hidden")).toHaveClass("sm:flex");

    await user.click(screen.getByTestId("filter-open"));
    const dialog = screen.getByRole("dialog", { name: "Filter attendees" });
    const sort = within(dialog).getByTestId("order-sort");
    expect(sort).toHaveClass("sm:hidden");
    expect(within(dialog).getByTestId("order-group")).toHaveClass("sm:hidden");

    // Drafted: picking Name changes nothing until Show.
    expect(rowNames()).toEqual(["Tiago", "Ana"]);
    await user.click(within(sort).getByRole("radio", { name: /Name/ }));
    expect(within(sort).getByRole("radio", { name: /Name/ })).toHaveAttribute("aria-checked", "true");
    expect(rowNames()).toEqual(["Tiago", "Ana"]);
    await user.click(within(dialog).getByTestId("filter-apply"));
    expect(rowNames()).toEqual(["Ana", "Tiago"]);
  });

  it("drops a drafted sort on Cancel", async () => {
    const user = userEvent.setup();
    renderSection();
    await screen.findByTestId("attendee-list");
    await user.click(screen.getByTestId("filter-open"));
    const dialog = screen.getByRole("dialog", { name: "Filter attendees" });
    await user.click(within(within(dialog).getByTestId("order-sort")).getByRole("radio", { name: /Name/ }));
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(rowNames()).toEqual(["Tiago", "Ana"]);
  });

  it("puts Add people in the More sheet, which says More", async () => {
    const user = userEvent.setup();
    renderSection();
    await screen.findByTestId("attendee-list");

    // The Add people pill shows from sm up only.
    const pill = screen.getAllByRole("button", { name: "Add people" }).find((b) => b.getAttribute("role") !== "menuitem")!;
    expect(pill).toHaveClass("hidden", "sm:inline-flex");

    const more = screen.getByRole("button", { name: "More actions" });
    expect(more).toHaveTextContent("More");
    await user.click(more);
    const sheet = screen.getByRole("menu", { name: "More actions" });
    const items = within(sheet).getAllByRole("menuitem").map((b) => b.textContent);
    expect(items[0]).toBe("Add people");
    expect(items).toEqual(expect.arrayContaining(["Export as Excel (.xlsx)", "Export as CSV (.csv)"]));
  });

  it("hides the explanatory line under the title on a phone", async () => {
    renderSection();
    await screen.findByTestId("attendee-list");
    const line = screen.getByText(/registered or invited/i);
    expect(line).toHaveClass("hidden", "sm:inline");
  });

  /*
   * The tab's fade-in wrapper keeps a `translate`, so a `fixed` layer inside it
   * only covers the tab's box. Both phone sheets mount at the page root.
   */
  describe("sheets mount at the page root", () => {
    const real = window.matchMedia;
    afterEach(() => { window.matchMedia = real; });
    const phone = () => {
      window.matchMedia = ((q: string) => ({
        matches: true, media: q, onchange: null,
        addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
      })) as unknown as typeof window.matchMedia;
    };

    it("Filter on a phone", async () => {
      phone();
      const user = userEvent.setup();
      const { container } = renderSection();
      await screen.findByTestId("attendee-list");
      await user.click(screen.getByTestId("filter-open"));
      const dialog = screen.getByRole("dialog", { name: "Filter attendees" });
      expect(container.contains(dialog)).toBe(false);
      expect(dialog.parentElement).toBe(document.body);
    });

    it("More", async () => {
      const user = userEvent.setup();
      const { container } = renderSection();
      await screen.findByTestId("attendee-list");
      await user.click(screen.getByRole("button", { name: "More actions" }));
      const sheet = screen.getByRole("menu", { name: "More actions" });
      expect(container.contains(sheet)).toBe(false);
      expect(sheet.parentElement).toBe(document.body);
    });

    it("Filter from sm up stays a popover under its button", async () => {
      const user = userEvent.setup();
      const { container } = renderSection();
      await screen.findByTestId("attendee-list");
      await user.click(screen.getByTestId("filter-open"));
      expect(container.contains(screen.getByRole("dialog", { name: "Filter attendees" }))).toBe(true);
    });
  });
});

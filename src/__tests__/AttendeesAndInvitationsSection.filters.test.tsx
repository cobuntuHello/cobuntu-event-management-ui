/**
 * The Attendees tab's Filter, Sort and Group controls (option A).
 *
 *   - The panel edits a draft: "Show N people" applies it, Cancel drops it.
 *   - Active filters show as chips; each chip removes its filter, Clear all
 *     removes every one, and "N of M people" says how many are left.
 *   - Filtering by a sign-up answer adds that question as a column.
 *   - No match: "No one matches these filters" with a Clear filters button.
 *   - A read-only viewer filters the same way (filtering changes nothing).
 */

import { describe, it, expect } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AttendeesAndInvitationsSection } from "../components/AttendeesAndInvitationsSection";
import { ManageAccessProvider } from "../lib/manageAccess";
import { renderWithConfig, mockFetch } from "./test-utils";

const dietForm = (choice: string) => ({
  fields: [
    { id: "f-diet", type: "SELECT", label: "Dietary needs", options: [{ id: "o-veg", label: "Vegetarian" }, { id: "o-vgn", label: "Vegan" }] },
  ],
  answer: { "f-diet": choice },
});

const VIP = { id: "t-vip", name: "VIP" };
const EB = { id: "t-eb", name: "Early bird" };
const attendee = (id: string, name: string, tier: { id: string; name: string }, diet: string, registeredAt: string) => ({
  id, userId: `u-${id}`, status: "APPROVED", name, email: `${id}@example.com`,
  user: { id: `u-${id}`, name, usertag: id, email: `${id}@example.com` },
  tier, registeredAt, formAnswers: dietForm(diet),
});

const marta = attendee("marta", "Marta Ferreira", VIP, "o-veg", "2026-12-02T10:00:00Z");
const tiago = attendee("tiago", "Tiago Mendes", VIP, "o-vgn", "2026-11-29T10:00:00Z");
const lucas = attendee("lucas", "Lucas Oliveira", EB, "o-veg", "2026-11-14T10:00:00Z");

function renderSection({ canEdit = true }: { canEdit?: boolean } = {}) {
  mockFetch([{ url: "/invitations", body: { invitations: [] } }]);
  const event = {
    id: "evt-1", slug: "evt-1", requiresApproval: false, price: 0, currency: "EUR",
    tiers: [EB, VIP], attendees: [marta, tiago, lucas],
  };
  return renderWithConfig(
    <ManageAccessProvider canEdit={canEdit}>
      <AttendeesAndInvitationsSection event={event} communityTag="c" isPublished={true} isPast={false} />
    </ManageAccessProvider>,
  );
}

const rowNames = () => within(screen.getByTestId("attendee-list"))
  .getAllByRole("button", { name: /Ferreira|Mendes|Oliveira/ })
  .map((b) => (b.textContent || "").match(/Marta|Tiago|Lucas/)![0]);

async function filterByTicket(user: ReturnType<typeof userEvent.setup>, ticket: string) {
  await user.click(await screen.findByTestId("filter-open"));
  const dialog = screen.getByRole("dialog", { name: "Filter attendees" });
  await user.click(within(dialog).getByTestId("filter-dim-options"));
  await user.click(within(dialog).getByRole("checkbox", { name: new RegExp(ticket) }));
  return dialog;
}

describe("Attendees filters: the panel", () => {
  it("applies the draft on Show and drops it on Cancel", async () => {
    const user = userEvent.setup();
    renderSection();
    await screen.findByTestId("attendee-list");
    expect(rowNames()).toEqual(["Marta", "Tiago", "Lucas"]);

    let dialog = await filterByTicket(user, "Early bird");
    // The button counts what pressing it will show; nothing changes before that.
    expect(within(dialog).getByTestId("filter-apply")).toHaveTextContent("Show 1 person");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog", { name: "Filter attendees" })).not.toBeInTheDocument();
    expect(rowNames()).toEqual(["Marta", "Tiago", "Lucas"]);
    expect(screen.queryByTestId("active-filters")).not.toBeInTheDocument();

    dialog = await filterByTicket(user, "VIP");
    await user.click(within(dialog).getByTestId("filter-apply"));
    expect(rowNames()).toEqual(["Marta", "Tiago"]);
    expect(screen.getByTestId("filter-count")).toHaveTextContent("1");
    expect(screen.getByTestId("filter-shown")).toHaveTextContent("2 of 3 people");
  });

  it("lists the sign-up questions the answers carry, with counts per answer", async () => {
    const user = userEvent.setup();
    renderSection();
    await user.click(await screen.findByTestId("filter-open"));
    const dialog = screen.getByRole("dialog", { name: "Filter attendees" });
    expect(within(dialog).getByText("Sign-up form answers")).toBeInTheDocument();
    await user.click(within(dialog).getByTestId("filter-dim-q:dietary needs"));
    const editor = within(dialog).getByTestId("filter-editor");
    expect(within(editor).getByRole("radio", { name: "is any of" })).toHaveAttribute("aria-checked", "true");
    expect(within(editor).getByRole("checkbox", { name: /Vegetarian\s*2/ })).toBeInTheDocument();
    expect(within(editor).getByRole("checkbox", { name: /Vegan\s*1/ })).toBeInTheDocument();
  });
});

describe("Attendees filters: chips", () => {
  it("removes one filter from its chip, and Clear all removes every one", async () => {
    const user = userEvent.setup();
    renderSection();
    let dialog = await filterByTicket(user, "VIP");
    await user.click(within(dialog).getByTestId("filter-dim-date"));
    await user.click(within(dialog).getByRole("radio", { name: "Last 30 days" }));
    await user.click(within(dialog).getByTestId("filter-apply"));

    const chips = screen.getByTestId("active-filters");
    expect(within(chips).getByTestId("chip-options")).toHaveTextContent("Ticket: VIP");
    expect(within(chips).getByTestId("chip-date")).toHaveTextContent("Registered: Last 30 days");

    await user.click(within(chips).getByRole("button", { name: "Remove filter Ticket: VIP" }));
    expect(screen.queryByTestId("chip-options")).not.toBeInTheDocument();
    expect(screen.getByTestId("chip-date")).toBeInTheDocument();

    dialog = await filterByTicket(user, "Early bird");
    await user.click(within(dialog).getByTestId("filter-apply"));
    await user.click(within(screen.getByTestId("active-filters")).getByRole("button", { name: "Clear all" }));
    expect(screen.queryByTestId("active-filters")).not.toBeInTheDocument();
    expect(screen.queryByTestId("filter-count")).not.toBeInTheDocument();
    expect(rowNames()).toEqual(["Marta", "Tiago", "Lucas"]);
  });
});

describe("Attendees filters: answers", () => {
  it("adds the question as a column, and the answer on each row", async () => {
    const user = userEvent.setup();
    renderSection();
    await user.click(await screen.findByTestId("filter-open"));
    const dialog = screen.getByRole("dialog", { name: "Filter attendees" });
    await user.click(within(dialog).getByTestId("filter-dim-q:dietary needs"));
    await user.click(within(dialog).getByRole("checkbox", { name: /Vegetarian/ }));
    await user.click(within(dialog).getByTestId("filter-apply"));

    expect(screen.getByTestId("chip-q:dietary needs")).toHaveTextContent("Dietary needs: Vegetarian");
    const list = screen.getByTestId("attendee-list");
    expect(within(list).getByText("Dietary needs")).toBeInTheDocument();
    expect(rowNames()).toEqual(["Marta", "Lucas"]);
    // A column on desktop and a line under the name on a phone: both carry it.
    expect(within(list).getAllByTestId("answer-cell")).toHaveLength(2);
    expect(within(list).getAllByText("Vegetarian").length).toBeGreaterThanOrEqual(2);
  });

  it("is none of: everyone asked who did not give that answer", async () => {
    const user = userEvent.setup();
    renderSection();
    await user.click(await screen.findByTestId("filter-open"));
    const dialog = screen.getByRole("dialog", { name: "Filter attendees" });
    await user.click(within(dialog).getByTestId("filter-dim-q:dietary needs"));
    await user.click(within(dialog).getByRole("radio", { name: "is none of" }));
    await user.click(within(dialog).getByRole("checkbox", { name: /Vegetarian/ }));
    await user.click(within(dialog).getByTestId("filter-apply"));
    expect(screen.getByTestId("chip-q:dietary needs")).toHaveTextContent("Dietary needs: not Vegetarian");
    expect(rowNames()).toEqual(["Tiago"]);
  });
});

describe("Attendees filters: sort and group", () => {
  it("sorts by name and groups by ticket with a count per group", async () => {
    const user = userEvent.setup();
    renderSection();
    await user.click(await screen.findByTestId("sort-open"));
    await user.click(screen.getByRole("radio", { name: "Name, A to Z" }));
    expect(rowNames()).toEqual(["Lucas", "Marta", "Tiago"]);

    await user.click(screen.getByTestId("group-open"));
    await user.click(screen.getByRole("radio", { name: "Ticket" }));
    const groups = screen.getAllByTestId("attendee-group");
    expect(groups).toHaveLength(2);
    // In the event's ticket order: Early bird first.
    expect(within(groups[0]!).getByTestId("group-header")).toHaveTextContent(/Early bird.*1 person/);
    expect(within(groups[1]!).getByTestId("group-header")).toHaveTextContent(/VIP.*2 people/);
  });
});

describe("Attendees filters: nothing matches", () => {
  it("says so and offers Clear filters", async () => {
    const user = userEvent.setup();
    renderSection();
    let dialog = await filterByTicket(user, "Early bird");
    await user.click(within(dialog).getByTestId("filter-dim-q:dietary needs"));
    await user.click(within(dialog).getByRole("checkbox", { name: /Vegan/ }));
    expect(within(dialog).getByTestId("filter-apply")).toHaveTextContent("Show 0 people");
    await user.click(within(dialog).getByTestId("filter-apply"));

    const empty = screen.getByTestId("filter-no-matches");
    expect(within(empty).getByText("No one matches these filters")).toBeInTheDocument();
    expect(screen.queryByTestId("attendee-list")).not.toBeInTheDocument();
    await user.click(within(empty).getByRole("button", { name: "Clear filters" }));
    expect(rowNames()).toEqual(["Marta", "Tiago", "Lucas"]);
  });
});

describe("Attendees filters: read-only viewers", () => {
  it("filter the same way", async () => {
    const user = userEvent.setup();
    renderSection({ canEdit: false });
    const dialog = await filterByTicket(user, "VIP");
    await user.click(within(dialog).getByTestId("filter-apply"));
    expect(rowNames()).toEqual(["Marta", "Tiago"]);
  });
});

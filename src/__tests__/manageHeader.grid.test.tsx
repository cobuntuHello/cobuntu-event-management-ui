/**
 * The /manage header, Dec 2026: no community's colour (the page is the event,
 * listed in any number of communities), the state and kind over a large title,
 * and the access grid under it (You / You can / Listed on).
 *
 * eventManageAccess decides which case the viewer is; the shared
 * ManageAccessGrid words it. These pin the cases an event can produce,
 * including the mixed ones.
 */
import { lightLook } from "@cobuntu/management-ui-shared";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { eventManageAccess, eventManageState } from "../page/manageAccess";
import { EventManageHeader } from "../page/EventManageHeader";

const FSC = { id: "c-fsc", name: "Finance Social Club", communityTag: "fsc" };
const LB = { id: "c-lb", name: "Lisbon Builders", communityTag: "lb" };
const PM = { id: "c-pm", name: "Porto Makers", communityTag: "pm" };
const row = (c: typeof FSC, status = "ACTIVE", extra: Record<string, unknown> = {}) => ({ communityId: c.id, status, community: c, ...extra });

/** A community-owned event (FSC), carried by LB, PM asked. */
const owned = (over: Record<string, unknown> = {}) => ({
  id: "e1",
  communityId: FSC.id,
  hosts: [{ userId: "u-creator", role: "CREATOR", user: { name: "Ana Costa" } }, { userId: "u-co", role: "CO_HOST", user: { name: "Rui" } }],
  communities: [row(FSC), row(LB), row(PM, "PENDING")],
  ...over,
});
/** A member's event (Ana), carried by LB. */
const members = (over: Record<string, unknown> = {}) => ({
  id: "e2",
  communityId: null,
  hosts: [{ userId: "u-ana", role: "CREATOR", user: { name: "Ana Costa" } }, { userId: "u-co", role: "CO_HOST", user: { name: "Rui" } }],
  communities: [row(LB), row(PM, "REJECTED")],
  ...over,
});
const viewer = (uid: string, led: string[] = [], communityTag = "fsc") => ({ viewerUserId: uid, leads: (t: string) => led.includes(t), communityTag });
const access = (event: any, v: any, canEdit = true, more: Record<string, unknown> = {}) =>
  eventManageAccess(event, { viewer: v, canEdit, ended: false, ...more });

describe("eventManageAccess: who is looking", () => {
  it("the creator of a member's event owns it, and the creator is paid", () => {
    const a = access(members(), viewer("u-ana", [], "lb"));
    expect(a.role).toBe("owner");
    expect(a.owner).toEqual({ kind: "person", name: "Ana Costa" });
  });

  it("another host is a co-host", () => {
    expect(access(members(), viewer("u-co", [], "lb")).role).toBe("cohost");
  });

  it("a leader of the owning community hosts it as a leader, and a host row is the second role", () => {
    const a = access(owned({ hosts: [{ userId: "u-lead", role: "CREATOR", user: { name: "Leader" } }] }), viewer("u-lead", ["fsc"]));
    expect(a.role).toBe("leaderHosting");
    expect(a.alsoHost).toBe(true);
    expect(a.owner).toEqual({ kind: "community", name: "Finance Social Club" });
  });

  it("a leader of the owning community who may not edit it is a leader without permission, not a reviewer", () => {
    expect(access(owned({ viewerCanEdit: false }), viewer("u-lead", ["fsc"]), false).role).toBe("leaderNoPermission");
  });

  it("a leader of a carrying community reviews it, for that community", () => {
    const a = access(members(), viewer("u-lb", ["lb"], "lb"), false);
    expect(a.role).toBe("leaderReviewing");
    expect(a.listsIn).toBe("Lisbon Builders");
  });

  it("a co-host who also leads a carrying community: co-host, and lists it there", () => {
    const a = access(owned(), viewer("u-co", ["lb"], "lb"));
    expect(a.role).toBe("cohost");
    expect(a.listsIn).toBe("Lisbon Builders");
  });

  it("the owner's own row is never 'lists it in'", () => {
    expect(access(owned({ hosts: [] }), viewer("u-lead", ["fsc"])).listsIn).toBeNull();
  });

  it("forceModerator alone (the admin sets it for every leader) never makes someone Support", () => {
    expect(access(members(), viewer("u-admin", [], "zz"), false, { forceModerator: true }).role).toBeNull();
  });

  it("staff in oversight with no role are Support, never a role they do not hold", () => {
    expect(access(members(), { ...viewer("u-staff", [], "zz"), isSupport: true }, false, { forceModerator: true }).role).toBe("support");
    // Staff who also co-host keep their real role.
    expect(access(members(), viewer("u-co", [], "zz"), true, { forceModerator: true }).role).toBe("cohost");
  });

  it("without a viewer from the app, the backend's host row still names creator and co-host", () => {
    expect(eventManageAccess(members({ viewerRole: "CREATOR" }), { canEdit: true, ended: false }).role).toBe("owner");
    expect(eventManageAccess(members({ viewerRole: "CO_HOST" }), { canEdit: true, ended: false }).role).toBe("cohost");
    expect(eventManageAccess(members(), { canEdit: true, ended: false }).role).toBeNull();
  });

  it("passes the page's own edit and ended truth through untouched", () => {
    const a = eventManageAccess(members(), { viewer: viewer("u-ana"), canEdit: false, ended: true });
    expect([a.canEdit, a.ended]).toEqual([false, true]);
  });
});

describe("eventManageAccess: listed on", () => {
  it("live and waiting listings, never rejected ones", () => {
    expect(access(owned(), viewer("x")).listings).toEqual([
      { name: "Finance Social Club", waiting: false },
      { name: "Lisbon Builders", waiting: false },
      { name: "Porto Makers", waiting: true },
    ]);
    expect(access(members(), viewer("x")).listings).toEqual([{ name: "Lisbon Builders", waiting: false }]);
  });

  it("counts the name-only rows a carrier sees of other communities", () => {
    const ev = members({ communities: [row(LB), { otherCommunity: true, community: { name: "Porto Makers" } }] });
    expect(access(ev, viewer("x")).listings.map((l) => l.name)).toEqual(["Lisbon Builders", "Porto Makers"]);
  });
});

describe("eventManageState", () => {
  it("Ended after its end date, Live when any listing is live, else Draft", () => {
    expect(eventManageState({ endDate: "2020-01-01T00:00:00Z", communities: [row(FSC)] })).toBe("ended");
    expect(eventManageState({ endDate: "2999-01-01T00:00:00Z", communities: [row(FSC)] })).toBe("live");
    expect(eventManageState({ communities: [row(FSC, "ACTIVE", { isHidden: true })] })).toBe("draft");
    expect(eventManageState({ communities: [] })).toBe("draft");
  });

  it("tells an unfinished draft from a finished event nobody lists, by itemStatus", () => {
    expect(eventManageState({ itemStatus: "DRAFT", communities: [] })).toBe("draft");
    expect(eventManageState({ itemStatus: "CREATED", communities: [] })).toBe("paused");
    expect(eventManageState({ itemStatus: "CREATED", communities: [row(FSC, "PAUSED")] })).toBe("paused");
    expect(eventManageState({ itemStatus: "CREATED", communities: [row(FSC)] })).toBe("live");
    expect(eventManageState({ itemStatus: "CREATED", endDate: "2020-01-01T00:00:00Z", communities: [] })).toBe("ended");
  });

  it("says Cancelled for a cancelled event until it ends (T-517)", () => {
    const cancelledAt = "2026-12-01T10:00:00Z";
    expect(eventManageState({ itemStatus: "CREATED", cancelledAt, endDate: "2999-01-01T00:00:00Z", communities: [row(FSC, "PAUSED")] })).toBe("cancelled");
    expect(eventManageState({ itemStatus: "CREATED", cancelledAt, endDate: "2020-01-01T00:00:00Z", communities: [] })).toBe("ended");
  });
});

describe("EventManageHeader with the grid", () => {
  const props = {
    breadcrumbs: [{ label: "Events", onClick: vi.fn() }, { label: "Welcome" }],
    title: "Welcome",
    onBack: vi.fn(),
    backLabel: "Events",
    onPreview: vi.fn(),
    previewLabel: "Preview",
  };

  it("draws the state as a fact, the kind as a picture, the title and the grid, and no Your access card", () => {
    render(
      <EventManageHeader
        {...props}
        state="ended"
        relationship="You manage this as a community leader"
        accessGrid={{ kind: "event", role: "leaderHosting", owner: { kind: "community", name: "FSC" }, canEdit: false, ended: true, listings: [{ name: "FSC" }] }}
      />,
    );
    expect(screen.getByTestId("header-state").textContent).toBe("Ended");
    expect(screen.getByRole("img", { name: "Event" })).toBe(screen.getByTestId("header-kind"));
    expect(screen.getByRole("heading", { level: 1 }).className).toContain("emui-hd-title");
    expect(screen.getByTestId("manage-access-you").textContent).toContain("Leader");
    expect(screen.getByTestId("manage-access-can").textContent).toContain("Read only");
    expect(screen.queryByTestId("header-access")).toBeNull();
  });

  it("leaves the grid out when the page draws it on the Overview, and draws no Your access card either", () => {
    render(
      <EventManageHeader
        {...props}
        state="ended"
        relationship="You manage this as a community leader"
        accessGridOnOverview
        accessGrid={{ kind: "event", role: "cohost", owner: { kind: "community", name: "FSC" }, canEdit: false, ended: true, listings: [{ name: "FSC" }] }}
      />,
    );
    expect(screen.queryByTestId("manage-access")).toBeNull();
    expect(screen.queryByTestId("header-access")).toBeNull();
    expect(screen.getByTestId("header-state").textContent).toBe("Ended");
  });

  it("draws the kind badge two rows tall from 768px, tinted in the community's colour (Dec 2026)", () => {
    const src = readFileSync(resolve(__dirname, "../page/EventManageHeader.tsx"), "utf8");
    expect(src).toMatch(/\.emui-hd-badge\{--emui-kind:var\(--brand-color,#52525b\)/);
    expect(src).toMatch(/@media \(min-width:768px\)\{\.emui-hd-badge\{width:120px;height:120px/);
  });

  it("words and colours every state: Active green, Draft amber, Cancelled red, Paused and Ended grey", () => {
    const cases: Array<["live" | "draft" | "cancelled" | "paused" | "ended", string, string]> = [
      ["live", "Active", "#16a34a"],
      ["draft", "Draft", "#d97706"],
      ["cancelled", "Cancelled", "#b42318"],
      ["paused", "Paused", "#a1a1aa"],
      ["ended", "Ended", "#a1a1aa"],
    ];
    for (const [state, word, color] of cases) {
      const { unmount } = render(<EventManageHeader {...props} state={state} />);
      const fact = screen.getByTestId("header-state");
      expect(fact.textContent).toBe(word);
      // A dot in the state's colour, no tile and no icon: a fact, not a button.
      expect(lightLook((fact.querySelector(".emui-hd-dot") as HTMLElement).style.getPropertyValue("--emui-state"))).toBe(color);
      expect(fact.querySelector("svg")).toBeNull();
      expect(fact.querySelector(".emui-hd-tile")).toBeNull();
      unmount();
    }
  });

  it("says the day an ended event ended, and nothing more for any other state", () => {
    const meta = { when: null, places: [], endedOn: "3 Nov 2026" };
    const { unmount } = render(<EventManageHeader {...props} state="ended" meta={meta} />);
    expect(screen.getByTestId("header-state").textContent).toBe("Ended· 3 Nov 2026");
    expect(screen.getByTestId("header-state-when").textContent).toBe("· 3 Nov 2026");
    unmount();
    render(<EventManageHeader {...props} state="live" meta={meta} />);
    expect(screen.queryByTestId("header-state-when")).toBeNull();
  });
});

describe("the page wiring", () => {
  const page = readFileSync(resolve(__dirname, "../page/EventManagePage.tsx"), "utf8");
  it("fills the grid from what the page enforces, not from the raw permission", () => {
    expect(page).toMatch(/eventManageAccess\(event, \{[\s\S]*?canEdit: effectiveCanEdit,[\s\S]*?ended: hasEnded,/);
  });
  it("the Listed on count opens the Communities tab when the viewer has it", () => {
    expect(page).toContain('allowed.includes("communities") ? () => onViewChange("communities") : undefined');
  });
  it("draws the grid at the top of the Overview tab, not in the header", () => {
    expect(page).toContain("accessGridOnOverview\n");
    // The grid first, then the door's Check-in card (T-516), then the Overview's own content.
    expect(page).toMatch(/active === "overview" && \(accessGrid \|\| !reviewerMode\) \? \([\s\S]*?<ManageAccessGrid \{\.\.\.accessGrid\} onOpenListings=\{openListings\} \/>[\s\S]*?<OverviewCheckIn[\s\S]*?\{content\}/);
  });
  it("fills the chip over the title from the event", () => {
    // The state comes from the event unless the app passes one; the "Listed on"
    // strip takes over live/paused when it shows (headerState).
    expect(page).toContain("headerProps?.state ?? eventManageState(event)");
    expect(page).toContain("state={headerState}");
  });
});

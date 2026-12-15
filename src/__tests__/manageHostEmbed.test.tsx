import { describe, it, expect, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PortalContainerProvider } from "@cobuntu/management-ui-shared";
import { SectionsNav, navItems } from "../page/sections/SectionsNav";
import { visibleViews } from "../page/EventManagePage";
import { EventManagementConfigProvider, type EventManagementConfig } from "../config";
import { portalTo } from "../ui/portal-to";

/**
 * What a site that embeds the manage page in its own design needs
 * (tejahouse.com, T-518): its own tab in the strip, its own words for a few
 * tabs, and windows that open inside its styled wrapper. Each is opt-in; the
 * apps pass none of it and see no change.
 */

const allowed = visibleViews({
  event: { hosts: [{ userId: "u1" }] },
  viewerUserId: "u1",
  hasLedger: true,
  hasReferrals: true,
  hasReviews: true,
  hasIntegrations: true,
});

const LINEUP = { key: "host:lineup", label: "Lineup", after: "agenda" } as const;

describe("host tabs in the strip", () => {
  it("places a host tab right after the tab it names", () => {
    render(<SectionsNav communityTag="c" activeView="overview" onViewChange={vi.fn()} visibleViews={allowed} extraViews={[LINEUP]} />);
    const labels = screen.getAllByRole("button").map((b) => b.textContent);
    expect(labels).toEqual([
      "Overview", "Communities", "Details", "Pricing", "Hosts", "Attendees", "Affiliates", "Reviews", "Agenda", "Lineup", "Ledger", "Integrations", "Activity",
    ]);
  });

  it("selects the host tab by its own key and marks it current", async () => {
    const onViewChange = vi.fn();
    const { rerender } = render(<SectionsNav communityTag="c" activeView="overview" onViewChange={onViewChange} visibleViews={allowed} extraViews={[LINEUP]} />);
    await userEvent.click(screen.getByRole("button", { name: "Lineup" }));
    expect(onViewChange).toHaveBeenCalledWith("host:lineup");
    rerender(<SectionsNav communityTag="c" activeView="host:lineup" onViewChange={onViewChange} visibleViews={allowed} extraViews={[LINEUP]} />);
    expect(screen.getByRole("button", { name: "Lineup" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Overview" })).not.toHaveAttribute("aria-current");
  });

  it("puts a host tab last when the tab it follows is hidden from this viewer", () => {
    const items = navItems(["overview", "activity"], [{ key: "host:x", label: "X", after: "ledger" }]);
    expect(items.map((i) => i.key)).toEqual(["overview", "activity", "host:x"]);
  });

  it("leaves the strip exactly as it was without host tabs", () => {
    expect(navItems(allowed).map((i) => i.key)).toEqual(navItems(allowed, []).map((i) => i.key));
    expect(navItems(allowed).some((i) => i.key.startsWith("host:"))).toBe(false);
  });
});

describe("a host's own words over the built-in English", () => {
  const config = { apiBaseUrl: "", authHeaders: () => ({}), stripeConnectUrl: () => "", navigate: () => {} } as unknown as EventManagementConfig;

  it("renames only the tabs the host names", () => {
    render(
      <EventManagementConfigProvider
        value={{ ...config, messages: { eventsUi: { manageUi: { sectionsNav: { attendees: "Guests", referrals: "Referrals", ledger: "Money" } } } } }}
      >
        <SectionsNav communityTag="c" activeView="overview" onViewChange={vi.fn()} visibleViews={allowed} />
      </EventManagementConfigProvider>,
    );
    const labels = screen.getAllByRole("button").map((b) => b.textContent);
    expect(labels).toContain("Guests");
    expect(labels).toContain("Referrals");
    expect(labels).toContain("Money");
    // Everything it did not name keeps the package's word.
    expect(labels).toContain("Overview");
    expect(labels).toContain("Agenda");
    expect(labels).not.toContain("Attendees");
  });

  it("a full translator still wins over messages", () => {
    render(
      <EventManagementConfigProvider
        value={{ ...config, t: (k) => `T:${k.split(".").pop()}`, messages: { eventsUi: { manageUi: { sectionsNav: { attendees: "Guests" } } } } }}
      >
        <SectionsNav communityTag="c" activeView="overview" onViewChange={vi.fn()} visibleViews={allowed} />
      </EventManagementConfigProvider>,
    );
    expect(screen.getByRole("button", { name: "T:attendees" })).toBeInTheDocument();
  });
});

describe("windows open where the host points them", () => {
  it("mounts into the provided container", () => {
    const box = document.createElement("div");
    document.body.appendChild(box);
    render(<PortalContainerProvider container={box}>{portalTo(<p>inside</p>)}</PortalContainerProvider>);
    expect(box.textContent).toBe("inside");
    box.remove();
  });

  it("falls back to the page body with no provider, as before", () => {
    render(<div id="tree">{portalTo(<p>on body</p>)}</div>);
    const p = screen.getByText("on body");
    expect(p.parentElement).toBe(document.body);
  });

  /*
   * The guard. A window that hard-codes document.body opens outside an
   * embedding site's styled wrapper and renders unstyled there, while looking
   * fine in both apps, so nobody notices until a host does.
   */
  it("no window in the package portals straight to document.body", () => {
    const root = join(__dirname, "..");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) { if (name !== "__tests__") walk(p); continue; }
        if (!/\.tsx?$/.test(name) || p.endsWith(join("ui", "portal-to.tsx"))) continue;
        const src = readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
        if (/createPortal\([\s\S]*?document\.body\s*,?\s*\)/.test(src)) offenders.push(p.slice(root.length + 1));
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});

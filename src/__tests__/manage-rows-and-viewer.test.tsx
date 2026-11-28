/**
 * Two things the manage-tabs redesign got wrong on the live site (2026-11-28),
 * that jsdom alone could not show:
 *
 *  1. The community app authenticates with a same-origin cookie and sends no
 *     Authorization header. HostsView only asked who the viewer was when a
 *     header was present, so in the community app your own host panel offered
 *     to message you and said "Diogo stops seeing this page" instead of "You".
 *
 *  2. The attendee and host rows placed cells with a start line plus an md:
 *     span. Tailwind compiles spans to the grid-row / grid-column SHORTHANDS,
 *     which reset the start, so on a desktop the name fell into the avatar's
 *     36px column. jsdom does not lay out, so this pins the rule in the source:
 *     every cell gets one grid-area per breakpoint.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HostsView } from "../page/views/HostsView";
import { renderWithConfig, mockFetch } from "./test-utils";

afterEach(() => vi.restoreAllMocks());

const event = { id: "evt-1", communityId: "c-1", createdByUserId: "u-owner", endDate: null };
const hosts = [
  { id: "h-me", userId: "u-me", role: "CO_HOST", user: { id: "u-me", name: "Me Myself", usertag: "me" } },
  { id: "h-other", userId: "u-other", role: "CO_HOST", user: { id: "u-other", name: "Other Host", usertag: "other" } },
];

describe("HostsView knows who is looking, with or without an Authorization header", () => {
  it("asks /api/users/me on cookie auth (no header) and treats your own panel as yours", async () => {
    const fetchMock = mockFetch([
      { url: /\/api\/users\/me$/, body: { user: { id: "u-me" } } },
      { url: /\/hosts$/, body: hosts },
      { url: /\/attendees/, body: [] },
      { url: /.*/, body: [] },
    ]);
    const onMessageUser = vi.fn();
    renderWithConfig(<HostsView event={event} communityTag="c" eventId="evt-1" />, {
      // The community app: same-origin, the cookie does the auth.
      config: { apiBaseUrl: "", authHeaders: () => ({}), onMessageUser, memberProfileUrl: (u) => `/members/${u}` },
    });

    await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith("/api/users/me"))).toBe(true));

    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Me Myself/ }));
    const panel = await screen.findByRole("dialog");
    // Your own panel: no Message to yourself, and the hint speaks to you.
    expect(within(panel).queryByRole("button", { name: /^message$/i })).toBeNull();
    expect(within(panel).getByText(/You stop seeing this event's manage page/)).toBeInTheDocument();
  });

  it("someone else's panel still offers Message", async () => {
    mockFetch([
      { url: /\/api\/users\/me$/, body: { user: { id: "u-me" } } },
      { url: /\/hosts$/, body: hosts },
      { url: /.*/, body: [] },
    ]);
    const onMessageUser = vi.fn();
    renderWithConfig(<HostsView event={event} communityTag="c" eventId="evt-1" />, {
      config: { apiBaseUrl: "", authHeaders: () => ({}), onMessageUser },
    });
    const user = userEvent.setup();
    await waitFor(() => expect(screen.getByRole("button", { name: /Me Myself/ })).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /Other Host/ }));
    const panel = await screen.findByRole("dialog");
    await user.click(within(panel).getByRole("button", { name: /^message$/i }));
    expect(onMessageUser).toHaveBeenCalledWith("u-other");
  });
});

describe("row cells are placed with grid-area, never a start plus a span", () => {
  it.each([
    "../components/AttendeesAndInvitationsSection/index.tsx",
    "../components/hosts/HostsManagementSection.tsx",
  ])("%s", (file) => {
    const src = readFileSync(resolve(__dirname, file), "utf8");
    // A span at a breakpoint resets the start line the base class set.
    expect(src).not.toMatch(/\bmd:(row|col)-span-\d/);
    expect(src).not.toMatch(/\bmd:(row|col)-start-\d/);
    expect(src).toMatch(/md:\[grid-area:/);
  });
});

/**
 * groupChat={false}: a host site without the app's chats (tejahouse.com).
 *
 * TEJÁ has no group chats, and for TEJÁ's team on a host's event it only
 * carries, the chat request hung (the backend answers that read only to the
 * event's team). So with the switch off the page asks for nothing and draws
 * no Group chat tile, capacity notice or create window. Left on (the apps),
 * everything stays as it was.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { screen, waitFor } from "@testing-library/react";
import { renderWithConfig } from "./test-utils";
import { EventActionsBar } from "../page/sections/EventActionsBar";
import { OverviewActionCards } from "../page/sections/OverviewActionCards";
import { ManageAccessProvider } from "../lib/manageAccess";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}));

const event = {
  id: "e1", name: "Jam Night", slug: "jam-night",
  startDate: "2099-12-13T19:00:00Z", endDate: "2099-12-13T23:00:00Z",
  communityId: null, _count: { sales: 0 }, attendees: [],
};
const chatTile = () => document.querySelector('[data-action="chat"]');
const chatCalls = () =>
  (global.fetch as any).mock.calls.filter(([u]: [string]) => String(u).includes("group-chat"));

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ conversationId: "c1", memberCount: 3, maxMembers: 100, announceOnly: false }),
  });
  global.fetch = fetchMock as any;
});

function bar(groupChat?: boolean) {
  return renderWithConfig(
    <ManageAccessProvider canEdit>
      <EventActionsBar
        event={event} communityTag="tejahouse" isPublished
        onUpdate={vi.fn()} onDelete={vi.fn()} showToast={vi.fn()}
        {...(groupChat === undefined ? {} : { groupChat })}
      />
    </ManageAccessProvider>,
  );
}

describe("EventActionsBar groupChat", () => {
  it("by default reads the chat and shows its tile (the apps)", async () => {
    bar();
    await waitFor(() => expect(chatCalls().length).toBe(1));
    expect(chatTile()).not.toBeNull();
  });

  it("groupChat={false}: no chat request, no tile, no capacity notice", async () => {
    bar(false);
    // Let any effect run before asserting nothing was asked.
    await new Promise((r) => setTimeout(r, 20));
    expect(chatCalls()).toHaveLength(0);
    expect(chatTile()).toBeNull();
    expect(screen.queryByText(/group chat/i)).toBeNull();
    // The other everyday actions stay.
    expect(document.querySelector('[data-action="share"]')).not.toBeNull();
    expect(document.querySelector('[data-action="duplicate"]')).not.toBeNull();
  });
});

describe("OverviewActionCards without onGroupChat", () => {
  const props = {
    isPublished: true, isEventPast: false, isEventLive: false, hasPaidAttendees: false,
    onShare: vi.fn(), onEdit: vi.fn(), onDuplicate: vi.fn(), onCancel: vi.fn(), onReopen: vi.fn(),
    onDelete: vi.fn(), onPrivateHire: vi.fn(), onEventAddons: vi.fn(),
  };
  it("draws no Group chat tile", () => {
    renderWithConfig(<OverviewActionCards {...props} />);
    const [everyday] = screen.getAllByRole("group");
    expect(chatTile()).toBeNull();
    // Share, Settings, Duplicate.
    expect(everyday.querySelectorAll("button")).toHaveLength(3);
  });
});

describe("EventManagePage threads groupChat", () => {
  it("passes the prop to the actions bar, default true", () => {
    const page = readFileSync(resolve(__dirname, "../page/EventManagePage.tsx"), "utf8");
    expect(page).toMatch(/groupChat = true,/);
    expect(page).toMatch(/<EventActionsBar[\s\S]*?groupChat=\{groupChat\}[\s\S]*?\/>/);
  });
});

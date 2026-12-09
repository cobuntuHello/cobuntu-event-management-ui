/**
 * T-506: render the manage page's action bar AS A REVIEWER.
 *
 * A reviewer is a leader of a community with a PENDING request for someone
 * else's event. The backend sends viewerCanEdit=false, the admin passes that as
 * canEdit=false, and no `viewerCapabilities` (capabilities null). This renders
 * exactly that and asserts what the reviewer can and cannot press, so "the
 * buttons are disabled for him" is a tested fact and not an assumption read
 * off the code. A superadmin, who CAN edit, is the control.
 */
import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithConfig } from "./test-utils";
import { EventActionsBar } from "../page/sections/EventActionsBar";
import { ManageAccessProvider } from "../lib/manageAccess";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}));

const event = {
  id: "e1", name: "The Build Room", slug: "the-build-room-5",
  startDate: "2099-12-13T09:00:00Z", endDate: "2099-12-13T11:00:00Z",
  communityId: null, _count: { sales: 0 }, attendees: [],
  communities: [{ communityId: "pbn", status: "PENDING", community: { name: "PBN" } }],
};
const tile = (key: string) => document.querySelector(`[data-action="${key}"]`) as HTMLButtonElement;

function renderBar(canEdit: boolean) {
  global.fetch = vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }) as any;
  return renderWithConfig(
    <ManageAccessProvider canEdit={canEdit}>
      <EventActionsBar event={event} communityTag="pbn" isPublished={false} onUpdate={vi.fn()} onDelete={vi.fn()} showToast={vi.fn()} />
    </ManageAccessProvider>,
  );
}

describe("the action bar as a reviewer (cannot edit)", () => {
  it("cannot change settings, create a chat, publish, duplicate or delete", () => {
    renderBar(false);
    for (const key of ["settings", "chat", "publish", "duplicate", "delete"]) {
      expect(tile(key), key).toBeTruthy();
      expect(tile(key).disabled, `${key} must be disabled`).toBe(true);
    }
  });

  it("clicking a disabled action opens nothing", () => {
    renderBar(false);
    tile("settings").click();
    tile("publish").click();
    tile("delete").click();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("the control: someone who can edit", () => {
  it("has settings, duplicate and publish enabled", () => {
    renderBar(true);
    for (const key of ["settings", "duplicate", "publish"]) {
      expect(tile(key).disabled, `${key} must be enabled`).toBe(false);
    }
  });
});

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MANAGE_ACTION_EVENT } from "../page/sections/EventActionsBar";

const src = readFileSync(resolve(__dirname, "../page/sections/EventActionsBar.tsx"), "utf8");

/**
 * The Overview asks the bar for an action through a window event, because the
 * host app renders it in a slot and cannot reach the bar's state. Publish was
 * one of those actions until T-517 removed it.
 */
describe("actions asked for from the Overview", () => {
  it("uses one agreed event name", () => {
    expect(MANAGE_ACTION_EVENT).toBe("cobuntu:manage-action");
  });
  it("no longer opens a publish dialog (T-517)", () => {
    expect(src).not.toMatch(/action === "publish"/);
  });
  it("opens the Share dialog when the Overview asks for it", () => {
    expect(src).toMatch(/action === "share"\) setModal\("share"\)/);
  });
  it("cleans its listener up", () => {
    expect(src).toContain("removeEventListener(MANAGE_ACTION_EVENT");
  });
});

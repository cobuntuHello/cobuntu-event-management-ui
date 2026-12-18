/**
 * T-533: the Manage page wears the raised look through one scoped class from
 * the shared package. A source check, as the page itself needs a full payload
 * to render: the root must carry the class AND mount the stylesheet, and it
 * must not be mounted anywhere wider than the page root (windows live on
 * <body> and are not to change).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const src = readFileSync(resolve(__dirname, "../page/EventManagePage.tsx"), "utf8");

describe("event manage page depth", () => {
  it("puts the shared depth class on the page root and mounts the stylesheet once", () => {
    expect(src).toContain("className={raised ? MANAGE_DEPTH_CLASS : undefined}");
    expect(src.match(/<style>\{MANAGE_DEPTH_CSS\}<\/style>/g)?.length).toBe(1);
  });
  it("is on by default and a host turns both off together with raised={false}", () => {
    expect(src).toContain("raised = true,");
    expect(src).toContain("{raised && <style>{MANAGE_DEPTH_CSS}</style>}");
  });
  it("takes both from the shared package", () => {
    expect(src).toMatch(/import \{[^}]*MANAGE_DEPTH_CLASS[^}]*MANAGE_DEPTH_CSS[^}]*\} from "@cobuntu\/management-ui-shared"/);
  });
});

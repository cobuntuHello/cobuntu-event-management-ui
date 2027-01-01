import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/*
 * THE PREBUILT STYLESHEET COVERS EVERY CLASS (dist/event-wizard.css).
 *
 * A site without Tailwind (tejahouse.com) styles this package's screens from
 * dist/event-wizard.css alone, which scripts/build-event-wizard-css.mjs builds
 * and someone has to commit. It was last rebuilt for the create form, so the
 * manage page's newer classes went missing on the partner site: grids lost
 * their columns, the Check-in card its padding (T-518, 17 Dec 2026). This
 * test reads every static class in this package's components and in the
 * shared package they draw, and fails when one is not in the built file:
 * rerun the build (see its header) and commit the output.
 *
 * Classes the packages style themselves, in an inline <style> or as a marker,
 * are not Tailwind's and are skipped by prefix or by name.
 */

const OWN_PREFIXES = ["emui", "cw2", "cbt", "eh-", "csb"];
/** Marker classes with no style of their own, or styled by their component's own <style>. */
const OWN_NAMES = new Set(["themed-event-form", "plm-panel", "cobuntu-tools", "cobuntu-photo-spin"]);

const css = readFileSync(join(__dirname, "../../dist/event-wizard.css"), "utf8");
const escape = (c: string) => c.replace(/([[\]()/:.%#,>+~=&!*@'"])/g, "\\$1");

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "__tests__" ? [] : tsxFiles(p);
    return name.endsWith(".tsx") ? [p] : [];
  });
}

function missingIn(dir: string): string[] {
  const missing = new Set<string>();
  for (const file of tsxFiles(dir)) {
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/className=(?:"([^"]+)"|\{`([^`]+)`\})/g)) {
      // Only the static parts of a template: `${…}` is decided at runtime.
      for (const cls of (m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, " ").split(/\s+/)) {
        if (!/^[a-z!\-[\]:/0-9._%#(),]+$/.test(cls)) continue;
        if (OWN_PREFIXES.some((p) => cls.startsWith(p)) || OWN_NAMES.has(cls)) continue;
        if (!css.includes(`.${escape(cls)}`)) missing.add(`${cls} (${file.split("/src/").pop()})`);
      }
    }
  }
  return [...missing].sort();
}

describe("dist/event-wizard.css", () => {
  it("has every class this package's screens use", () => {
    expect(missingIn(join(__dirname, ".."))).toEqual([]);
  });

  it("has every class the shared package's screens use", () => {
    expect(missingIn(join(__dirname, "../../node_modules/@cobuntu/management-ui-shared/src"))).toEqual([]);
  });
});

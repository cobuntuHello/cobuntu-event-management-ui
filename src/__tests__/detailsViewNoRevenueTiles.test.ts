import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/*
 * The Details tab is about the event itself (name, date, place, link, tags).
 * The revenue tiles (paid attendees, revenue, fees, net earnings) were removed
 * from it on purpose and not moved anywhere: money is not a detail.
 */
describe("Details tab", () => {
  it("does not render the revenue tiles", () => {
    const src = readFileSync(join(process.cwd(), "src/page/views/DetailsView.tsx"), "utf8");
    expect(src).not.toContain("<EventRevenueKPIs");
  });
});

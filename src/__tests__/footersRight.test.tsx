/**
 * Every footer keeps its buttons on the right, nothing pinned left, and no
 * text squeezed in between them. On the ticket window the reason a disabled
 * Delete can't run reads on its own line above the buttons, not beside Delete.
 */
import { describe, it, expect, vi } from "vitest";
import * as React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { screen } from "@testing-library/react";
import { renderWithConfig } from "./test-utils";
import { DeleteTicketButton, DeleteTicketReason } from "../components/PriceEditModal/DeleteTicket";

const src = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");

describe("the ticket window footer", () => {
  it("draws the reason above the buttons when the footer passes its id", () => {
    renderWithConfig(
      <div>
        <DeleteTicketReason id="why" reason="hasSales" />
        <div data-testid="row">
          <DeleteTicketButton v2={false} reason="hasSales" reasonId="why" onAsk={vi.fn()} />
        </div>
      </div>,
    );
    const why = screen.getByTestId("delete-ticket-reason");
    expect(why.textContent).toBe("This ticket has sales. Refund them before deleting it.");
    // Not inside the button row, and still what the disabled Delete points at.
    expect(screen.getByTestId("row").contains(why)).toBe(false);
    expect(screen.getByTestId("delete-ticket").getAttribute("aria-describedby")).toBe("why");
    expect(screen.getAllByTestId("delete-ticket-reason")).toHaveLength(1);
  });

  it("makes the manage Delete a muted button with red words", () => {
    renderWithConfig(<DeleteTicketButton v2={false} reason={null} onAsk={vi.fn()} />);
    const del = screen.getByTestId("delete-ticket");
    expect(del.className).toContain("h-10");
    expect(del.className).toContain("text-red-700");
    // The standard muted button, not the old transparent ghost.
    expect(del.className).not.toContain("hover:bg-red-50");
  });

  it("right-aligns every button and has no spacer pushing one left", () => {
    const s = src("components/PriceEditModal.tsx");
    expect(s).not.toContain('<div className="flex-1" />');
    expect(s).not.toContain('<span className="flex-1" />');
    expect(s).toContain('<div className="flex flex-wrap items-center justify-end gap-2">');
    // Cancel / Back comes after Delete and Duplicate, right beside Save.
    const del = s.indexOf('<DeleteTicketButton v2={false}');
    const dup = s.indexOf('{tx("duplicate")}', del);
    const cancel = s.indexOf('{openedDirect ? tx("cancel") : tx("back")}', dup);
    expect(del).toBeGreaterThan(-1);
    expect(dup).toBeGreaterThan(del);
    expect(cancel).toBeGreaterThan(dup);
  });
});

describe("the other footers", () => {
  it.each([
    "components/PriceEditModal/sub-flows/EditFieldFlow.tsx",
    "components/PriceEditModal/sub-flows/EditPageBreakFlow.tsx",
  ])("%s puts Remove and Done together on the right", (f) => {
    const s = src(f);
    expect(s).not.toContain("justify-between mt-4 pt-3");
    expect(s).toContain('className="flex items-center justify-end gap-2 mt-4 pt-3 border-t border-zinc-100"');
  });

  it("member prices: Turn off beside Save, not pinned left", () => {
    const s = src("components/ItemMemberPricesModal.tsx");
    expect(s).not.toContain('<span className="flex-1" />');
    expect(s).toContain('justify-end gap-2" data-testid="item-member-prices-footer"');
  });
});

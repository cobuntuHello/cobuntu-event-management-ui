import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import * as React from "react";
import { scrollLockCount } from "@cobuntu/management-ui-shared";
import { Dialog, DialogContent, DialogTitle } from "../ui/dialog";

/*
 * T-476 (5 December 2026): the event create wizard could not scroll on any
 * community. Every step keeps its windows (the ticket editor, the capacity
 * window) mounted as `<Dialog open={false}><DialogContent/></Dialog>`, and
 * DialogContent took the shared page lock in its own body, which React runs
 * whether the dialog is open or not. Two closed dialogs, two locks, and the
 * body stayed pinned (position: fixed, overflow: hidden) with nothing open.
 *
 * The lock now lives in a child of Radix's Content, which mounts only while
 * the dialog is open. These tests pin that: closed holds nothing, open holds
 * one, closing gives it back, and the body is free again afterwards.
 */

function Win({ open }: { open: boolean }) {
  return (
    <Dialog open={open}>
      <DialogContent>
        <DialogTitle>Edit ticket</DialogTitle>
        <p>Body</p>
      </DialogContent>
    </Dialog>
  );
}

afterEach(() => cleanup());

describe("DialogContent and the page scroll lock (T-476)", () => {
  it("a closed dialog does not lock the page", () => {
    render(<><Win open={false} /><Win open={false} /></>);
    expect(scrollLockCount()).toBe(0);
    expect(document.body.style.position).not.toBe("fixed");
    expect(document.body.style.overflow).not.toBe("hidden");
  });

  it("an open dialog locks it once, and closing it gives the page back", () => {
    const { rerender } = render(<><Win open={true} /><Win open={false} /></>);
    expect(scrollLockCount()).toBe(1);
    expect(document.body.style.position).toBe("fixed");
    rerender(<><Win open={false} /><Win open={false} /></>);
    expect(scrollLockCount()).toBe(0);
    expect(document.body.style.position).not.toBe("fixed");
  });

  it("two open dialogs hold two locks and release both", () => {
    const { rerender } = render(<><Win open={true} /><Win open={true} /></>);
    expect(scrollLockCount()).toBe(2);
    rerender(<><Win open={false} /><Win open={false} /></>);
    expect(scrollLockCount()).toBe(0);
  });
});

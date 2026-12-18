import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, cleanup, act } from "@testing-library/react";
import * as React from "react";
import { scrollLockCount } from "@cobuntu/management-ui-shared";
import { FirstTimeCreatorModal } from "../create-wizard/FirstTimeCreatorModal";

/*
 * The first-time window locks the page only while it is ON SCREEN
 * (18 December 2026). tejahouse.com mounts the wizard in a display:none area
 * while the host picks a template and a date; the window mounted there, 0 by
 * 0 pixels, and its T-450 lock froze those screens on a phone. The window now
 * measures itself with a ResizeObserver: 0x0 holds no lock, a real size does.
 *
 * jsdom has no layout and no ResizeObserver, so both are stood in for here:
 * `size` is what getBoundingClientRect reports, and `fire()` is the observer
 * telling the window its size changed (an ancestor shown or hidden).
 */

let size = { width: 0, height: 0 };
let observers: Array<() => void> = [];

class FakeResizeObserver {
  private cb: () => void;
  constructor(cb: () => void) { this.cb = cb; }
  observe() { observers.push(this.cb); }
  unobserve() {}
  disconnect() { observers = observers.filter((c) => c !== this.cb); }
}
const fire = () => act(() => { for (const cb of observers) cb(); });

function Win() {
  return (
    <FirstTimeCreatorModal communityTag="tejahouse" communityName="TEJÁ House" sellingGuideHref="/guide" fullGuideHref="/guide" />
  );
}

beforeEach(() => {
  localStorage.clear();
  size = { width: 0, height: 0 };
  observers = [];
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => ({ x: 0, y: 0, top: 0, left: 0, right: size.width, bottom: size.height, ...size, toJSON: () => ({}) }) as DOMRect,
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("FirstTimeCreatorModal and the page scroll lock", () => {
  it("mounted inside a hidden area (0x0), it is in the page but does not lock it", () => {
    const { getByRole } = render(<Win />);
    expect(getByRole("dialog")).toBeTruthy();
    expect(scrollLockCount()).toBe(0);
    expect(document.body.style.position).not.toBe("fixed");
  });

  it("locks once the area is shown, and lets go if it is hidden again", () => {
    render(<Win />);
    expect(scrollLockCount()).toBe(0);
    size = { width: 390, height: 844 };
    fire();
    expect(scrollLockCount()).toBe(1);
    expect(document.body.style.position).toBe("fixed");
    size = { width: 0, height: 0 };
    fire();
    expect(scrollLockCount()).toBe(0);
  });

  it("shown from the start (the community app, the admin), it locks at once", () => {
    size = { width: 1280, height: 900 };
    render(<Win />);
    expect(scrollLockCount()).toBe(1);
  });

  it("Continue gives the page back", () => {
    size = { width: 390, height: 844 };
    const { getAllByRole } = render(<Win />);
    expect(scrollLockCount()).toBe(1);
    act(() => { getAllByRole("button").at(-1)!.click(); });
    expect(scrollLockCount()).toBe(0);
    expect(localStorage.getItem("us-first-time-creator-seen::tejahouse::event")).toBe("1");
  });

  it("without ResizeObserver it locks as before", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    render(<Win />);
    expect(scrollLockCount()).toBe(1);
  });

  it("already seen in this browser: nothing shows and nothing locks", () => {
    localStorage.setItem("us-first-time-creator-seen::tejahouse::event", "1");
    size = { width: 390, height: 844 };
    const { queryByRole } = render(<Win />);
    expect(queryByRole("dialog")).toBeNull();
    expect(scrollLockCount()).toBe(0);
  });
});

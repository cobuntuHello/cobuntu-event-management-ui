import "@testing-library/jest-dom/vitest";
import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { createElement } from "react";

// Category icons load over the network. Until one arrives the library draws an
// empty span, which is all a test ever sees, so that is what it gets here with
// no load behind it. The library does not cancel a load when its icon goes
// away: one that answered after the test file had closed failed a whole run
// ("window is not defined") with every test green.
vi.mock("@iconify/react", () => ({ Icon: () => createElement("span") }));

// Default fetch mock — each test that exercises a fetch should override
// with its own implementation. Leaving this unset means a stray fetch
// surfaces loudly instead of silently noop'ing.
beforeEach(() => {
  global.fetch = vi.fn().mockRejectedValue(new Error("fetch not mocked"));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

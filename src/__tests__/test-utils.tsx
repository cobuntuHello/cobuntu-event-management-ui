import * as React from "react";
import { render, type RenderOptions } from "@testing-library/react";
import { EventManagementConfigProvider, type EventManagementConfig } from "../config";

/**
 * Default test config — overrides via the `config` option to renderWithConfig.
 */
const defaultConfig: EventManagementConfig = {
  apiBaseUrl: "http://api.test",
  authHeaders: () => ({ Authorization: "Bearer test-token" }),
  stripeConnectUrl: (tag) => `/${tag}/connect-stripe`,
  navigate: () => { /* no-op in tests; override per-test when asserting nav */ },
  // No undo window by default: a test that is not about it should not wait.
  undoSeconds: 0,
};

export function renderWithConfig(
  ui: React.ReactElement,
  options: { config?: Partial<EventManagementConfig> } & Omit<RenderOptions, "wrapper"> = {},
) {
  const { config: configOverrides, ...renderOptions } = options;
  const value: EventManagementConfig = { ...defaultConfig, ...configOverrides };
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <EventManagementConfigProvider value={value}>{children}</EventManagementConfigProvider>
  );
  return render(ui, { wrapper: Wrapper, ...renderOptions });
}

/**
 * Build a minimal fetch mock that returns canned JSON responses per
 * URL+method. Unrecognized requests reject loudly so tests don't pass
 * by accident.
 */
/**
 * The PUT requests a fetch mock received, in order. The field editors ask for
 * an "event updated" email preview (a POST) before they save, so the save is
 * no longer necessarily the first request.
 */
export function putCalls(fn: ReturnType<typeof vi.fn>): Array<[string, RequestInit | undefined]> {
  return (fn.mock.calls as Array<[string, RequestInit | undefined]>).filter(
    ([, init]) => (init?.method || "GET").toUpperCase() === "PUT",
  );
}

export function mockFetch(routes: Array<{
  method?: string;
  url: string | RegExp;
  status?: number;
  body?: unknown;
  bodyFn?: (init: RequestInit | undefined) => unknown;
}>): ReturnType<typeof vi.fn> {
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    const method = (init?.method || "GET").toUpperCase();
    for (const r of routes) {
      const methodOk = !r.method || r.method.toUpperCase() === method;
      const urlOk = typeof r.url === "string" ? url === r.url || url.endsWith(r.url) : r.url.test(url);
      if (methodOk && urlOk) {
        const body = r.bodyFn ? r.bodyFn(init) : r.body;
        return new Response(JSON.stringify(body ?? {}), {
          status: r.status ?? 200,
          headers: { "Content-Type": "application/json" },
        });
      }
    }
    throw new Error(`Unmocked fetch: ${method} ${url}`);
  });
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}

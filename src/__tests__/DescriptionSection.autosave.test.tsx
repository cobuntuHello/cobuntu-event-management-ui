/**
 * T-386: the Details tab description saves itself (events).
 *
 * User, 2026-11-22, on the FSC event manage page: "instead of this lonely save
 * button here, let's use debounce or something and auto-save and show little
 * saving prompts". The button is gone; a pause in typing or leaving the field
 * PUTs the event, and a small status beside the counter says what happened.
 *
 * The rules themselves (debounce, single flight, flush) are pinned in
 * management-ui-shared's useAutosave tests. These pin them on the real section:
 * the real endpoint, the trimmed body, images, failures and read-only.
 */
import * as React from "react";
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, type Mock } from "vitest";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { RichTextServicesProvider, type RichTextServices } from "@cobuntu/management-ui-shared";
import { descriptionBox, descriptionText, loadDescriptionEditor, rewriteDescription } from "@cobuntu/management-ui-shared/testing/descriptionEditor.ts";
import { DescriptionSection } from "../page/sections/DescriptionSection";
import { ManageAccessProvider } from "../lib/manageAccess";
import { renderWithConfig } from "./test-utils";

const EVENT = { id: "evt-1", description: "Old text" };
const EVENT_URL = "http://api.test/api/communities/fsc/events/evt-1";

/*
 * Plain response objects, not `new Response`: with fake timers a real body
 * read can wait on a timer that never fires.
 */
const ok = () => ({ ok: true, status: 200, json: async () => ({}) });
const fail = () => ({ ok: false, status: 500, json: async () => ({ error: "Server said no" }) });

type FetchImpl = (url: string, init?: RequestInit) => Promise<unknown>;

function setup({ canEdit = true, fetchImpl, services = {} }: { canEdit?: boolean; fetchImpl?: FetchImpl; services?: RichTextServices } = {}) {
  const onSaved = vi.fn();
  const fetchMock = vi.fn<FetchImpl>(fetchImpl ?? (async () => ok()));
  global.fetch = fetchMock as unknown as typeof fetch;
  const utils = renderWithConfig(
    <ManageAccessProvider canEdit={canEdit}>
      <RichTextServicesProvider value={services}>
        <DescriptionSection event={EVENT} communityTag="fsc" onSaved={onSaved} />
      </RichTextServicesProvider>
    </ManageAccessProvider>,
  );
  return { ...utils, onSaved, fetchMock };
}

const puts = (m: Mock<FetchImpl>) => m.mock.calls.filter(([, init]) => init?.method === "PUT");
const bodyOf = (call: Parameters<FetchImpl>) => JSON.parse(String(call[1]!.body));

const status = () => screen.getByRole("status");
const type = (value: string) => act(() => { rewriteDescription(value); });
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
/** Let a settled request run through updateEvent, the hook and onSaved. */
const settle = () => act(async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); });

beforeAll(() => loadDescriptionEditor());
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("no Save button", () => {
  it("is gone; the status line is there instead, empty until something happens", () => {
    setup();
    expect(screen.queryByRole("button", { name: /^save$/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /saving/i })).toBeNull();
    expect(status()).toBeEmptyDOMElement();
  });
});

describe("autosave", () => {
  it("PUTs the trimmed text 800ms after typing stops, then refreshes the event", async () => {
    const { fetchMock, onSaved } = setup();
    type("New text");
    wait(300);
    type("New text, longer  ");
    wait(799);
    expect(puts(fetchMock)).toHaveLength(0);
    wait(1);
    const sent = puts(fetchMock);
    expect(sent).toHaveLength(1);
    expect(sent[0][0]).toBe(EVENT_URL);
    expect(bodyOf(sent[0])).toEqual({ description: "New text, longer" });
    expect(status()).toHaveTextContent("Saving...");
    await settle();
    expect(status()).toHaveTextContent("Saved");
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("saves at once when the field loses focus", () => {
    const { fetchMock } = setup();
    type("Written, then tabbed away");
    fireEvent.blur(descriptionBox());
    expect(puts(fetchMock)).toHaveLength(1);
    expect(bodyOf(puts(fetchMock)[0])).toEqual({ description: "Written, then tabbed away" });
  });

  it("never sends an unchanged description", () => {
    const { fetchMock } = setup();
    fireEvent.blur(descriptionBox());
    type("Old text!");
    type("Old text");
    wait(2000);
    type("Old text  ");
    fireEvent.blur(descriptionBox());
    wait(2000);
    expect(puts(fetchMock)).toHaveLength(0);
  });

  it("clearing the description saves null, as the Save button did", () => {
    const { fetchMock } = setup();
    type("");
    wait(800);
    expect(bodyOf(puts(fetchMock)[0])).toEqual({ description: null });
  });

  it("keeps one PUT in flight and sends only the latest text after it", async () => {
    let release!: () => void;
    const first = new Promise<unknown>((r) => { release = () => r(ok()); });
    const fetchImpl = vi.fn<FetchImpl>().mockReturnValueOnce(first).mockImplementation(async () => ok());
    const { fetchMock } = setup({ fetchImpl });
    type("A");
    wait(800);
    type("AB");
    wait(800);
    type("ABC");
    wait(800);
    expect(puts(fetchMock)).toHaveLength(1);
    await act(async () => { release(); });
    await settle();
    const sent = puts(fetchMock).map(bodyOf);
    expect(sent).toEqual([{ description: "A" }, { description: "ABC" }]);
  });

  it("flushes on pagehide with keepalive, so closing the tab does not lose the edit", () => {
    const { fetchMock } = setup();
    type("Typed and closed");
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    const sent = puts(fetchMock);
    expect(sent).toHaveLength(1);
    expect(sent[0][1]!.keepalive).toBe(true);
  });

  it("flushes on unmount (switching tab)", () => {
    const { fetchMock, unmount } = setup();
    type("Typed then switched tab");
    unmount();
    expect(bodyOf(puts(fetchMock)[0])).toEqual({ description: "Typed then switched tab" });
  });
});

describe("a failed save", () => {
  it("keeps the text, says so with Retry, and Retry saves it", async () => {
    const fetchImpl = vi.fn<FetchImpl>().mockImplementationOnce(async () => fail()).mockImplementation(async () => ok());
    const { fetchMock, onSaved } = setup({ fetchImpl });
    type("Do not lose this");
    wait(800);
    await settle();
    expect(status()).toHaveTextContent("Couldn't save.");
    expect(descriptionText()).toBe("Do not lose this");
    expect(onSaved).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await settle();
    expect(puts(fetchMock)).toHaveLength(2);
    expect(bodyOf(puts(fetchMock)[1])).toEqual({ description: "Do not lose this" });
    expect(status()).toHaveTextContent("Saved");
    expect(descriptionText()).toBe("Do not lose this");
    expect(onSaved).toHaveBeenCalledTimes(1);
  });
});

describe("images", () => {
  it("a photo added with Add photos is saved with the description", async () => {
    const uploadImage = vi.fn(async () => "https://storage.test/descriptions/a.png");
    const { container, fetchMock } = setup({ services: { uploadImage } });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    // Every JPEG, PNG and WebP now passes a crop step first (management-ui-shared 0.196.0; its own
    // tests cover the crop). happy-dom has no canvas, so this uses a GIF, which is not cropped: the
    // window only asks to add it as it is. What is pinned here is that the image is saved with the text.
    const file = new File([new Uint8Array([1, 2, 3])], "photo.gif", { type: "image/gif" });
    await act(async () => { fireEvent.change(input, { target: { files: [file] } }); });
    expect(uploadImage).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Add image" })); });
    await settle();
    expect(uploadImage).toHaveBeenCalledWith(file);
    wait(800);
    const sent = puts(fetchMock);
    expect(sent).toHaveLength(1);
    expect(bodyOf(sent[0]).description).toContain("![](https://storage.test/descriptions/a.png)");
    expect(bodyOf(sent[0]).description).toContain("Old text");
  });
});

describe("read-only", () => {
  it("makes the editor really inert (React 19 keeps a boolean inert, drops \"\")", () => {
    // Live, inert was passed as "" and React 19 dropped it: a read-only
    // viewer could type and add an image (2026-12-07).
    setup({ canEdit: false });
    const wrapper = descriptionBox().closest("[aria-readonly]");
    expect(wrapper).not.toBeNull();
    expect(wrapper!.hasAttribute("inert")).toBe(true);
  });
  it("leaves an editor's field interactive", () => {
    setup({ canEdit: true });
    expect(descriptionBox().closest("[inert]")).toBeNull();
  });
  it("saves nothing and shows no status", () => {
    const { fetchMock, unmount } = setup({ canEdit: false });
    expect(screen.queryByRole("status")).toBeNull();
    type("Not mine to change");
    wait(2000);
    fireEvent.blur(descriptionBox());
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    unmount();
    expect(puts(fetchMock)).toHaveLength(0);
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import * as React from "react";

/*
 * An existing event's photos from the manage page (backend
 * docs/features/event-gallery.md): opens on the cover and the gallery, saves
 * the new order through the event update (first = cover), and reads the
 * community's rules from the config when given, else from the API. The
 * photo manager itself is the shared one (tested in management-ui-shared);
 * it is stubbed here to report what it is given and to reorder.
 */

vi.mock("@cobuntu/management-ui-shared", async (orig) => {
  const real = await orig<Record<string, unknown>>();
  return {
    ...real,
    MediaManager: (p: any) => (
      <div data-testid="media" data-max={p.maxItems} data-aspect={p.aspect} data-notice={p.rules?.notice ?? ""} data-tick={p.rules?.requireConfirmation ? "yes" : "no"}
        data-style={p.cover?.style ?? ""} data-cover-id={p.cover?.listing?.id ?? ""} data-cover-name={p.cover?.listing?.name ?? ""}>
        <button type="button" onClick={() => p.onChange([p.items[1], p.items[0], ...p.items.slice(2)])}>swap first two</button>
        <button type="button" onClick={() => p.cover.onStyleChange("masthead-deep")}>use a made cover</button>
        <button type="button" onClick={() => p.cover.onStyleChange(null)}>use the first photo</button>
      </div>
    ),
  };
});

import { EventManagementConfigProvider } from "../config";
import { EventImagesDialog } from "../components/EventImagesDialog";

const RULES = {
  minEdge: 1080,
  requireConfirmation: true,
  confirmationText: "I hold the rights to these images, and none is AI-generated.",
  notice: "High-resolution photos only.",
  blockAiLabelled: true,
};

const EVENT = { id: "e1", name: "Supper club", bannerUrl: "https://s/cover.jpg", gallery: [{ url: "https://s/second.jpg" }] };

function setup(extra: Record<string, unknown> = {}, event: Record<string, unknown> = EVENT) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (String(url).endsWith("/event-image-rules")) return new Response(JSON.stringify({ rules: null }));
    return new Response(JSON.stringify({ updatedEvents: [] }));
  }));
  const onSaved = vi.fn();
  render(
    <EventManagementConfigProvider
      value={{ apiBaseUrl: "http://api.test", authHeaders: () => ({}), stripeConnectUrl: () => "", navigate: () => {}, ...extra } as any}
    >
      <EventImagesDialog
        open
        onOpenChange={() => {}}
        communityTag="house"
        event={event as any}
        onSaved={onSaved}
        showToast={() => {}}
      />
    </EventManagementConfigProvider>,
  );
  return { calls, onSaved };
}

beforeEach(() => vi.unstubAllGlobals());

describe("EventImagesDialog", () => {
  it("saves the new order: the first photo becomes the cover, the rest the gallery", async () => {
    const { calls, onSaved } = setup();
    const save = await screen.findByRole("button", { name: "Save" });
    await waitFor(() => expect((save as HTMLButtonElement).disabled).toBe(false));
    expect(calls[0].url).toBe("http://api.test/api/communities/house/event-image-rules");
    fireEvent.click(screen.getByRole("button", { name: "swap first two" }));
    fireEvent.click(save);
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const put = calls.find((c) => c.init?.method === "PUT")!;
    expect(put.url).toBe("http://api.test/api/communities/house/events/e1");
    expect(JSON.parse(String(put.init!.body))).toEqual({ bannerUrl: "https://s/second.jpg", media: ["https://s/cover.jpg"] });
  });

  it("a same-origin host (apiBaseUrl \"\", the community app) gets the gallery and its rules", async () => {
    const { calls } = setup({ apiBaseUrl: "" });
    await waitFor(() => expect(calls.some((c) => c.url === "/api/communities/house/event-image-rules")).toBe(true));
    expect(screen.getByTestId("media").getAttribute("data-max")).toBe("8");
  });

  it("a host that says it has no upload route keeps the single cover", async () => {
    setup({ uploadEventImage: null });
    await screen.findByRole("button", { name: "Save" });
    expect(screen.getByTestId("media").getAttribute("data-max")).toBe("1");
  });

  it("uses the rules the host app passes, without asking the API", async () => {
    const { calls } = setup({ eventImageRules: RULES });
    const media = await screen.findByTestId("media");
    expect(media.getAttribute("data-notice")).toBe(RULES.notice);
    expect(media.getAttribute("data-tick")).toBe("yes");
    expect(calls.some((c) => c.url.endsWith("/event-image-rules"))).toBe(false);
  });

  it("frames square unless the host app sets the event image shape", async () => {
    setup();
    expect((await screen.findByTestId("media")).getAttribute("data-aspect")).toBe("1");
  });

  it("frames to the host app's event image shape (TEJÁ House: 4:5)", async () => {
    setup({ eventImageAspect: 4 / 5 });
    expect((await screen.findByTestId("media")).getAttribute("data-aspect")).toBe("0.8");
  });

  describe("the cover (docs/features/listing-covers.md)", () => {
    async function saveAndRead(calls: Array<{ url: string; init?: RequestInit }>, onSaved: () => void) {
      const save = await screen.findByRole("button", { name: "Save" });
      await waitFor(() => expect((save as HTMLButtonElement).disabled).toBe(false));
      fireEvent.click(save);
      await waitFor(() => expect(onSaved).toHaveBeenCalled());
      return JSON.parse(String(calls.find((c) => c.init?.method === "PUT")!.init!.body));
    }

    it("hands the manager a cover drawn from this event, starting from its stored choice", async () => {
      setup({}, { ...EVENT, coverStyle: "seal-brand" });
      const media = await screen.findByTestId("media");
      expect(media.getAttribute("data-cover-id")).toBe("e1");
      expect(media.getAttribute("data-cover-name")).toBe("Supper club");
      expect(media.getAttribute("data-style")).toBe("seal-brand");
    });

    it("choosing a made cover saves it with the photos, which all stay", async () => {
      const { calls, onSaved } = setup();
      fireEvent.click(await screen.findByRole("button", { name: "use a made cover" }));
      expect(await saveAndRead(calls, onSaved)).toEqual({
        bannerUrl: "https://s/cover.jpg", media: ["https://s/second.jpg"], coverStyle: "masthead-deep",
      });
    });

    it("going back to the first photo clears a stored choice", async () => {
      const { calls, onSaved } = setup({}, { ...EVENT, coverStyle: "seal-brand" });
      fireEvent.click(await screen.findByRole("button", { name: "use the first photo" }));
      expect((await saveAndRead(calls, onSaved)).coverStyle).toBeNull();
    });

    it("an unchanged choice is not sent, so an app that never sends it cannot clear it", async () => {
      const { calls, onSaved } = setup({}, { ...EVENT, coverStyle: "seal-brand" });
      fireEvent.click(await screen.findByRole("button", { name: "swap first two" }));
      expect(await saveAndRead(calls, onSaved)).not.toHaveProperty("coverStyle");
    });
  });
});

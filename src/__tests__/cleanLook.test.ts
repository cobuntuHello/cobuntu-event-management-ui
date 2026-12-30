import { describe, it, expect } from "vitest";
import { CLEAN_LOOK_CSS } from "../create-wizard/cleanLook";
import { lightLook } from "@cobuntu/management-ui-shared";

/*
 * The event wizard's clean look is a stylesheet, so what is worth pinning is
 * what it must never contain: a colour of our own (the wizard is white label), and
 * anything that moves like the old playful chrome. The positive rules are
 * covered by looking at it, not by matching strings.
 */
/** The sheet as a light community reads it (ENG-006: its colours are names now, with these as the fallbacks). */
const LIGHT = lightLook(CLEAN_LOOK_CSS);

describe("event wizard clean look", () => {
  it("scopes every rule to .cw2-clean so products and courses keep their chrome", () => {
    const css = CLEAN_LOOK_CSS.replace(/\/\*[\s\S]*?\*\//g, "");
    const preludes = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim());
    // @media / @keyframes preludes and the keyframe steps inside them are not rules of their own.
    const rules = preludes.filter((p) => !p.startsWith("@") && !/^(from|to|\d+%)$/.test(p));
    expect(rules.length).toBeGreaterThan(20);
    expect(rules.filter((p) => !p.split(",").every((sel) => sel.trim().startsWith(".cw2-clean")))).toEqual([]);
  });

  it("[ENG-007] main buttons, switches, progress and picks wear the community's colour, by name, and are ink where no one sets it", () => {
    for (const name of ["--mg-fill", "--mg-on-fill", "--mg-accent", "--mg-on-accent", "--mg-edge"]) expect(CLEAN_LOOK_CSS).toContain(`var(${name},`);
    expect(CLEAN_LOOK_CSS).toMatch(/\[role=progressbar\]>div\{background:var\(--mg-accent,/);
    expect(CLEAN_LOOK_CSS).toMatch(/\.cw2-tog\[data-on=true\]\{background:var\(--mg-accent,/);
    expect(LIGHT).toContain("--primary-btn-bg:#18181b");
    // Never the brand variables themselves: this sheet sets them, and reading them here would be a loop.
    expect(CLEAN_LOOK_CSS).not.toMatch(/var\(--brand/);
    expect(LIGHT).toContain("--brand-color:#18181b");
    expect(CLEAN_LOOK_CSS).not.toMatch(/#cc8450|#ce8147|#2563eb/i);
  });

  it("turns the form rows' tinted discs into neutral wells and the date block into a grey panel that does not swing", () => {
    for (const tint of ["green", "amber", "purple", "indigo", "emerald"]) expect(CLEAN_LOOK_CSS).toContain(`.rounded-full.bg-${tint}-100`);
    // A raised white card like the other cards, and its buttons raised like the clickable cards (not a flat grey fill).
    expect(LIGHT).toMatch(/\.cw2-datepanel\{background:linear-gradient\(180deg,#fff 0%,#fafafa 100%\)!important/);
    expect(LIGHT).toMatch(/\.cw2-datepanel \[class\*="bg-zinc-50"\]\{background:linear-gradient/);
    expect(CLEAN_LOOK_CSS).toContain(".cw2-cal-page{animation:none!important");
  });

  it("styles the event name as a boxed field that outranks the generic input rule, and drops the title badge", () => {
    expect(LIGHT).toContain("input.cw2-name.cw2-name.cw2-name.cw2-name.cw2-name.cw2-name{border:1px solid rgba(24,24,27,.16)!important");
    expect(LIGHT).toContain("input.cw2-name.cw2-name.cw2-name.cw2-name.cw2-name.cw2-name:focus{border-color:#18181b!important");
    expect(CLEAN_LOOK_CSS).toContain(".cw2-clean .cw2 .cw2-badge{display:none!important}");
  });

  it("stops the playful motion: no bounce, tilt or twinkle", () => {
    expect(CLEAN_LOOK_CSS).not.toMatch(/cubic-bezier\(\.3,1\.[0-9]/);
    expect(CLEAN_LOOK_CSS).not.toMatch(/rotate\(-?[1-9]/);
    expect(CLEAN_LOOK_CSS).toContain(".cw2-new{display:none!important}");
  });
  it("styles the date, time and timezone pickers as raised popovers that become bottom sheets on a phone (T-532)", () => {
    expect(CLEAN_LOOK_CSS).toContain(".cw2-clean .cw2-pop{");
    expect(CLEAN_LOOK_CSS).toContain(".cw2-clean .cw2-raised{");
    expect(CLEAN_LOOK_CSS).toMatch(/@media \(max-width:639px\)\{[\s\S]*\.cw2-sheet\{[^}]*border-radius:22px 22px 0 0/);
    expect(CLEAN_LOOK_CSS).toContain(":has(>.cw2-sheet)");
    // Neutral only: a picker never reads the community's brand.
    expect(CLEAN_LOOK_CSS.slice(CLEAN_LOOK_CSS.indexOf("T-532"))).not.toMatch(/var\(--brand/);
  });

  it("its generic input style skips bare fields (the ticket's name box and the stub's big price draw their own)", () => {
    // 19 Dec: this rule's !important border reached the ticket editor's bare
    // name and price inputs: a box inside the name's box, a circled price.
    const generic = /\.cw2-clean \.cw2-(shell|window) input:not\(\[type=checkbox\]\):not\(\[type=radio\]\):not\(\[role=switch\]\):not\(\[type=range\]\)/g;
    const hits = [...CLEAN_LOOK_CSS.matchAll(generic)];
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) expect(CLEAN_LOOK_CSS.slice(h.index! + h[0].length).startsWith(":not(.cw2-bare)")).toBe(true);
  });
});

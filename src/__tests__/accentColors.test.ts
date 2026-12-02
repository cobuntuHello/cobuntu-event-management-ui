import { describe, it, expect } from "vitest";
import {
  accentColors,
  accentCssVars,
  accentScopeCss,
  accentTextOn,
  contrastRatio,
  parseHexColor,
  readableOn,
  ACCENT_PORTAL_SELECTOR,
  INK_DARK,
  INK_LIGHT,
} from "../shared/accentColors";

/**
 * The community's colour as the create wizard's accent (TJ-090). The rules:
 *   - text/icons ON the accent: near-black or white, whichever passes 4.5:1,
 *     else the better of the two;
 *   - accent-coloured text on the white panel: the accent when it reaches
 *     4.5:1, else a darkened shade of it that does (also on its pale wash).
 */

/** The pale tint accent text sits on (selected card bubble): 16% accent over white. */
function wash(hex: string) {
  const rgb = parseHexColor(hex)!;
  return "#" + rgb.map((c) => Math.round(c * 0.16 + 255 * 0.84).toString(16).padStart(2, "0")).join("");
}

function expectReadableText(text: string, accent: string) {
  expect(contrastRatio(text, "#ffffff")).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(text, wash(accent))).toBeGreaterThanOrEqual(4.5);
}

describe("accentColors", () => {
  it("TEJÁ House's wine (#6E1A2B, from production): white on it, and the wine itself as text", () => {
    const c = accentColors("#6E1A2B")!;
    expect(c).toEqual({ accent: "#6e1a2b", onAccent: INK_LIGHT, accentText: "#6e1a2b" });
    expect(contrastRatio(c.onAccent, c.accent)).toBeGreaterThanOrEqual(4.5);
    expectReadableText(c.accentText, c.accent);
  });

  it("a very light pastel yellow: near-black on it, and a darkened yellow as text", () => {
    const c = accentColors("#FFF3B0")!;
    expect(c.onAccent).toBe(INK_DARK);
    expect(contrastRatio(c.onAccent, c.accent)).toBeGreaterThanOrEqual(4.5);
    // White on it would be unreadable, which is the whole point.
    expect(contrastRatio(INK_LIGHT, c.accent)).toBeLessThan(1.5);
    expect(c.accentText).not.toBe(c.accent);
    expectReadableText(c.accentText, c.accent);
    // Still a yellow, only darker: the channels keep their order and ratio.
    const [r, g, b] = parseHexColor(c.accentText)!;
    expect(r).toBeGreaterThanOrEqual(g);
    expect(g).toBeGreaterThan(b);
    expect(r / 255).toBeLessThan(1);
  });

  it("a mid colour (Cobuntu copper #cc8450): white fails 4.5:1 on it, so near-black; text is darkened", () => {
    expect(contrastRatio(INK_LIGHT, "#cc8450")).toBeLessThan(4.5);
    const c = accentColors("#cc8450")!;
    expect(c.onAccent).toBe(INK_DARK);
    expect(contrastRatio(c.onAccent, c.accent)).toBeGreaterThanOrEqual(4.5);
    expect(c.accentText).not.toBe("#cc8450");
    expectReadableText(c.accentText, c.accent);
  });

  it("a mid blue that passes with white keeps white and is its own text colour", () => {
    const c = accentColors("#1d4ed8")!;
    expect(c.onAccent).toBe(INK_LIGHT);
    expect(c.accentText).toBe("#1d4ed8");
  });

  it("black: white on it, and black itself as text", () => {
    expect(accentColors("#000000")).toEqual({ accent: "#000000", onAccent: INK_LIGHT, accentText: "#000000" });
  });

  it("white as the accent: near-black on it, and a grey that reads on white as text", () => {
    const c = accentColors("#fff")!;
    expect(c.accent).toBe("#ffffff");
    expect(c.onAccent).toBe(INK_DARK);
    expectReadableText(c.accentText, c.accent);
  });

  it("picks the lightest passing shade, not just any dark one", () => {
    const text = accentTextOn("#FFF3B0")!;
    expect(contrastRatio(text, "#ffffff")).toBeLessThan(5.2);
  });

  it("accepts #rgb, any case and surrounding space", () => {
    expect(accentColors(" #6e1a2b ")?.accent).toBe("#6e1a2b");
    expect(accentColors("#ABC")?.accent).toBe("#aabbcc");
  });

  it("returns null for anything that is not a plain hex colour", () => {
    for (const v of [null, undefined, "", "red", "#12345", "#1234567", "rgb(1,2,3)", "linear-gradient(red, blue)"]) {
      expect(accentColors(v as string)).toBeNull();
      expect(readableOn(v as string)).toBeNull();
      expect(accentTextOn(v as string)).toBeNull();
    }
  });

  it("the on-accent ink always has the higher contrast of the two", () => {
    for (const hex of ["#ffeb3b", "#e91e63", "#4caf50", "#9c27b0", "#00bcd4", "#795548", "#607d8b", "#ff9800", "#777777", "#808080"]) {
      const on = readableOn(hex)!;
      const other = on === INK_DARK ? INK_LIGHT : INK_DARK;
      expect(contrastRatio(on, hex)).toBeGreaterThanOrEqual(contrastRatio(other, hex));
      expectReadableText(accentTextOn(hex)!, hex);
    }
  });
});

describe("accentCssVars / accentScopeCss", () => {
  it("gives the three variables for a usable colour", () => {
    expect(accentCssVars("#6E1A2B")).toEqual({ "--brand-color": "#6e1a2b", "--brand-on": "#ffffff", "--brand-text": "#6e1a2b" });
  });

  it("gives nothing for a missing or unusable colour, so the host keeps its default look", () => {
    expect(accentCssVars(null)).toEqual({});
    expect(accentCssVars("tomato")).toEqual({});
    expect(accentScopeCss(undefined)).toBe("");
  });

  it("scopes the variables to the portalled wizard windows", () => {
    expect(accentScopeCss("#6E1A2B")).toBe(
      `${ACCENT_PORTAL_SELECTOR}{--brand-color:#6e1a2b;--brand-on:#ffffff;--brand-text:#6e1a2b}`,
    );
  });

  it("never writes community input into the stylesheet as-is", () => {
    expect(accentScopeCss("#fff}body{display:none")).toBe("");
    expect(accentScopeCss("#fff;--x:1")).toBe("");
  });
});

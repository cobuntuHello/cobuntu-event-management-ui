/**
 * A community's own colour as the create wizard's accent, with text that stays
 * readable on and around it.
 *
 * ── Why this exists ────────────────────────────────────────────────────────
 *
 * The v2 create wizard has ONE accent (`--brand-color`): the progress bar, the
 * step badge, the icon tiles, selected cards, focus rings. In the admin that
 * accent was Cobuntu copper for every community, and its text and glyphs were
 * fixed: white on the accent, a darkened accent for "Step 1 of 4" and the
 * other small highlight text. Fixed white is fine on copper or a dark wine,
 * and unreadable on a pastel yellow. So when the accent becomes the
 * community's colour, the two foregrounds have to be derived from it:
 *
 *   --brand-on    text and icons drawn ON an accent fill (the step badge's
 *                 glyph, the progress knob, check marks). Near-black or white,
 *                 whichever reads better against the accent (WCAG contrast;
 *                 with near-black #18181b at most one of the two can pass
 *                 4.5:1, so "the higher one" is "the one that passes, else
 *                 the better one").
 *   --brand-text  accent-coloured text on the white panel. The accent itself
 *                 when it reaches 4.5:1, otherwise the lightest darker shade
 *                 of it that does. Checked against white AND against the
 *                 accent's own pale tint (the selected-card wash, up to 16%),
 *                 because that is where most of this text actually sits.
 *
 * Every component that reads these falls back to what it drew before
 * (`var(--brand-on, #fff)`, `var(--brand-text, <darkened accent>)`), so a host
 * that sets neither renders exactly as it did. A host that has the
 * community's colour passes it through `accentCssVars` and gets all three.
 *
 * Only plain hex colours are accepted (#rgb / #rrggbb, what the Branding page
 * stores). Anything else returns null / {} / "", and the host keeps its
 * default look. The output is always a normalised `#rrggbb`, so it is safe to
 * write into a <style> element even though the colour is community input.
 */

/** Dark ink for text on a light accent: the wizard's own zinc-900. */
export const INK_DARK = "#18181b";
/** Light ink for text on a dark accent. */
export const INK_LIGHT = "#ffffff";
/** WCAG AA for normal-size text. Every piece of accent text here is small. */
export const MIN_TEXT_CONTRAST = 4.5;
/**
 * The strongest pale tint of the accent that accent-coloured text sits on
 * (a selected card's icon bubble is accent 16% over white).
 */
const DARKEST_WASH = 0.16;

type Rgb = readonly [number, number, number];

/** `#rgb` / `#rrggbb` (any case, surrounding space ignored) to 0..255 channels. */
export function parseHexColor(value: string | null | undefined): Rgb | null {
  if (typeof value !== "string") return null;
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!m) return null;
  const hex = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;
}

function toHex(rgb: Rgb): string {
  return "#" + rgb.map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, "0")).join("");
}

/** WCAG 2.x relative luminance, 0 (black) to 1 (white). */
export function relativeLuminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two hex colours: 1 (same) to 21 (black on white). NaN when either is not a hex colour. */
export function contrastRatio(a: string, b: string): number {
  const ra = parseHexColor(a);
  const rb = parseHexColor(b);
  if (!ra || !rb) return NaN;
  const la = relativeLuminance(ra);
  const lb = relativeLuminance(rb);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** `amount` (0..1) of `a` over the rest `b`, per sRGB channel: what CSS color-mix(in srgb) does. */
function mix(a: Rgb, b: Rgb, amount: number): Rgb {
  return [0, 1, 2].map((i) => a[i] * amount + b[i] * (1 - amount)) as unknown as Rgb;
}

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

/** Near-black or white, whichever has the higher contrast against `accent`. */
export function readableOn(accent: string): string | null {
  const rgb = parseHexColor(accent);
  if (!rgb) return null;
  const hex = toHex(rgb);
  return contrastRatio(INK_DARK, hex) >= contrastRatio(INK_LIGHT, hex) ? INK_DARK : INK_LIGHT;
}

/**
 * The accent as text on the white panel: itself when it reaches 4.5:1, else
 * the lightest shade of it (mixed toward black) that does, against white and
 * against the accent's own pale wash.
 */
export function accentTextOn(accent: string): string | null {
  const rgb = parseHexColor(accent);
  if (!rgb) return null;
  const wash = toHex(mix(rgb, WHITE, DARKEST_WASH));
  const reads = (c: string) =>
    contrastRatio(c, "#ffffff") >= MIN_TEXT_CONTRAST && contrastRatio(c, wash) >= MIN_TEXT_CONTRAST;
  const own = toHex(rgb);
  if (reads(own)) return own;
  // Luminance only falls as black is mixed in, so the lightest passing shade
  // is a binary search on the amount of black.
  let lo = 0; // fails
  let hi = 1; // pure black: passes against any light surface
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (reads(toHex(mix(rgb, BLACK, 1 - mid)))) hi = mid;
    else lo = mid;
  }
  // Rounding to whole channels can land a hair under the line; step darker until it reads.
  let out = toHex(mix(rgb, BLACK, 1 - hi));
  for (let k = 1; !reads(out) && k <= 20; k++) out = toHex(mix(rgb, BLACK, 1 - Math.min(1, hi + k * 0.01)));
  return out;
}

export interface AccentColors {
  /** The colour itself, normalised to `#rrggbb`. */
  accent: string;
  /** Text and icons ON an accent fill. */
  onAccent: string;
  /** Accent-coloured text on the white panel. */
  accentText: string;
}

/** All three, or null when `color` is not a plain hex colour. */
export function accentColors(color: string | null | undefined): AccentColors | null {
  const rgb = parseHexColor(color);
  if (!rgb) return null;
  const accent = toHex(rgb);
  return { accent, onAccent: readableOn(accent)!, accentText: accentTextOn(accent)! };
}

/**
 * The CSS variables for a wrapper's `style`: `--brand-color`, `--brand-on`,
 * `--brand-text`. Empty when `color` is not usable, so spreading it leaves the
 * host's own defaults in place.
 */
export function accentCssVars(color: string | null | undefined): Record<string, string> {
  const c = accentColors(color);
  if (!c) return {};
  return { "--brand-color": c.accent, "--brand-on": c.onAccent, "--brand-text": c.accentText };
}

/**
 * The wizard's windows that a host portals to <body> (`portal="body"`): the
 * v2 dialogs, the playful modal shell and the wizard-look dropdown list. A
 * wrapper's inline variables do not reach them, so they get a rule of their own.
 */
export const ACCENT_PORTAL_SELECTOR = ".cw2-window, .cw2-shell, [role=listbox][data-variant=wizard]";

/**
 * The same variables as a CSS rule for the portalled windows. Render it in a
 * <style> next to the wizard; it applies only while that element is mounted.
 * Empty when `color` is not usable.
 */
export function accentScopeCss(color: string | null | undefined, selector: string = ACCENT_PORTAL_SELECTOR): string {
  const c = accentColors(color);
  if (!c) return "";
  return `${selector}{--brand-color:${c.accent};--brand-on:${c.onAccent};--brand-text:${c.accentText}}`;
}

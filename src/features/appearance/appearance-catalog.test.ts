import { describe, expect, it } from "vitest";
import { DENSITIES, FONT_OPTIONS, FONT_SIZES, getTheme, RETIRED_THEMES, THEMES } from "./appearance-catalog";

function luminance(hex: string) {
  const rgb = hex.replace("#", "").match(/../g)!.map((channel) => parseInt(channel, 16) / 255);
  const linear = rgb.map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}

function contrast(a: string, b: string) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

/** How much colour a value holds, in OKLCH. Grey is 0. */
function chroma(hex: string) {
  const [r, g, b] = hex.replace("#", "").match(/../g)!.map((channel) => parseInt(channel, 16) / 255)
    .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return Math.hypot(1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s);
}

const requiredTokens = [
  "--bg", "--surface", "--surface-raised", "--surface-soft", "--text", "--text-muted",
  "--accent", "--accent-text", "--accent-hover", "--on-accent", "--positive", "--negative",
  "--on-negative", "--warning", "--warning-surface", "--border-subtle", "--border-strong", "--control-border",
  "--focus", "--danger-surface", "--success-surface", "--ledger-surface", "--ledger-text",
  "--ledger-muted", "--scrim", "--shadow-selection", "--shadow-sheet",
].sort();

describe("appearance catalog", () => {
  it("offers 10 complete, uniquely identified palettes, balanced between light and dark", () => {
    expect(THEMES).toHaveLength(10);
    expect(new Set(THEMES.map((theme) => theme.id)).size).toBe(10);
    expect(THEMES.filter((theme) => theme.mode === "light")).toHaveLength(5);
    expect(THEMES.filter((theme) => theme.mode === "dark")).toHaveLength(5);
    for (const theme of THEMES) expect(Object.keys(theme.tokens).sort(), theme.id).toEqual(requiredTokens);
  });

  for (const theme of THEMES) {
    it(`${theme.label} keeps working text, actions and money states readable`, () => {
      const t = theme.tokens;
      const readable = (foreground: string, background: string) => {
        expect(contrast(t[foreground], t[background]), `${theme.id}: ${foreground} on ${background}`).toBeGreaterThanOrEqual(4.5);
      };
      for (const surface of ["--bg", "--surface", "--surface-raised", "--surface-soft"]) {
        for (const foreground of ["--text", "--text-muted", "--accent-text", "--positive", "--negative"]) readable(foreground, surface);
        for (const indicator of ["--control-border", "--focus", "--accent-text"]) {
          expect(contrast(t[indicator], t[surface]), `${theme.id}: ${indicator} on ${surface}`).toBeGreaterThanOrEqual(3);
        }
      }
      expect(contrast(t["--control-border"], t["--surface-soft"]), theme.id).toBeLessThan(3.4);
      readable("--ledger-text", "--ledger-surface");
      readable("--ledger-muted", "--ledger-surface");
      readable("--on-accent", "--accent");
      readable("--on-accent", "--accent-hover");
      readable("--on-negative", "--negative");
      readable("--positive", "--success-surface");
      readable("--negative", "--danger-surface");
      readable("--warning", "--warning-surface");
      // Money states always retain a green/red semantic independent of theme accent.
      expect(t["--positive"]).not.toBe(t["--accent"]);
      expect(t["--negative"]).not.toBe(t["--accent"]);
    });
  }

  it("keeps every palette calm: nearly neutral surfaces and text, and no pure white page", () => {
    for (const { id, tokens } of THEMES) {
      for (const token of ["--bg", "--surface", "--surface-soft", "--text", "--text-muted"]) {
        expect(chroma(tokens[token]), `${id}: ${token}`).toBeLessThan(0.025);
      }
      expect(tokens["--bg"], id).not.toBe("#ffffff");
      // An accent too close to the page is lost on it; one too far from it glares.
      expect(contrast(tokens["--accent"], tokens["--bg"]), id).toBeGreaterThan(2);
      expect(contrast(tokens["--accent"], tokens["--bg"]), id).toBeLessThan(9.5);
    }
  });

  it("replaces every retired palette with an offered one in the same mode", () => {
    const wasDark = ["rose-night", "gruvbox-night", "ink", "mocha", "deep-sea", "ember", "blue-hour"];
    expect(Object.keys(RETIRED_THEMES)).toHaveLength(14);
    for (const [retired, next] of Object.entries(RETIRED_THEMES)) {
      expect(THEMES.some((theme) => theme.id === retired), retired).toBe(false);
      expect(THEMES.find((theme) => theme.id === next)?.mode, retired).toBe(wasDark.includes(retired) ? "dark" : "light");
    }
  });

  it("resolves system appearance and safely falls back for stale or unknown theme ids", () => {
    expect(getTheme("system").id).toBe("ev-hesap-light");
    expect(getTheme("system", true).id).toBe("ev-hesap-dark");
    expect(getTheme("not-a-theme").id).toBe("ev-hesap-light");
    expect(getTheme("nord-night", false).id).toBe("nord-night");
  });

  it("keeps independent appearance controls available without downloading font libraries", () => {
    expect(FONT_OPTIONS[0].id).toBe("mada");
    expect(new Set(FONT_OPTIONS.map((font) => font.id)).size).toBe(FONT_OPTIONS.length);
    expect(FONT_OPTIONS.every((font) => font.family && !font.url)).toBe(true);
    expect(FONT_SIZES.map((size) => size.id)).toEqual(["small", "default", "large"]);
    expect(DENSITIES.map((density) => density.id)).toEqual(["comfortable", "standard", "compact"]);
  });
});

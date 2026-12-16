import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Parses the token blocks out of sonovision.css and checks WCAG 2.x contrast.
 * AAA = 7:1 for normal text; 3:1 for non-text indicators (focus ring, borders).
 */
const css = readFileSync(path.resolve(__dirname, "../../src/app/sonovision.css"), "utf8");

function block(selector: string): Record<string, string> {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = css.match(new RegExp(`(?:^|\\n)\\s*${esc}\\s*\\{([^}]*)\\}`));
  if (!m) throw new Error(`token block not found: ${selector}`);
  return Object.fromEntries([...m[1].matchAll(/--([\w-]+):\s*([^;]+);/g)].map((x) => [x[1], x[2].trim()]));
}

const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// Light = :root base; HC palettes inherit anything they don't override.
const light = block(":root,\n:root[data-theme=\"light\"]");
const palettes: Record<string, Record<string, string>> = {
  light,
  dark: block(':root[data-theme="dark"]'),
  "system-dark (media)": (() => {
    const m = css.match(/@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme\]\) \{([^}]*)\}/)!;
    return Object.fromEntries([...m[1].matchAll(/--([\w-]+):\s*([^;]+);/g)].map((x) => [x[1], x[2].trim()]));
  })(),
  "high-contrast light": { ...light, ...block(':root[data-contrast="more"]') },
  "high-contrast dark": block(':root[data-contrast="more"][data-theme="dark"]'),
};

const surfaces = ["bg", "bg-elev", "bg-sunk"] as const;

describe.each(Object.entries(palettes))("%s palette", (_name, p) => {
  it.each(surfaces)("body text on %s is AAA (>= 7:1)", (s) => {
    expect(ratio(p.text, p[s])).toBeGreaterThanOrEqual(7);
  });
  it.each(surfaces)("muted text on %s is AAA (>= 7:1)", (s) => {
    expect(ratio(p["text-muted"], p[s])).toBeGreaterThanOrEqual(7);
  });
  it.each(surfaces)("accent text/links on %s is AAA (>= 7:1)", (s) => {
    expect(ratio(p.accent, p[s])).toBeGreaterThanOrEqual(7);
  });
  it("accent-filled buttons: label contrast is AAA", () => {
    expect(ratio(p["on-accent"], p["accent-bg"])).toBeGreaterThanOrEqual(7);
  });
  it("selected tree row text is AAA on the active background", () => {
    expect(ratio(p.text, p["active-bg"])).toBeGreaterThanOrEqual(7);
    expect(ratio(p["text-muted"], p["active-bg"])).toBeGreaterThanOrEqual(7);
    expect(ratio(p.accent, p["active-bg"])).toBeGreaterThanOrEqual(4.5); // chevron glyph only
  });
  it("error and success colors are AAA on the page and cards", () => {
    for (const s of ["bg", "bg-elev"] as const) {
      expect(ratio(p.danger, p[s])).toBeGreaterThanOrEqual(7);
      expect(ratio(p.success, p[s])).toBeGreaterThanOrEqual(7);
    }
  });
  it("focus ring and control borders meet 3:1 against the page (WCAG 1.4.11)", () => {
    expect(ratio(p.focus, p.bg)).toBeGreaterThanOrEqual(3);
    expect(ratio(p.focus, p["bg-elev"])).toBeGreaterThanOrEqual(3);
    expect(ratio(p["border-strong"], p["bg-elev"])).toBeGreaterThanOrEqual(3);
  });
});

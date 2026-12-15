import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { gotoReady, ready, FAKE_AUDIO, fixture, openSample } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(FAKE_AUDIO);
  await gotoReady(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

const axe = (page: Page) =>
  new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();

async function setMode(page: Page, theme: "light" | "dark", hc: boolean) {
  await page.getByLabel("Theme").selectOption(theme);
  const sw = page.getByRole("switch", { name: "High contrast" });
  if ((await sw.getAttribute("aria-checked")) !== String(hc)) await sw.click();
}

const MODES: [string, "light" | "dark", boolean][] = [
  ["light", "light", false],
  ["dark", "dark", false],
  ["high-contrast light", "light", true],
  ["high-contrast dark", "dark", true],
];

test.describe("axe-core scans", () => {
  for (const [name, theme, hc] of MODES) {
    test(`landing + viewer have no violations (${name})`, async ({ page }) => {
      await setMode(page, theme, hc);
      expect((await axe(page)).violations).toEqual([]);
      await openSample(page, /CS Binary Search Tree/);
      await page.keyboard.press("Tab");
      await page.keyboard.press("ArrowRight");
      expect((await axe(page)).violations).toEqual([]);
    });
  }

  test("ready-to-analyze, error and dialog states have no violations", async ({ page }) => {
    await page.getByTestId("file-input").setInputFiles(fixture("diagram.png"));
    await expect(page.getByRole("heading", { name: "Ready to analyze" })).toBeVisible();
    expect((await axe(page)).violations).toEqual([]);

    await page.route("**/api/analyze", (r) => r.fulfill({ json: { fallback: true, fallbackReason: "gemini_error", tree: null } }));
    await page.getByRole("button", { name: "Make it accessible" }).click();
    await expect(page.getByTestId("error-card")).toBeVisible();
    expect((await axe(page)).violations).toEqual([]);

    await page.keyboard.press("?");
    await expect(page.getByRole("dialog")).toBeVisible();
    // With a modal open the page behind it is inert, so "has an h1" is judged on the dialog alone.
    expect((await new AxeBuilder({ page }).disableRules(["page-has-heading-one"]).analyze()).violations).toEqual([]);
  });
});

test.describe("themes", () => {
  test("theme + contrast apply, persist across reload and are set before hydration (no flash)", async ({ page }) => {
    await setMode(page, "dark", true);
    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-theme", "dark");
    await expect(html).toHaveAttribute("data-contrast", "more");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(0, 0, 0)");

    await page.goto("/", { waitUntil: "domcontentloaded" });
    const early = await page.evaluate(() => [document.documentElement.dataset.theme, document.documentElement.dataset.contrast]);
    expect(early).toEqual(["dark", "more"]);
    await expect(page.getByLabel("Theme")).toHaveValue("dark");
    await expect(page.getByRole("switch", { name: "High contrast" })).toHaveAttribute("aria-checked", "true");
  });

  test("follows the OS color scheme by default and the OS high-contrast request", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(10, 14, 23)");
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(250, 246, 238)");

    await page.evaluate(() => localStorage.clear());
    await page.emulateMedia({ contrast: "more", colorScheme: "light" });
    await page.reload();
    await ready(page);
    await expect(page.getByRole("switch", { name: "High contrast" })).toHaveAttribute("aria-checked", "true");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  });

  for (const [name, theme, hc] of MODES) {
    test(`measured text contrast is AAA in the browser (${name})`, async ({ page }) => {
      await setMode(page, theme, hc);
      await openSample(page, /CS Binary Search Tree/);
      const ratios = await page.evaluate(() => {
        const parse = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
        const lum = ([r, g, b]: number[]) => {
          const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
        };
        const bgOf = (el: Element | null): number[] => {
          while (el) {
            const c = parse(getComputedStyle(el).backgroundColor);
            if (c.length >= 3 && (c[3] ?? 1) > 0.95) return c;
            el = el.parentElement;
          }
          return [255, 255, 255];
        };
        const ratio = (el: Element) => {
          const a = lum(parse(getComputedStyle(el).color));
          const b = lum(bgOf(el));
          return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        };
        const sel = [".sv-summary", ".sv-hint", ".sv-eyebrow", ".sv-btn-primary", ".sv-panel-title", ".sv-detail .sv-node-desc", ".sv-node-label", ".sv-success", ".sv-footer p"];
        return Object.fromEntries(sel.map((s) => [s, ratio(document.querySelector(s)!)]));
      });
      for (const [sel, r] of Object.entries(ratios)) expect(r, `${sel} = ${r.toFixed(2)}`).toBeGreaterThanOrEqual(7);
    });
  }

  test("high contrast makes borders thicker", async ({ page }) => {
    await setMode(page, "light", true);
    await expect(page.getByRole("button", { name: /Shortcuts/ })).toHaveCSS("border-top-width", "3px");
  });
});

test.describe("reduced motion", () => {
  test("animations and transitions are disabled", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByTestId("file-input").setInputFiles(fixture("diagram.png"));
    await page.route("**/api/analyze", () => new Promise(() => {}));
    await page.getByRole("button", { name: "Make it accessible" }).click();
    const icon = page.locator(".sv-pulse");
    await expect(icon).toBeVisible();
    await expect(icon).toHaveCSS("animation-name", "none");
    const dur = await page.getByRole("button", { name: "Cancel" }).evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration));
    expect(dur).toBeLessThan(0.01);
  });
  test("the loading pulse does animate when motion is allowed", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.getByTestId("file-input").setInputFiles(fixture("diagram.png"));
    await page.route("**/api/analyze", () => new Promise(() => {}));
    await page.getByRole("button", { name: "Make it accessible" }).click();
    await expect(page.locator(".sv-pulse")).not.toHaveCSS("animation-name", "none");
  });
});

test.describe("keyboard shortcut help", () => {
  test("opens with ?, traps focus, closes with Esc and restores focus", async ({ page }) => {
    const trigger = page.getByRole("button", { name: /Shortcuts/ });
    await trigger.focus();
    await page.keyboard.press("?");
    const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(dialog).toBeVisible();
    await expect(page.getByRole("button", { name: "Close" })).toBeFocused();
    await expect(dialog.getByRole("table")).toHaveCount(3);
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      expect(await page.evaluate(() => !!document.activeElement?.closest("dialog"))).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("opens from the button, closes with Close, lists the documented keys", async ({ page }) => {
    await page.getByRole("button", { name: /Shortcuts/ }).click();
    const dialog = page.getByRole("dialog");
    for (const k of ["Enter", "Space", "Esc", "Home", "End"]) await expect(dialog.locator("kbd", { hasText: new RegExp(`^${k}$`) }).first()).toBeVisible();
    await page.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
  });

  test("? is ignored while typing in a field", async ({ page }) => {
    await page.getByTestId("file-input").setInputFiles(fixture("one-page.pdf"));
    await page.getByLabel("Theme").focus();
    await page.keyboard.press("?");
    await expect(page.getByRole("dialog")).toBeHidden();
  });
});

test.describe("landmarks, focus order, semantics", () => {
  test("skip link is the first tab stop and jumps to main", async ({ page }) => {
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to main content" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(page.locator("main")).toBeFocused();
  });

  test("has banner, main, contentinfo, a labelled nav, one h1, lang=en", async ({ page }) => {
    await expect(page.getByRole("banner")).toHaveCount(1);
    await expect(page.getByRole("main")).toHaveCount(1);
    await expect(page.getByRole("contentinfo")).toHaveCount(1);
    await expect(page.getByRole("navigation", { name: "Display and help" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page).toHaveTitle(/SonoVision/);
  });

  test("file picker is a real labelled input reachable by keyboard", async ({ page }) => {
    const input = page.getByLabel(/Drop a PDF or image here/);
    await expect(input).toHaveAttribute("type", "file");
    await expect(input).toHaveAttribute("accept", /application\/pdf/);
    // skip link, theme select, high-contrast switch, shortcuts button, then the file input
    for (let i = 0; i < 5; i++) await page.keyboard.press("Tab");
    await expect(input).toBeFocused();
    await expect(page.locator(".sv-drop")).toHaveCSS("outline-style", "solid");
  });

  test("sample cards are keyboard-activatable buttons", async ({ page }) => {
    const b = page.getByRole("button", { name: /Series LED Circuit/ });
    await b.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("tree")).toBeVisible();
    await expect(page.locator("#sv-viewer-h")).toBeFocused();
  });

  test("interactive controls are at least 44px tall (touch target size)", async ({ page }) => {
    await openSample(page, /CS Binary Search Tree/);
    // (the Next.js dev-tools badge is injected by `next dev` and is not part of this app)
    const small = await page.locator("button:visible:not([data-nextjs-dev-tools-button]), select:visible, input[type=range]:visible").evaluateAll((els) =>
      els.map((e) => ({ n: (e.textContent || e.getAttribute("aria-label") || e.id).trim().slice(0, 30), h: e.getBoundingClientRect().height, w: e.getBoundingClientRect().width })).filter((x) => x.h < 43.5 || x.w < 43.5),
    );
    expect(small).toEqual([]);
  });
});

test.describe("responsive layout", () => {
  for (const [name, w, h] of [["phone", 390, 844], ["small phone", 320, 640], ["tablet", 768, 1024]] as const) {
    test(`no horizontal scroll on ${name} (${w}px) — landing and workspace`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(await overflow()).toBeLessThanOrEqual(0);
      await openSample(page, /CS Binary Search Tree/);
      expect(await overflow()).toBeLessThanOrEqual(0);
      await page.keyboard.press("Tab");
      await page.keyboard.press("ArrowRight");
      expect(await overflow()).toBeLessThanOrEqual(0);
    });
  }

  test("desktop shows document and accessible view side by side; mobile stacks them", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openSample(page, /CS Binary Search Tree/);
    const doc = (await page.locator(".sv-doc").boundingBox())!;
    const view = (await page.locator(".sv-viewer").boundingBox())!;
    expect(doc.x + doc.width).toBeLessThanOrEqual(view.x + 1);
    expect(Math.abs(doc.y - view.y)).toBeLessThan(4);

    await page.setViewportSize({ width: 600, height: 900 });
    const d2 = (await page.locator(".sv-doc").boundingBox())!;
    const v2 = (await page.locator(".sv-viewer").boundingBox())!;
    expect(v2.y).toBeGreaterThanOrEqual(d2.y + d2.height - 1);
    expect(Math.abs(d2.x - v2.x)).toBeLessThan(4);
  });

  test("text can be zoomed to 200% without loss of content or horizontal scroll", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.addStyleTag({ content: "html{font-size:200%}" });
    await openSample(page, /CS Binary Search Tree/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  });
});

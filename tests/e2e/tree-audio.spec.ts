import { expect, test, type Page } from "@playwright/test";
import { gotoReady, FAKE_AUDIO, NO_SPEECH, clearSpeech, drainSpeech, lastSpoken, openSample, overlaps, speechLog, spoken, tones } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(FAKE_AUDIO);
  await gotoReady(page);
});

const item = (page: Page, name: string | RegExp) => page.getByRole("treeitem", { name });

async function openBst(page: Page) {
  await openSample(page, /CS Binary Search Tree/);
  await page.keyboard.press("Tab"); // heading → tree
  await expect(item(page, "Root: 50")).toBeFocused();
  await clearSpeech(page);
}

test.describe("tree semantics", () => {
  test("is a labelled ARIA tree with one tab stop and correct level/position attributes", async ({ page }) => {
    await openSample(page, /CS Binary Search Tree/);
    const tree = page.getByRole("tree", { name: "Explore the structure" });
    await expect(tree).toBeVisible();
    await expect(page.locator('[role="treeitem"][tabindex="0"]')).toHaveCount(1);

    const root = item(page, "Root: 50");
    await expect(root).toHaveAttribute("aria-level", "1");
    await expect(root).toHaveAttribute("aria-posinset", "1");
    await expect(root).toHaveAttribute("aria-setsize", "1");
    await expect(root).toHaveAttribute("aria-expanded", "false");
    await root.focus();
    await page.keyboard.press("ArrowRight");
    await expect(root).toHaveAttribute("aria-expanded", "true");
    const left = item(page, "Left Child: 30");
    await expect(left).toHaveAttribute("aria-level", "2");
    await expect(left).toHaveAttribute("aria-posinset", "1");
    await expect(left).toHaveAttribute("aria-setsize", "2");
  });

  test("accessible NAME is the label only (description is a description, so it is not read twice)", async ({ page }) => {
    await openBst(page);
    const root = item(page, "Root: 50");
    await expect(root).toHaveAccessibleName("Root: 50");
    await expect(root).toHaveAccessibleDescription(/The root node holds the value fifty/);
  });

  test("leaves have no aria-expanded", async ({ page }) => {
    await openBst(page);
    await page.keyboard.press("ArrowRight"); // open root
    await page.keyboard.press("ArrowDown"); // Left 30
    await page.keyboard.press("ArrowRight"); // open
    await page.keyboard.press("ArrowDown"); // 20 (leaf)
    await expect(item(page, "Leaf: 20")).toBeFocused();
    await expect(item(page, "Leaf: 20")).not.toHaveAttribute("aria-expanded", /.*/);
  });
});

test.describe("keyboard navigation", () => {
  test("Up/Down move, Right expands, Right again enters first child, Left goes to parent / collapses", async ({ page }) => {
    await openBst(page);
    const root = item(page, "Root: 50");

    await page.keyboard.press("ArrowDown"); // nothing below yet
    await expect(root).toBeFocused();

    await page.keyboard.press("ArrowRight");
    await expect(root).toHaveAttribute("aria-expanded", "true");
    await expect(root).toBeFocused(); // expanding does not move focus

    await page.keyboard.press("ArrowRight"); // step into first child
    await expect(item(page, "Left Child: 30")).toBeFocused();

    await page.keyboard.press("ArrowDown");
    await expect(item(page, "Right Child: 70")).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(item(page, "Left Child: 30")).toBeFocused();

    await page.keyboard.press("ArrowLeft"); // not expanded → go to parent
    await expect(root).toBeFocused();
    await page.keyboard.press("ArrowLeft"); // expanded → collapse
    await expect(root).toHaveAttribute("aria-expanded", "false");
    await expect(item(page, "Left Child: 30")).toHaveCount(0);
    await page.keyboard.press("ArrowLeft"); // root, collapsed: nothing to do
    await expect(root).toBeFocused();
  });

  test("a collapsed branch remembers its expanded children when re-opened", async ({ page }) => {
    await openBst(page);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowRight"); // open "30"
    await expect(item(page, "Leaf: 20")).toBeVisible();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowLeft"); // collapse root
    await page.keyboard.press("ArrowRight"); // reopen root
    await expect(item(page, "Leaf: 20")).toBeVisible();
  });

  test("Home / End", async ({ page }) => {
    await openBst(page);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("End");
    await expect(item(page, "Right Child: 70")).toBeFocused();
    await page.keyboard.press("Home");
    await expect(item(page, "Root: 50")).toBeFocused();
  });

  test("Enter explores: opens the node and speaks full detail (location, parts)", async ({ page }) => {
    await openBst(page);
    await page.keyboard.press("Enter");
    await expect(item(page, "Root: 50")).toHaveAttribute("aria-expanded", "true");
    const t = await lastSpoken(page);
    expect(t).toContain("Root: 50.");
    expect(t).toContain("Location: Top center.");
    expect(t).toContain("It has 2 parts: Left Child: 30, Right Child: 70.");
  });

  test("Space repeats the full description without changing the tree", async ({ page }) => {
    await openBst(page);
    await page.keyboard.press("Space");
    const first = await lastSpoken(page);
    await expect(item(page, "Root: 50")).toHaveAttribute("aria-expanded", "false");
    await clearSpeech(page);
    await page.keyboard.press("Space");
    expect(await lastSpoken(page)).toBe(first);
    expect(first).toContain("Location: Top center.");
  });

  test("Escape: stops speech first, then goes to parent, then leaves the tree", async ({ page }) => {
    await openBst(page);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight"); // → Left 30, speaking its description
    await expect(item(page, "Left Child: 30")).toBeFocused();
    expect(await page.evaluate(() => window.__speech.speaking)).toBe(true);

    await page.keyboard.press("Escape"); // 1) stop speech
    expect(await page.evaluate(() => window.__speech.speaking)).toBe(false);
    await expect(item(page, "Left Child: 30")).toBeFocused();
    await expect(page.getByTestId("live-polite")).toContainText("Speech stopped.");

    await page.keyboard.press("Escape"); // 2) parent
    await expect(item(page, "Root: 50")).toBeFocused();
    await page.evaluate(() => window.__speech.finish?.());

    await page.keyboard.press("Escape"); // might first stop the parent's speech
    if (await page.evaluate(() => window.__speech.speaking)) await page.keyboard.press("Escape");
    await page.keyboard.press("Escape"); // 3) leave the tree
    await expect(page.locator("#sv-viewer-h")).toBeFocused();
    await expect(page.getByTestId("live-polite")).toContainText("Left the diagram tree.");
  });

  test("moving speaks label + description; switching nodes cancels the previous speech and never overlaps", async ({ page }) => {
    await openBst(page);
    await page.keyboard.press("ArrowRight");
    await clearSpeech(page);

    await page.keyboard.press("ArrowRight"); // Left 30
    await page.keyboard.press("ArrowDown"); // Right 70
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowUp");

    const log = await speechLog(page);
    // every speak after the first is immediately preceded by a cancel
    const speaks = log.map((e, i) => ({ e, i })).filter((x) => x.e.t === "speak");
    expect(speaks.length).toBe(5);
    for (const { i } of speaks.slice(1)) expect(log[i - 1].t).toBe("cancel");
    expect(await overlaps(page)).toBe(0);

    const texts = await spoken(page);
    expect(texts[0]).toContain("Left Child: 30.");
    expect(texts[0]).toContain("Node thirty is the left child of fifty.");
    expect(texts[1]).toContain("Right Child: 70.");
  });

  test("rapid key mashing stays responsive: focus always matches the last key", async ({ page }) => {
    await openBst(page);
    await page.keyboard.press("ArrowRight");
    for (let i = 0; i < 20; i++) await page.keyboard.press(i % 2 ? "ArrowUp" : "ArrowDown");
    // 20 presses alternating down/up starting with down, with bounds: ends on root
    await expect(item(page, "Root: 50")).toBeFocused();
    expect(await overlaps(page)).toBe(0);
  });

  test("Tab into the tree speaks the current item", async ({ page }) => {
    await openSample(page, /CS Binary Search Tree/);
    await clearSpeech(page);
    await page.keyboard.press("Tab");
    await expect(item(page, "Root: 50")).toBeFocused();
    expect(await lastSpoken(page)).toContain("Root: 50.");
  });

  test("visible focus indicator is present and distinct (outline ≥ 3px)", async ({ page }) => {
    await openBst(page);
    const w = await item(page, "Root: 50").evaluate((el) => getComputedStyle(el).outlineWidth);
    expect(parseFloat(w)).toBeGreaterThanOrEqual(3);
    await expect(item(page, "Root: 50")).toHaveCSS("outline-style", "solid");
  });

  test("mouse: clicking a row selects and speaks it; clicking the chevron toggles", async ({ page }) => {
    await openSample(page, /CS Binary Search Tree/);
    await item(page, "Root: 50").locator(".sv-chevron").click();
    await expect(item(page, "Root: 50")).toHaveAttribute("aria-expanded", "true");
    await clearSpeech(page);
    await item(page, "Right Child: 70").click();
    await expect(item(page, "Right Child: 70")).toHaveAttribute("aria-selected", "true");
    expect(await lastSpoken(page)).toContain("Right Child: 70.");
    await item(page, "Root: 50").locator(".sv-chevron").click();
    await expect(item(page, "Root: 50")).toHaveAttribute("aria-expanded", "false");
  });
});

test.describe("cyclic diagram (water cycle)", () => {
  test("the loop is shown as a return link and Enter jumps back to the step it points at", async ({ page }) => {
    await openSample(page, /Water Cycle/);
    await page.keyboard.press("Tab");
    const evap = item(page, "Evaporation").first();
    await expect(evap).toBeFocused();
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press("ArrowRight"); // open
      await page.keyboard.press("ArrowRight"); // step into child
    }
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    const rows = page.getByRole("treeitem");
    const n = await rows.count();
    const last = rows.nth(n - 1);
    await expect(last).toHaveAttribute("data-loop", "");
    await expect(last).not.toHaveAttribute("aria-expanded", /.*/);
    await expect(last).toBeFocused();
    expect(n).toBeLessThanOrEqual(6); // finite, no runaway expansion

    await clearSpeech(page);
    await page.keyboard.press("Enter");
    await expect(rows.first()).toBeFocused();
    expect(await lastSpoken(page)).toContain("Evaporation");
  });
});

test.describe("earcons (depth sounds)", () => {
  test("deeper nodes play lower notes; expand/collapse/error are distinct", async ({ page }) => {
    await openBst(page);
    await page.keyboard.press("ArrowRight"); // expand → 2 tones
    const afterExpand = await tones(page);
    expect(afterExpand.length).toBe(2);
    expect(afterExpand[1]).toBeCloseTo(afterExpand[0] * 1.5, 1); // rising fifth

    await clearSpeech(page);
    await page.keyboard.press("ArrowDown"); // depth 2
    const d2 = (await tones(page)).at(-1)!;
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowDown"); // depth 3
    const d3 = (await tones(page)).at(-1)!;
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    const d1 = (await tones(page)).at(-1)!;
    expect(d1).toBeGreaterThan(d2);
    expect(d2).toBeGreaterThan(d3);

    await clearSpeech(page);
    await page.keyboard.press("ArrowLeft"); // collapse → falling
    const col = await tones(page);
    expect(col[1]).toBeLessThan(col[0]);
  });

  test("can be switched off", async ({ page }) => {
    await openBst(page);
    await page.getByLabel(/Play depth sounds/).uncheck();
    await page.locator('[role="treeitem"]').first().focus();
    await clearSpeech(page);
    await page.keyboard.press("ArrowRight");
    expect(await tones(page)).toEqual([]);
  });
});

test.describe("audio controls", () => {
  test("Play / Pause / Resume / Stop / Repeat drive the engine and reflect state", async ({ page }) => {
    await openSample(page, /CS Binary Search Tree/);
    await drainSpeech(page); // let the spoken overview finish, as it would in a real browser
    await clearSpeech(page);

    const play = page.getByRole("button", { name: "Play" });
    const pause = page.getByRole("button", { name: "Pause" });
    const resume = page.getByRole("button", { name: "Resume" });
    const stop = page.getByRole("button", { name: "Stop" });

    await expect(pause).toBeDisabled();
    await expect(resume).toBeDisabled();
    await expect(stop).toBeDisabled();

    await play.click();
    expect(await lastSpoken(page)).toContain("Root: 50.");
    await expect(pause).toBeEnabled();
    await expect(play).toBeEnabled(); // Play stays available so you can restart at any moment

    await pause.click();
    expect((await speechLog(page)).at(-1)!.t).toBe("pause");
    await expect(resume).toBeEnabled();
    await expect(pause).toBeDisabled();

    await resume.click();
    expect((await speechLog(page)).at(-1)!.t).toBe("resume");
    await expect(pause).toBeEnabled();

    await stop.click();
    expect((await speechLog(page)).at(-1)!.t).toBe("cancel");
    await expect(stop).toBeDisabled();
    await expect(play).toBeEnabled();

    await clearSpeech(page);
    await page.getByRole("button", { name: "Repeat" }).click();
    expect(await spoken(page)).toHaveLength(1);
    await page.getByRole("button", { name: "Read summary" }).click();
    expect(await lastSpoken(page)).toContain("Binary Search Tree (Root 50).");
  });

  test("Play reads the currently selected node, not just the root", async ({ page }) => {
    await openBst(page);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowDown"); // Left 30
    await page.getByRole("button", { name: "Play" }).click();
    expect(await lastSpoken(page)).toContain("Left Child: 30.");
    expect(await lastSpoken(page)).toContain("Location: Middle left.");
  });

  test("speed slider: 0.75×–2×, applies to the next utterance and restarts current speech", async ({ page }) => {
    await openSample(page, /CS Binary Search Tree/);
    const slider = page.getByRole("slider", { name: /Speech speed/ });
    await expect(slider).toHaveAttribute("min", "0.75");
    await expect(slider).toHaveAttribute("max", "2");
    await expect(slider).toHaveAttribute("step", "0.25");
    await expect(slider).toHaveAttribute("aria-valuetext", "1× speed");

    await slider.fill("1.5");
    await expect(slider).toHaveAttribute("aria-valuetext", "1.5× speed");
    await clearSpeech(page);
    await page.getByRole("button", { name: "Repeat" }).click();
    expect((await speechLog(page)).find((e) => e.t === "speak")!.rate).toBe(1.5);

    // changing speed mid-speech restarts the current chunk at the new rate
    await clearSpeech(page);
    await slider.fill("2");
    const after = await speechLog(page);
    expect(after.map((e) => e.t)).toEqual(["cancel", "speak"]);
    expect(after[1].rate).toBe(2);

    await slider.fill("0.75");
    await expect(slider).toHaveAttribute("aria-valuetext", "0.75× speed");
  });

  test("[ and ] change speed from inside the tree, clamped to the range, and tell the user", async ({ page }) => {
    await openBst(page);
    const slider = page.getByRole("slider", { name: /Speech speed/ });
    await page.keyboard.press("]");
    await expect(slider).toHaveValue("1.25");
    expect(await lastSpoken(page)).toBe("Speed 1.25 times.");
    for (let i = 0; i < 6; i++) await page.keyboard.press("]");
    await expect(slider).toHaveValue("2");
    expect(await lastSpoken(page)).toContain("Fastest speed");
    for (let i = 0; i < 8; i++) await page.keyboard.press("[");
    await expect(slider).toHaveValue("0.75");
    expect(await lastSpoken(page)).toContain("Slowest speed");
  });

  test("P pauses and resumes from the tree", async ({ page }) => {
    await openBst(page);
    await page.keyboard.press("Space");
    await page.keyboard.press("p");
    expect((await speechLog(page)).at(-1)!.t).toBe("pause");
    await page.keyboard.press("p");
    expect((await speechLog(page)).at(-1)!.t).toBe("resume");
  });

  test("speech returns to idle when the description finishes", async ({ page }) => {
    await openBst(page);
    await page.keyboard.press("Space");
    await expect(page.getByRole("button", { name: "Stop" })).toBeEnabled();
    await drainSpeech(page);
    const joined = (await spoken(page)).join(" ");
    expect(joined).toContain("Location: Top center.");
    expect(joined).toContain("It has 2 parts");
    await expect(page.getByRole("button", { name: "Stop" })).toBeDisabled(); // went idle at the end
  });

  test("a speech error is shown, and the next attempt recovers", async ({ page }) => {
    await openSample(page, /CS Binary Search Tree/);
    await page.getByRole("button", { name: "Repeat" }).click();
    await page.evaluate(() => window.__speech.fail("not-allowed"));
    await expect(page.getByTestId("speech-error")).toContainText("blocked speech");
    await page.getByRole("button", { name: "Repeat" }).click();
    await expect(page.getByTestId("speech-error")).toHaveCount(0);
  });

  test("voice selector lists voices and applies the choice", async ({ page }) => {
    await openSample(page, /CS Binary Search Tree/);
    const sel = page.getByLabel("Voice", { exact: true });
    await expect(sel.locator("option")).toHaveCount(2);
    await sel.selectOption("v2");
    await expect(sel).toHaveValue("v2");
  });
});

test.describe("screen-reader mode (built-in voice stays quiet)", () => {
  test("arrow navigation does not speak; Enter/Space go to an ARIA live region; Play button still works", async ({ page }) => {
    await openBst(page);
    await page.getByRole("radio", { name: /My screen reader/ }).check();
    await item(page, "Root: 50").focus();
    await clearSpeech(page);

    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowDown");
    expect(await spoken(page)).toEqual([]);

    await page.keyboard.press("Enter");
    const live = page.getByTestId("live-assertive");
    await expect(live).toContainText("Location: Middle right.");
    await expect(live).toContainText("Right Child: 70.");
    expect(await spoken(page)).toEqual([]);

    await page.keyboard.press("Space");
    await expect(live).toContainText("Right Child: 70."); // re-announced even though text is identical

    await page.getByRole("button", { name: "Play" }).click(); // explicit request → still speaks
    expect((await spoken(page)).length).toBe(1);
  });

  test("identical consecutive announcements are re-announced (live region is reset)", async ({ page }) => {
    await openBst(page);
    await page.getByRole("radio", { name: /My screen reader/ }).check();
    await item(page, "Root: 50").focus();
    await page.keyboard.press("Space");
    const live = page.getByTestId("live-assertive");
    await expect(live.locator("span")).toHaveCount(1);
    await live.locator("span").evaluate((el) => el.setAttribute("data-old", "1")); // mark the current node
    await page.keyboard.press("Space"); // identical text again
    // the region was emptied and refilled: a brand-new node (no marker) carrying the same text
    await expect(live.locator("span[data-old]")).toHaveCount(0);
    await expect(live.locator("span")).toHaveCount(1);
    await expect(live).toContainText("Root: 50.");
  });
});

test.describe("unsupported browser", () => {
  test("no speechSynthesis: clear notice, disabled playback buttons, announcements fall back to ARIA, nothing throws", async ({ context }) => {
    const errors: string[] = [];
    const p = await context.newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript(NO_SPEECH);
    await p.goto("/");
    await p.locator("main[data-ready]").waitFor();
    await p.getByRole("button", { name: /CS Binary Search Tree/ }).click();
    await expect(p.getByTestId("speech-unsupported")).toContainText("can’t speak text aloud");
    await expect(p.getByRole("button", { name: "Play" })).toBeDisabled();
    await expect(p.getByRole("slider", { name: /Speech speed/ })).toBeEnabled();

    await p.keyboard.press("Tab");
    await p.keyboard.press("Enter");
    await expect(p.getByTestId("live-assertive")).toContainText("Location: Top center.");
    await p.keyboard.press("ArrowRight");
    await p.keyboard.press("ArrowDown");
    expect(errors).toEqual([]);
    await p.close();
  });
});

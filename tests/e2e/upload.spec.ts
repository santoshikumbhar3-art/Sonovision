import { expect, test } from "@playwright/test";
import { gotoReady, ready, FAKE_AUDIO, clearSpeech, fixture, sampleTrees, spoken, speechLog, pngBytes } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(FAKE_AUDIO);
  await gotoReady(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

const fileInput = (page: import("@playwright/test").Page) => page.getByTestId("file-input");

test.describe("validation", () => {
  test("rejects an unsupported file type with a spoken + visible message", async ({ page }) => {
    await fileInput(page).setInputFiles(fixture("notes.txt"));
    await expect(page.getByTestId("upload-error")).toContainText("is not supported");
    await expect(page.getByTestId("upload-error")).toContainText("PDF, PNG, JPG or WebP");
    expect(await spoken(page)).toContainEqual(expect.stringContaining("is not supported"));
    await expect(fileInput(page)).toHaveAttribute("aria-invalid", "true");
    // still on the landing screen
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("rejects an empty file", async ({ page }) => {
    await fileInput(page).setInputFiles(fixture("empty.png"));
    await expect(page.getByTestId("upload-error")).toContainText("is empty");
  });

  test("rejects files over 8 MB before uploading anything", async ({ page }) => {
    let apiCalls = 0;
    await page.route("**/api/analyze", (r) => (apiCalls++, r.abort()));
    await fileInput(page).setInputFiles({ name: "huge.png", mimeType: "image/png", buffer: Buffer.alloc(9 * 1024 * 1024, 1) });
    await expect(page.getByTestId("upload-error")).toContainText("limit is 8.0 MB");
    expect(apiCalls).toBe(0);
  });

  test("a corrupt PDF gives a clear error instead of hanging", async ({ page }) => {
    await fileInput(page).setInputFiles({ name: "broken.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 this is not really a pdf") });
    await expect(page.getByTestId("upload-error")).toContainText(/could not be read|damaged/i, { timeout: 15_000 });
    await expect(page.getByTestId("progress-card")).toHaveCount(0);
  });

  test("errors are announced to a screen reader (live region) when voice is off", async ({ page }) => {
    // "Who reads aloud" = screen reader is a saved preference; set it and reload.
    await page.evaluate(() => localStorage.setItem("sonovision.prefs.v1", JSON.stringify({ announceMode: "screenreader" })));
    await page.reload();
    await ready(page);
    await fileInput(page).setInputFiles(fixture("notes.txt"));
    await expect(page.getByTestId("live-assertive")).toContainText("is not supported");
    expect(await spoken(page)).toEqual([]); // and nothing was spoken by the built-in voice
  });
});

test.describe("image upload → analyze (mocked API)", () => {
  test("shows preview, upload/analyze progress, then the accessible tree; focus moves to the result", async ({ page }) => {
    const [{ tree }] = await sampleTrees(page);
    let sent: Buffer | null = null;
    await page.route("**/api/analyze", async (route) => {
      sent = route.request().postDataBuffer();
      await new Promise((r) => setTimeout(r, 2200)); // long enough to cross the 1.5s "Analyzing" cue
      await route.fulfill({ json: { tree, fallback: false, cacheHit: false, modelUsed: "mock", qualityFlags: [] } });
    });

    await fileInput(page).setInputFiles(fixture("diagram.png"));
    await expect(page.getByRole("heading", { name: "Ready to analyze" })).toBeFocused();
    await expect(page.getByTestId("doc-preview")).toHaveAttribute("src", /^blob:/);
    await expect(page.getByText("diagram.png").first()).toBeVisible();

    await clearSpeech(page);
    await page.getByRole("button", { name: "Make it accessible" }).click();

    await expect(page.getByTestId("progress-card")).toBeVisible();
    await expect(page.getByRole("progressbar", { name: /Analyzing|Uploading/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();

    // API contract: speak "Analyzing" if the request exceeds 1.5s
    await expect.poll(async () => (await spoken(page)).includes("Analyzing"), { timeout: 4000 }).toBe(true);

    await expect(page.getByRole("tree")).toBeVisible({ timeout: 10_000 });
    await expect(page.locator("#sv-viewer-h")).toBeFocused();
    await expect(page.getByTestId("summary")).toContainText(tree.summary.slice(0, 20));
    await expect(page.getByText(/Accessible version ready · 7 parts/)).toBeVisible();
    // original stays visible beside it
    await expect(page.getByTestId("doc-preview")).toBeVisible();

    // The request was multipart with a `file` PNG part
    const body = sent!.toString("latin1");
    expect(body).toContain('name="file"');
    expect(body).toContain("image/png");
    // The overview is spoken on completion
    expect(await spoken(page)).toContainEqual(expect.stringContaining(tree.title));
  });

  test("drag and drop works", async ({ page }) => {
    const b64 = pngBytes().toString("base64");
    const dt = await page.evaluateHandle((data) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const d = new DataTransfer();
      d.items.add(new File([bytes], "dropped.png", { type: "image/png" }));
      return d;
    }, b64);
    const zone = page.locator(".sv-drop");
    await zone.dispatchEvent("dragenter", { dataTransfer: dt });
    await expect(zone).toHaveAttribute("data-dragging", "true");
    await expect(zone).toContainText("Release to upload");
    await zone.dispatchEvent("drop", { dataTransfer: dt });
    await expect(page.getByRole("heading", { name: "Ready to analyze" })).toBeVisible();
    await expect(page.getByText("dropped.png").first()).toBeVisible();
  });

  test("Cancel aborts the request and returns to the ready state", async ({ page }) => {
    await page.route("**/api/analyze", () => new Promise(() => {})); // never answers
    await fileInput(page).setInputFiles(fixture("diagram.png"));
    await page.getByRole("button", { name: "Make it accessible" }).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("heading", { name: "Ready to analyze" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Ready to analyze" })).toBeFocused();
    expect(await spoken(page)).toContain("Analysis cancelled.");
  });
});

test.describe("API failures", () => {
  const analyze = async (page: import("@playwright/test").Page) => {
    await fileInput(page).setInputFiles(fixture("diagram.png"));
    await page.getByRole("button", { name: "Make it accessible" }).click();
  };

  test("HTTP 200 with tree:null (API fallback) → says 'I could not analyze this image' and offers examples", async ({ page }) => {
    await page.route("**/api/analyze", (r) =>
      r.fulfill({ json: { fallback: true, fallbackReason: "timeout", fallbackDetail: "x", tree: null, suggestedSampleId: "binary-search-tree", modelUsed: null } }),
    );
    await analyze(page);
    const card = page.getByTestId("error-card");
    await expect(card).toContainText("I could not analyze this image");
    await expect(card).toContainText("took too long");
    await expect(page.locator("#sv-error-h")).toBeFocused();
    expect(await spoken(page)).toContain("I could not analyze this image");
    await expect(page.getByRole("button", { name: "Try again" })).toBeEnabled();
    // It must NOT silently show an unrelated sample
    await expect(page.getByRole("tree")).toHaveCount(0);
    // …but explicit sample picking works from here
    await page.getByRole("button", { name: /CS Binary Search Tree/ }).click();
    await expect(page.getByRole("tree")).toBeVisible();
  });

  test("429 → friendly rate-limit message", async ({ page }) => {
    await page.route("**/api/analyze", (r) => r.fulfill({ status: 429, json: { error: "Rate limit exceeded." } }));
    await analyze(page);
    await expect(page.getByTestId("error-card")).toContainText("Too many requests");
  });

  test("400 → shows the server's message", async ({ page }) => {
    await page.route("**/api/analyze", (r) => r.fulfill({ status: 400, json: { error: "Unsupported file type \"x\"." } }));
    await analyze(page);
    await expect(page.getByTestId("error-card")).toContainText('Unsupported file type "x".');
  });

  test("network failure → clear message and Try again recovers", async ({ page }) => {
    let fail = true;
    const [{ tree }] = await sampleTrees(page);
    await page.route("**/api/analyze", (r) => (fail ? r.abort("failed") : r.fulfill({ json: { tree, fallback: false, cacheHit: false, modelUsed: "m", qualityFlags: [] } })));
    await analyze(page);
    await expect(page.getByTestId("error-card")).toContainText("Could not reach the SonoVision server");
    fail = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("tree")).toBeVisible();
  });

  test("REAL backend without a Gemini key returns the documented fallback and the UI handles it", async ({ page, request }) => {
    const health = await (await request.get("/api/health")).json();
    test.skip(health.hasKey, "a Gemini key is configured, so the real call would succeed");
    await analyze(page);
    await expect(page.getByTestId("error-card")).toContainText("I could not analyze this image", { timeout: 20_000 });
    expect(await spoken(page)).toContain("I could not analyze this image");
  });
});

test.describe("PDF upload", () => {
  test("multi-page PDF: page picker, page preview, and a PNG (not the PDF) is sent", async ({ page }) => {
    const [{ tree }] = await sampleTrees(page);
    let sent = "";
    await page.route("**/api/analyze", async (route) => {
      sent = route.request().postDataBuffer()!.toString("latin1");
      await route.fulfill({ json: { tree, fallback: false, cacheHit: false, modelUsed: "m", qualityFlags: [] } });
    });

    await fileInput(page).setInputFiles(fixture("three-pages.pdf"));
    await expect(page.getByRole("heading", { name: "Ready to analyze" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("doc-preview")).toHaveAttribute("src", /^blob:/);
    const group = page.getByRole("group", { name: "Choose PDF page" });
    await expect(group).toBeVisible();
    await expect(page.getByRole("button", { name: "Previous", exact: true })).toBeDisabled();
    await expect(page.getByText("page 1 of 3")).toBeVisible();

    const src1 = await page.getByTestId("doc-preview").getAttribute("src");
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByText("page 2 of 3")).toBeVisible();
    await expect(page.getByTestId("doc-preview")).toHaveAttribute("src", /^blob:/);
    expect(await page.getByTestId("doc-preview").getAttribute("src")).not.toBe(src1);
    await expect(page.getByRole("spinbutton", { name: /Page/ })).toHaveValue("2");

    await page.getByRole("spinbutton", { name: /Page/ }).fill("3");
    await expect(page.getByText("page 3 of 3")).toBeVisible();
    await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();

    await page.getByRole("button", { name: "Make it accessible" }).click();
    await expect(page.getByRole("tree")).toBeVisible();
    expect(sent).toContain("image/png");
    expect(sent).toContain("three-pages-page-3.png");
    expect(sent).not.toContain("application/pdf");
    // PNG magic bytes are in the body
    expect(sent).toContain("\x89PNG");
  });

  test("single-page PDF has no page picker", async ({ page }) => {
    await fileInput(page).setInputFiles(fixture("one-page.pdf"));
    await expect(page.getByRole("heading", { name: "Ready to analyze" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("group", { name: "Choose PDF page" })).toHaveCount(0);
    await expect(page.getByTestId("doc-preview")).toHaveAttribute("src", /^blob:/);
  });

  test("the rendered PDF preview actually contains the page content (not a blank canvas)", async ({ page }) => {
    await fileInput(page).setInputFiles(fixture("one-page.pdf"));
    await expect(page.getByTestId("doc-preview")).toHaveAttribute("src", /^blob:/, { timeout: 20_000 });
    const dark = await page.getByTestId("doc-preview").evaluate(async (img: HTMLImageElement) => {
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] < 100) n++;
      return n;
    });
    expect(dark).toBeGreaterThan(500);
  });
});

test("document preview zoom", async ({ page }) => {
  await fileInput(page).setInputFiles(fixture("diagram.png"));
  const img = page.getByTestId("doc-preview");
  await expect(img).toBeVisible();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(img).toHaveCSS("width", /.+/);
  expect(await img.getAttribute("style")).toContain("150%");
  await page.getByRole("button", { name: "Fit to panel" }).click();
  expect(await img.getAttribute("style")).toContain("100%");
  await expect(page.getByRole("button", { name: "Zoom out" })).toBeDisabled();
});

test("Start over returns to the landing page and focuses its heading", async ({ page }) => {
  await fileInput(page).setInputFiles(fixture("diagram.png"));
  await page.getByRole("button", { name: /Start over/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await expect(page.getByTestId("file-input")).toBeAttached();
  expect((await speechLog(page)).length).toBeGreaterThan(0);
});

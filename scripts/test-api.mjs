import fs from "fs";
import path from "path";

const BASE_URL = process.env.API_BASE_URL || "http://localhost:3000";
const FIXTURES_DIR = path.join(process.cwd(), "public", "test-fixtures");
const NO_CACHE = process.argv.includes("--no-cache");

async function run() {
  let failures = 0;

  const healthRes = await fetch(`${BASE_URL}/api/health`);
  const health = await healthRes.json();
  console.log(`HEALTH: ok=${health.ok} model=${health.model} hasKey=${health.hasKey} noCache=${NO_CACHE}`);
  if (!healthRes.ok || !health.ok) failures++;

  const files = fs.readdirSync(FIXTURES_DIR).filter((f) => f.endsWith(".png")).sort();
  console.log("\nFixture                  | Status | Cache | Fallback | Nodes | Flags | Time(ms) | Title");
  console.log("-------------------------|--------|-------|----------|-------|-------|----------|----------------------------------------");

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (i > 0) {
      await new Promise((r) => setTimeout(r, 6000));
    }
    const filePath = path.join(FIXTURES_DIR, file);
    const base64 = fs.readFileSync(filePath).toString("base64");
    const start = Date.now();
    const headers = { "Content-Type": "application/json" };
    if (NO_CACHE) headers["x-no-cache"] = "1";

    const res = await fetch(`${BASE_URL}/api/analyze`, {
      method: "POST",
      headers,
      body: JSON.stringify({ imageBase64: base64, mimeType: "image/png" }),
    });
    const elapsed = Date.now() - start;
    const data = await res.json();
    const nodeCount = data.tree?.nodes ? Object.keys(data.tree.nodes).length : 0;
    const title = data.tree?.title || "N/A";
    const fb = Boolean(data.fallback);
    const cacheHit = Boolean(data.cacheHit);
    const flags = Array.isArray(data.qualityFlags) ? data.qualityFlags : [];

    console.log(
      `${file.padEnd(24)} | ${String(res.status).padEnd(6)} | ${String(cacheHit).padEnd(5)} | ${String(fb).padEnd(8)} | ${String(nodeCount).padEnd(5)} | ${String(flags.length).padEnd(5)} | ${String(elapsed).padEnd(8)} | ${title}`
    );

    if (res.status !== 200) {
      console.error(`  FAIL (${file}): HTTP ${res.status} - ${data.error || "non-200"}`);
      failures++;
    } else if (fb) {
      console.error(`  FAIL (${file}): fallback=true reason=${data.fallbackReason || "none"}`);
      failures++;
    } else if (flags.length > 0) {
      console.error(`  FLAGS (${file}): ${flags.join(" | ")}`);
      failures++;
    }
  }

  process.exit(failures > 0 ? 1 : 0);
}

run();

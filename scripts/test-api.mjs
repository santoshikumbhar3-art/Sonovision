import fs from "fs";
import path from "path";

const BASE_URL = process.env.API_BASE_URL || "http://localhost:3000";
const FIXTURES_DIR = path.join(process.cwd(), "public", "test-fixtures");

async function run() {
  let failures = 0;

  const healthRes = await fetch(`${BASE_URL}/api/health`);
  const health = await healthRes.json();
  console.log(`HEALTH: ok=${health.ok} model=${health.model} hasKey=${health.hasKey}`);
  if (!healthRes.ok || !health.ok) failures++;

  const files = fs.readdirSync(FIXTURES_DIR).filter((f) => f.endsWith(".png")).sort();
  console.log("\nFixture                  | Fallback | Nodes | Flags | Time(ms) | Title");
  console.log("-------------------------|----------|-------|-------|----------|----------------------------------------");

  let quadraticResponse = null;

  for (const file of files) {
    await new Promise((r) => setTimeout(r, 2000));
    const filePath = path.join(FIXTURES_DIR, file);
    const base64 = fs.readFileSync(filePath).toString("base64");
    const start = Date.now();
    const res = await fetch(`${BASE_URL}/api/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageBase64: base64, mimeType: "image/png" }),
    });
    const elapsed = Date.now() - start;
    const data = await res.json();
    const nodeCount = data.tree?.nodes ? Object.keys(data.tree.nodes).length : 0;
    const title = data.tree?.title || "N/A";
    const fb = Boolean(data.fallback);
    const flags = Array.isArray(data.qualityFlags) ? data.qualityFlags : [];

    console.log(
      `${file.padEnd(24)} | ${String(fb).padEnd(8)} | ${String(nodeCount).padEnd(5)} | ${String(flags.length).padEnd(5)} | ${String(elapsed).padEnd(8)} | ${title}`
    );

    if (flags.length > 0) {
      console.error(`  FLAGS (${file}): ${flags.join(" | ")}`);
      failures++;
    }

    if (!res.ok || fb) {
      console.error(`  FAIL (${file}): fallback=${fb} reason=${data.fallbackReason || "none"}`);
      failures++;
    }

    if (file === "quadratic-formula.png") {
      quadraticResponse = data;
    }
  }

  if (quadraticResponse) {
    console.log("\n--- Sample JSON Response (quadratic-formula.png) ---");
    console.log(JSON.stringify(quadraticResponse, null, 2));
  }

  process.exit(failures > 0 ? 1 : 0);
}

run();

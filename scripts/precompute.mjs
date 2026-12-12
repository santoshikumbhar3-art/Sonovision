import { createHash } from "crypto";
import fs from "fs";
import path from "path";

const BASE_URL = process.env.API_BASE_URL || "http://localhost:3000";
const FIXTURES_DIR = path.join(process.cwd(), "public", "test-fixtures");
const OUT_FILE = path.join(process.cwd(), "src", "data", "precomputed.json");

async function run() {
  const existing = fs.existsSync(OUT_FILE)
    ? JSON.parse(fs.readFileSync(OUT_FILE, "utf8"))
    : {};

  const files = fs.readdirSync(FIXTURES_DIR).filter((f) => f.endsWith(".png")).sort();

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (i > 0) await new Promise((r) => setTimeout(r, 6000));

    const buf = fs.readFileSync(path.join(FIXTURES_DIR, file));
    const hash = createHash("sha256").update(buf).digest("hex");

    const res = await fetch(`${BASE_URL}/api/analyze`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-no-cache": "1",
      },
      body: JSON.stringify({ imageBase64: buf.toString("base64"), mimeType: "image/png" }),
    });
    const data = await res.json();
    if (res.status === 200 && !data.fallback && data.tree) {
      existing[hash] = data.tree;
      console.log(`SAVED: ${file} (${hash.slice(0, 8)}) via ${data.modelUsed}`);
    } else {
      console.warn(`SKIP: ${file} (fallback=${data.fallback}, reason=${data.fallbackReason})`);
    }
  }

  fs.writeFileSync(OUT_FILE, JSON.stringify(existing, null, 2));
  console.log(`Wrote ${Object.keys(existing).length} precomputed trees to src/data/precomputed.json`);
}

run();

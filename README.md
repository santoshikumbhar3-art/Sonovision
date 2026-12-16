# SonoVision — Backend & AI Pipeline

Audio-interactive STEM diagram & math reader for blind and low-vision students (Ryze Hacks 2026 — Accessible Education).

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   Copy `.env.example` to `.env.local` and add your Gemini API key:
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   GEMINI_MODEL=gemini-2.5-flash
   ```
3. **Run the dev server:**
   ```bash
   npm run dev
   ```
4. **Run API tests** (with dev server running):
   ```bash
   npm run test:api
   ```

---

## API Contracts (For Frontend)

### `GET /api/health`
Returns server health, active Gemini model, and whether `GEMINI_API_KEY` is configured (never exposes the key).

**Response (`200 OK`):**
```json
{
  "ok": true,
  "model": "gemini-2.5-flash",
  "hasKey": true
}
```

### `GET /api/samples`
Returns 4 pre-validated `DiagramTree` samples for instant UI/audio testing and demo fallback.

**Response (`200 OK`):**
```json
[
  {
    "id": "binary-search-tree",
    "name": "CS Binary Search Tree",
    "previewUrl": "/samples/binary-search-tree.svg",
    "tree": {
      "title": "Binary Search Tree (Root 50)",
      "diagramType": "flowchart",
      "summary": "A balanced binary search tree with seven nodes...",
      "rootId": "n50",
      "nodes": {
        "n50": {
          "id": "n50",
          "label": "Root: 50",
          "description": "The root node holds the value fifty...",
          "spatialHint": "Top center",
          "children": ["n30", "n70"]
        }
      }
    }
  }
]
```

### `POST /api/analyze`
Converts an uploaded STEM diagram image (`PNG`, `JPG`, `WebP`) or single-page `PDF` (max `8MB`) into a validated `DiagramTree` with math-to-speech post-processing.

- **PDF Guidance (for Frontend):** Multi-page PDFs are rejected with `400` because Gemini cannot pick individual pages natively. Use `pdfjs-dist` client-side to render the user's selected page to a PNG and send that PNG to `/api/analyze` (or send a single-page PDF).
- **Rate Limit:** 10 requests per minute per IP (`429 Too Many Requests` when exceeded).
- **Caching:** In-memory SHA-256 cache is **per-instance best effort only** (resets on cold starts/redeploys).

**Request (Option A — `multipart/form-data`):**
- Field `file`: File (`image/png`, `image/jpeg`, `image/webp`, `application/pdf`)

**Request (Option B — `application/json`):**
```json
{
  "imageBase64": "<base64-encoded-file>",
  "mimeType": "image/png"
}
```

**Response (`200 OK`):**
```json
{
  "tree": { "...": "DiagramTree" },
  "fallback": false,
  "cacheHit": false,
  "modelUsed": "gemini-2.5-flash",
  "qualityFlags": []
}
```
- **On Failure (`fallback: true`):** Returns `200` with `{ "fallback": true, "fallbackReason": "timeout" | "invalid_tree" | "gemini_error" | "bad_image", "fallbackDetail": "...", "tree": null, "suggestedSampleId": "binary-search-tree", "modelUsed": "..." }`.
- **Frontend Rule:** When `tree` is `null`, the frontend **must** speak `"I could not analyze this image"` instead of silently reading an unrelated sample. Pass header `x-allow-sample-fallback: 1` only if you explicitly want `tree` populated with `suggestedSampleId`.
- **Precomputed Shortcut:** Exact SHA-256 matches in `src/data/precomputed.json` return immediately with `cacheHit: true, source: "precomputed"`.
- **Model Fallback Chain:** Configured via `GEMINI_FALLBACK_MODELS` (default `gemini-2.5-flash-lite,gemini-2.0-flash`).

---

## Frontend Contract
- **Null Tree Handling:** When `fallback: true` and `tree` is `null`, the frontend **must** speak `"I could not analyze this image"` and offer the pre-validated samples from `GET /api/samples`.
- **Loading & Speech Cue:** Show a visible loading state while `/api/analyze` is in flight, and speak `"Analyzing"` if the request exceeds `1.5s`.

**Error (`400 Bad Request`):**
```json
{
  "error": "Unsupported file type \"application/pdf\". Allowed: PNG, JPG, WebP."
}
```

---

## Frontend
The accessible UI (upload, keyboard tree, audio engine, themes) is documented in [`docs/FRONTEND.md`](docs/FRONTEND.md).

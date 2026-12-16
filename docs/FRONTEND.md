# SonoVision frontend module (Member 1: Frontend, Accessibility & Audio UX)

Next.js 16 App Router · React 19 · TypeScript. Everything lives under `src/components/sonovision`, `src/hooks`, `src/lib/sonovision`, plus `src/app/{page,layout}.tsx` and `src/app/sonovision.css`.

## Install & run
```bash
npm install
npm run dev            # http://localhost:3000
npm run typecheck && npm run lint
npm test               # 112 unit tests (Vitest)
npx playwright install chromium   # once, or set CHROME_PATH to an installed Chrome
npm run test:e2e       # 73 browser tests; starts `next dev` on :3100 if nothing is running
```
Set `GEMINI_API_KEY` in `.env.local` for real analysis. Without it the app still works: examples load from `/api/samples`, and uploads show the documented "I could not analyze this image" state.

## How it fits the backend (no new endpoints)
| Frontend | Backend contract used |
|---|---|
| `lib/sonovision/api.ts → analyzeFile` | `POST /api/analyze`, multipart field `file`. Sends PNG/JPG/WebP as-is; PDFs are rendered **client-side** to a PNG of the chosen page (README: multi-page PDFs are rejected with 400). |
| `fetchSamples` | `GET /api/samples` → `[{id,name,previewUrl,tree}]` |
| Null tree | `fallback:true` + `tree:null` → UI **speaks "I could not analyze this image"**, shows a retry card and the examples. It never shows `suggestedSampleId` silently. |
| Slow request | Speaks "Analyzing" after 1.5 s (README rule). |
| Data shape | `DiagramTree` from `src/types/diagram.ts`, unchanged. |

## Architecture
```
SonoVisionApp (state machine, focus management, contract rules)
├─ Header · UploadZone · SampleGallery · DocumentPreview · StatusCards
├─ AccessibleViewer ── NodeTree (ARIA tree, keyboard, cycles) · AudioControls
└─ ShortcutsModal (native <dialog>) · LiveRegions
hooks/   usePreferences (localStorage, guarded) · useSpeech (SpeechEngine as external store) · useAnnouncer
lib/     treeNav (pure) · speechEngine · earcons · fileValidation · pdf (lazy pdfjs) · api · themeScript
```
`treeNav`, `speechEngine` and `fileValidation` are framework-free and unit-tested.

### Reuse from another module
```tsx
import { SonoVisionApp } from "@/components/sonovision/SonoVisionApp";   // whole experience
import { NodeTree } from "@/components/sonovision/NodeTree";             // tree only: pass a DiagramTree + a TreeAudio adapter
import { SpeechEngine } from "@/lib/sonovision/speechEngine";            // speak/pause/resume/stop/setRate
```

## Behaviour reference
- **Keys (tree):** ↑/↓ move · → open, again = first child · ← close, again = parent · Home/End · Enter explore (opens, full description; on a loop row jumps back) · Space repeat · Esc stop speech → parent → leave tree · P pause/resume · `[`/`]` speed · `?` help.
- **Loops:** `biology` diagrams may contain cycles. A child that points at one of its own ancestors is shown as a non-expandable "loops back" row (Enter jumps to the ancestor), so the tree is always finite.
- **Who speaks:** *SonoVision's voice* (default) or *My screen reader*. The second never auto-speaks (avoids NVDA/VoiceOver + built-in voice talking over each other); Enter/Space go to ARIA live regions and Play/Repeat still use the voice when pressed.
- **Earcons:** WebAudio tones. Depth maps to pitch (higher = nearer the root); expand rises, collapse falls, loop and error have their own patterns.
- **Themes:** light / dark / system, plus a high-contrast switch (also defaults on from `prefers-contrast: more`). Saved in `localStorage` key `sonovision.prefs.v1` and applied before first paint (no flash). `tests/unit/contrast.test.ts` parses the CSS tokens and enforces ≥7:1 text contrast in all four palettes.
- **Reduced motion / forced colors:** respected in CSS.

## Known limitations
See the final report in the pull request / hand-off message; the short list: not tested with real NVDA/JAWS/VoiceOver or real voices; Chromium only; live Gemini output untested; PDFs are analysed one page at a time.

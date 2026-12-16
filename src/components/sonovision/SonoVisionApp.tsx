"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DiagramTree } from "@/types/diagram";
import { useAnnouncer } from "@/hooks/useAnnouncer";
import { usePreferences } from "@/hooks/usePreferences";
import { useSpeech } from "@/hooks/useSpeech";
import { analyzeFile, fetchSamples, type SampleItem } from "@/lib/sonovision/api";
import { Earcons } from "@/lib/sonovision/earcons";
import { formatBytes, validateFile } from "@/lib/sonovision/fileValidation";
import { loadPdf, renderPdfPage, type LoadedPdf } from "@/lib/sonovision/pdf";
import { countNodes, overviewText } from "@/lib/sonovision/treeNav";
import { AccessibleViewer } from "./AccessibleViewer";
import { DocumentPreview } from "./DocumentPreview";
import { Header } from "./Header";
import { FileIcon } from "./Icons";
import { LiveRegions } from "./LiveRegion";
import { SampleGallery } from "./SampleGallery";
import { ShortcutsModal } from "./ShortcutsModal";
import { ErrorCard, ProgressCard } from "./StatusCards";
import { UploadZone } from "./UploadZone";

interface Source {
  file: File;
  kind: "image" | "pdf";
  pdf: LoadedPdf | null;
  page: number;
  pageBlob: Blob | null;
  previewUrl: string | null;
}

interface Result {
  tree: DiagramTree;
  previewUrl: string;
  label: string;
  origin: "upload" | "sample";
  cacheHit: boolean;
}

type Busy = { stage: "reading" | "uploading" | "analyzing"; progress: number } | null;
interface AnalysisError {
  title: string;
  message: string;
}

const FALLBACK_REASONS: Record<string, string> = {
  timeout: "The AI took too long to respond.",
  gemini_error: "The AI service didn’t respond. It may be busy or not configured.",
  invalid_tree: "The AI’s answer couldn’t be turned into a usable structure.",
  bad_image: "The image couldn’t be read.",
};

export function SonoVisionApp() {
  const { prefs, update, loaded } = usePreferences();
  const { engine, state: speech } = useSpeech();
  const [earcons] = useState(() => new Earcons());
  const { polite, assertive, announce } = useAnnouncer();

  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [source, setSource] = useState<Source | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<AnalysisError | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [samples, setSamples] = useState<SampleItem[] | null>(null);
  const [samplesError, setSamplesError] = useState<string | null>(null);
  const [focusReq, setFocusReq] = useState<{ id: string; n: number } | null>(null);

  const abortRef = useRef<(() => void) | null>(null);
  const urls = useRef(new Set<string>());
  const pageReq = useRef(0);

  const voiceOn = prefs.announceMode === "voice" && speech.supported;

  /** One way to tell the user something: our voice, or the screen reader's live region. */
  const say = useCallback(
    (text: string, priority: "polite" | "assertive" = "polite") => {
      if (voiceOn) engine.speak(text);
      else announce(text, priority);
    },
    [voiceOn, engine, announce],
  );

  const requestFocus = (id: string) => setFocusReq((p) => ({ id, n: (p?.n ?? 0) + 1 }));

  const makeUrl = (blob: Blob) => {
    const u = URL.createObjectURL(blob);
    urls.current.add(u);
    return u;
  };
  const revoke = (u: string | null) => {
    if (u && urls.current.has(u)) {
      URL.revokeObjectURL(u);
      urls.current.delete(u);
    }
  };

  // --- sync preferences into the audio objects ---
  useEffect(() => {
    earcons.setEnabled(prefs.earcons);
  }, [earcons, prefs.earcons]);
  useEffect(() => {
    engine.setRate(prefs.rate);
  }, [engine, prefs.rate]);
  useEffect(() => {
    const live = urls.current;
    return () => {
      live.forEach((u) => URL.revokeObjectURL(u));
      live.clear();
      earcons.dispose();
    };
  }, [earcons]);

  // --- focus management (after the DOM for the new view exists) ---
  useEffect(() => {
    if (!focusReq) return;
    const id = window.requestAnimationFrame(() => document.getElementById(focusReq.id)?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [focusReq]);

  // --- samples ---
  const loadSamples = useCallback(() => {
    setSamplesError(null);
    fetchSamples()
      .then(setSamples)
      .catch((e: unknown) => setSamplesError(e instanceof Error ? e.message : "Unknown error."));
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    loadSamples();
  }, [loadSamples]);

  // --- "?" opens shortcut help from anywhere (never while typing) ---
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "?" || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      e.preventDefault();
      setShortcutsOpen((o) => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---------------------------------------------------------------- actions
  const clearSource = (s: Source | null) => {
    if (s) revoke(s.previewUrl);
    void s?.pdf?.doc.loadingTask.destroy();
  };

  const reset = () => {
    abortRef.current?.();
    engine.stop();
    clearSource(source);
    setSource(null);
    setResult(null);
    setError(null);
    setUploadError(null);
    setBusy(null);
    announce("Back to the start. Choose a file or an example.");
    requestFocus("sv-landing-h");
  };

  const rejectFile = (message: string) => {
    setUploadError(message);
    earcons.play("error");
    say(message, "assertive");
  };

  const onFiles = async (files: File[]) => {
    const file = files[0];
    const v = validateFile(file);
    if (!v.ok) return rejectFile(v.message);

    setUploadError(null);
    setError(null);
    setResult(null);
    clearSource(source);
    setSource(null);

    if (v.kind === "image") {
      const previewUrl = makeUrl(file);
      setSource({ file, kind: "image", pdf: null, page: 1, pageBlob: file, previewUrl });
      say(`${file.name} is ready. Press Analyze to make it accessible.`);
      requestFocus("sv-source-h");
      return;
    }

    setBusy({ stage: "reading", progress: 0 });
    try {
      const pdf = await loadPdf(file);
      const blob = await renderPdfPage(pdf.doc, 1);
      setSource({ file, kind: "pdf", pdf, page: 1, pageBlob: blob, previewUrl: makeUrl(blob) });
      setBusy(null);
      say(
        pdf.pageCount > 1
          ? `PDF loaded, ${pdf.pageCount} pages. Choose a page, then press Analyze.`
          : "PDF loaded, 1 page. Press Analyze to make it accessible.",
      );
      requestFocus("sv-source-h");
    } catch (e) {
      setBusy(null);
      rejectFile(e instanceof Error ? e.message : "This PDF could not be opened.");
    }
  };

  const changePage = async (next: number) => {
    if (!source?.pdf) return;
    const page = Math.min(source.pdf.pageCount, Math.max(1, Math.round(next) || 1));
    if (page === source.page && source.pageBlob) return;
    const req = ++pageReq.current;
    revoke(source.previewUrl);
    setSource({ ...source, page, previewUrl: null, pageBlob: null });
    try {
      const blob = await renderPdfPage(source.pdf.doc, page);
      if (req !== pageReq.current) return; // a newer page was requested meanwhile
      setSource((s) => (s ? { ...s, page, pageBlob: blob, previewUrl: makeUrl(blob) } : s));
      announce(`Page ${page} of ${source.pdf.pageCount}.`);
    } catch {
      if (req !== pageReq.current) return;
      setError({ title: "Couldn’t render that page", message: "Try another page, or choose a different file." });
    }
  };

  const analyze = async () => {
    if (!source?.pageBlob) return;
    const name =
      source.kind === "pdf"
        ? `${source.file.name.replace(/\.pdf$/i, "")}-page-${source.page}.png`
        : source.file.name;

    setError(null);
    setBusy({ stage: "uploading", progress: 0 });
    // Contract: speak "Analyzing" if the request is still running after 1.5s.
    const slow = window.setTimeout(() => say("Analyzing"), 1500);

    const handle = analyzeFile(
      source.pageBlob,
      name,
      (p) => setBusy((b) => (b ? { ...b, progress: p } : b)),
      () => setBusy({ stage: "analyzing", progress: 1 }),
    );
    abortRef.current = handle.abort;
    const res = await handle.promise;
    window.clearTimeout(slow);
    abortRef.current = null;
    setBusy(null);

    if (res.ok) {
      setResult({
        tree: res.tree,
        previewUrl: source.previewUrl ?? "",
        label: source.kind === "pdf" ? `${source.file.name}, page ${source.page}` : source.file.name,
        origin: "upload",
        cacheHit: res.cacheHit,
      });
      earcons.play("ready");
      say(`${overviewText(res.tree)} ${countNodes(res.tree)} parts. Press Tab to explore the tree.`);
      requestFocus("sv-viewer-h");
      return;
    }
    if (res.reason === "aborted") {
      say("Analysis cancelled.");
      requestFocus("sv-source-h");
      return;
    }

    earcons.play("error");
    if (res.reason === "fallback") {
      const why = FALLBACK_REASONS[res.fallbackReason ?? ""] ?? "";
      setError({
        title: "I could not analyze this image",
        message: `${why} You can try again, pick a different file, or explore one of the ready-made examples.`.trim(),
      });
      say("I could not analyze this image", "assertive"); // required by the API contract
    } else {
      setError({ title: "Analysis failed", message: res.message });
      say(res.message, "assertive");
    }
    requestFocus("sv-error-h");
  };

  const pickSample = (s: SampleItem) => {
    clearSource(source);
    setSource(null);
    setError(null);
    setUploadError(null);
    setResult({ tree: s.tree, previewUrl: s.previewUrl, label: s.name, origin: "sample", cacheHit: false });
    earcons.play("ready");
    say(`${s.name}. ${overviewText(s.tree)} ${countNodes(s.tree)} parts. Press Tab to explore the tree.`);
    requestFocus("sv-viewer-h");
  };

  // ---------------------------------------------------------------- views
  const inWorkspace = Boolean(source || result);
  const previewSrc = result ? result.previewUrl : (source?.previewUrl ?? null);
  const previewAlt = result
    ? `Visual copy of ${result.label}. The accessible description is in the panel beside it.`
    : `Preview of ${source?.file.name ?? "your file"}.`;
  const previewCaption = result
    ? result.label
    : source
      ? `${source.file.name} · ${formatBytes(source.file.size)}${source.kind === "pdf" ? ` · page ${source.page} of ${source.pdf?.pageCount ?? 1}` : ""}`
      : "";

  return (
    <>
      <a className="sv-skip" href="#main">
        Skip to main content
      </a>
      <LiveRegions polite={polite} assertive={assertive} />
      <Header prefs={prefs} onPrefs={update} onShortcuts={() => setShortcutsOpen(true)} />

      <main id="main" className="sv-main" tabIndex={-1} data-ready={loaded ? "true" : undefined}>
        {!inWorkspace ? (
          <div className="sv-hero">
            <div className="sv-hero-copy">
              <p className="sv-kicker">For blind and low-vision students</p>
              <h1 id="sv-landing-h" tabIndex={-1} className="sv-h1">
                Understand <em>beyond</em> sight.
              </h1>
              <p className="sv-lede">
                Upload a STEM diagram, graph, equation or PDF page. SonoVision turns it into a structure you can walk through with the keyboard and
                hear described aloud, part by part.
              </p>
              <ol className="sv-steps">
                <li><span>1</span> Upload</li>
                <li><span>2</span> AI describes every part</li>
                <li><span>3</span> Explore by ear and keyboard</li>
              </ol>
            </div>

            <div className="sv-hero-action">
              {busy?.stage === "reading" ? (
                <ProgressCard stage="reading" progress={0} filename="PDF" />
              ) : (
                <UploadZone onFiles={onFiles} error={uploadError} />
              )}
            </div>

            <div className="sv-hero-samples">
              <SampleGallery samples={samples} loadError={samplesError} onPick={pickSample} onRetry={loadSamples} />
            </div>
          </div>
        ) : (
          <div className="sv-workspace">
            <h1 className="sv-visually-hidden">SonoVision workspace: {result ? "accessible diagram viewer" : "prepare your file"}</h1>
            <div className="sv-crumbs">
              <button type="button" className="sv-btn" onClick={reset}>
                <span aria-hidden="true">←</span> Start over
              </button>
              <a className="sv-link" href="#sv-viewer-h" hidden={!result} onClick={() => requestFocus("sv-viewer-h")}>
                Jump to accessible view
              </a>
            </div>

            <div className="sv-split">
              <DocumentPreview src={previewSrc} alt={previewAlt} caption={previewCaption} headingId="sv-doc-h" />

              {result ? (
                <AccessibleViewer
                  tree={result.tree}
                  origin={result.origin}
                  cacheHit={result.cacheHit}
                  engine={engine}
                  speech={speech}
                  earcons={earcons}
                  prefs={prefs}
                  onPrefs={update}
                  announce={announce}
                />
              ) : (
                <section className="sv-panel sv-stage" aria-label="Analysis">
                  {busy ? (
                    <ProgressCard
                      stage={busy.stage}
                      progress={busy.progress}
                      filename={source?.file.name ?? ""}
                      onCancel={() => abortRef.current?.()}
                    />
                  ) : error ? (
                    <>
                      <ErrorCard title={error.title} message={error.message} headingId="sv-error-h">
                        <button type="button" className="sv-btn sv-btn-primary" onClick={analyze} disabled={!source?.pageBlob}>
                          Try again
                        </button>
                        <button type="button" className="sv-btn" onClick={reset}>
                          Choose another file
                        </button>
                      </ErrorCard>
                      <SampleGallery
                        samples={samples}
                        loadError={samplesError}
                        onPick={pickSample}
                        onRetry={loadSamples}
                        heading="Explore an example instead"
                      />
                    </>
                  ) : source ? (
                    <div className="sv-ready">
                      <span className="sv-state-icon"><FileIcon /></span>
                      <h2 id="sv-source-h" tabIndex={-1} className="sv-state-title">
                        Ready to analyze
                      </h2>
                      <p>
                        <strong>{source.file.name}</strong>
                        <br />
                        <span className="sv-hint">{formatBytes(source.file.size)}</span>
                      </p>

                      {source.pdf && source.pdf.pageCount > 1 && (
                        <div role="group" aria-label="Choose PDF page" className="sv-pager">
                          <button type="button" className="sv-btn" onClick={() => changePage(source.page - 1)} disabled={source.page <= 1}>
                            Previous
                          </button>
                          <label className="sv-pager-field">
                            Page
                            <input
                              type="number"
                              min={1}
                              max={source.pdf.pageCount}
                              value={source.page}
                              onChange={(e) => changePage(Number(e.target.value))}
                              aria-describedby="sv-pager-hint"
                            />
                            <span id="sv-pager-hint">of {source.pdf.pageCount}</span>
                          </label>
                          <button type="button" className="sv-btn" onClick={() => changePage(source.page + 1)} disabled={source.page >= source.pdf.pageCount}>
                            Next
                          </button>
                        </div>
                      )}

                      <button type="button" className="sv-btn sv-btn-primary sv-btn-lg" onClick={analyze} disabled={!source.pageBlob}>
                        Make it accessible
                      </button>
                      {source.pdf && source.pdf.pageCount > 1 && (
                        <p className="sv-hint">One page is analyzed at a time, so the description stays precise.</p>
                      )}
                    </div>
                  ) : null}
                </section>
              )}
            </div>
          </div>
        )}
      </main>

      <footer className="sv-footer">
        <p>
          SonoVision · built for Ryze Hacks 2026. Press <kbd>?</kbd> for keyboard shortcuts.
        </p>
      </footer>

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </>
  );
}

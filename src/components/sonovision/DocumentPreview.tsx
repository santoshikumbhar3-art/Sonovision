"use client";

import { useState } from "react";
import { FitIcon, ZoomInIcon, ZoomOutIcon } from "./Icons";

interface Props {
  src: string | null;
  alt: string;
  caption: string;
  headingId: string;
}

const STEPS = [100, 150, 200, 300];

/** Visual copy of the source, with zoom for low-vision users. The accessible version lives beside it. */
export function DocumentPreview({ src, alt, caption, headingId }: Props) {
  const [zoom, setZoom] = useState(0);
  const pct = STEPS[zoom];

  return (
    <section className="sv-panel sv-doc" aria-labelledby={headingId}>
      <div className="sv-panel-head">
        <h2 id={headingId} className="sv-panel-title">
          Original document
        </h2>
        <div role="group" aria-label="Zoom" className="sv-btn-row sv-zoom">
          <button type="button" className="sv-btn sv-btn-icon" onClick={() => setZoom((z) => Math.max(0, z - 1))} disabled={zoom === 0} aria-label="Zoom out">
            <ZoomOutIcon />
          </button>
          <span className="sv-zoom-value" aria-live="polite">{pct}%</span>
          <button type="button" className="sv-btn sv-btn-icon" onClick={() => setZoom((z) => Math.min(STEPS.length - 1, z + 1))} disabled={zoom === STEPS.length - 1} aria-label="Zoom in">
            <ZoomInIcon />
          </button>
          <button type="button" className="sv-btn sv-btn-icon" onClick={() => setZoom(0)} disabled={zoom === 0} aria-label="Fit to panel">
            <FitIcon />
          </button>
        </div>
      </div>
      <figure className="sv-figure">
        {/* tabIndex lets keyboard users scroll a zoomed image */}
        <div className="sv-figure-scroll" tabIndex={zoom > 0 ? 0 : -1} role="group" aria-label="Document image, scrollable">
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element -- blob: and local URLs, not optimizable
            <img src={src} alt={alt} style={{ width: `${pct}%` }} data-testid="doc-preview" />
          ) : (
            <div className="sv-skeleton" role="status">Rendering preview…</div>
          )}
        </div>
        <figcaption>{caption}</figcaption>
      </figure>
    </section>
  );
}

"use client";

import type { SampleItem } from "@/lib/sonovision/api";

interface Props {
  samples: SampleItem[] | null;
  loadError: string | null;
  onPick: (s: SampleItem) => void;
  onRetry: () => void;
  heading?: string;
}

export function SampleGallery({ samples, loadError, onPick, onRetry, heading = "Or try a ready-made example" }: Props) {
  return (
    <section aria-labelledby="sv-samples-h" className="sv-samples">
      <h2 id="sv-samples-h" className="sv-eyebrow">
        {heading}
      </h2>
      {loadError ? (
        <p className="sv-notice">
          Examples couldn’t be loaded. {loadError}{" "}
          <button type="button" className="sv-link-btn" onClick={onRetry}>
            Try again
          </button>
        </p>
      ) : !samples ? (
        <p className="sv-hint" role="status">Loading examples…</p>
      ) : (
        <ul className="sv-sample-list">
          {samples.map((s) => (
            <li key={s.id}>
              <button type="button" className="sv-sample" onClick={() => onPick(s)}>
                {/* eslint-disable-next-line @next/next/no-img-element -- tiny local SVG thumbnails */}
                <img src={s.previewUrl} alt="" width={96} height={72} loading="lazy" />
                <span className="sv-sample-name">{s.name}</span>
                <span className="sv-sample-meta">{s.tree.diagramType} · {Object.keys(s.tree.nodes).length} parts</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

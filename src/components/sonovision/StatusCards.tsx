"use client";

import { AlertIcon, Wave } from "./Icons";

export function ErrorCard({
  title,
  message,
  headingId,
  children,
}: {
  title: string;
  message: string;
  headingId: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="sv-state sv-state-error" data-testid="error-card">
      <span className="sv-state-icon"><AlertIcon /></span>
      {/* Focus is moved here on failure so assistive tech reads it. Not a live region, to avoid double speech. */}
      <h2 id={headingId} tabIndex={-1} className="sv-state-title">{title}</h2>
      <p>{message}</p>
      {children && <div className="sv-btn-row sv-state-actions">{children}</div>}
    </div>
  );
}

export function ProgressCard({
  stage,
  progress,
  filename,
  onCancel,
}: {
  stage: "reading" | "uploading" | "analyzing";
  progress: number;
  filename: string;
  onCancel?: () => void;
}) {
  const label =
    stage === "reading"
      ? "Reading your PDF"
      : stage === "uploading"
        ? "Uploading"
        : "Analyzing the diagram";
  const detail =
    stage === "analyzing"
      ? "The AI is describing every part. This usually takes 5 to 20 seconds."
      : stage === "uploading"
        ? `${Math.round(progress * 100)}% sent`
        : "Preparing the page.";

  return (
    <div className="sv-state sv-state-loading" data-testid="progress-card">
      <span className="sv-state-icon sv-pulse"><Wave size={40} /></span>
      <h2 className="sv-state-title">{label}…</h2>
      <p className="sv-hint">{filename}</p>
      {/* No value = indeterminate, which is honest while the model is working. */}
      <progress
        className="sv-progress"
        aria-label={label}
        max={1}
        value={stage === "uploading" ? progress : undefined}
      />
      <p>{detail}</p>
      {onCancel && (
        <button type="button" className="sv-btn" onClick={onCancel}>
          Cancel
        </button>
      )}
    </div>
  );
}

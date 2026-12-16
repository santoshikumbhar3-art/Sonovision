"use client";

import { useId, useRef, useState } from "react";
import { ACCEPT, MAX_BYTES, formatBytes } from "@/lib/sonovision/fileValidation";
import { UploadIcon } from "./Icons";

interface Props {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  error?: string | null;
}

/**
 * The visible drop area is a <label> for a real <input type="file">, so keyboard
 * and screen-reader users get the native picker with no custom widget to break.
 */
export function UploadZone({ onFiles, disabled, error }: Props) {
  const inputId = useId();
  const hintId = useId();
  const errId = useId();
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0); // dragenter/leave fire for every child element

  const pick = (list: FileList | null) => {
    if (list && list.length) onFiles(Array.from(list));
  };

  return (
    <div>
      <label
        htmlFor={inputId}
        className="sv-drop"
        data-dragging={dragging || undefined}
        data-disabled={disabled || undefined}
        data-invalid={Boolean(error) || undefined}
        onDragEnter={(e) => {
          e.preventDefault();
          depth.current++;
          setDragging(true);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={() => {
          depth.current = Math.max(0, depth.current - 1);
          if (depth.current === 0) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          depth.current = 0;
          setDragging(false);
          if (!disabled) pick(e.dataTransfer.files);
        }}
      >
        <span className="sv-drop-icon">
          <UploadIcon />
        </span>
        <span className="sv-drop-title">{dragging ? "Release to upload" : "Drop a PDF or image here"}</span>
        <span className="sv-drop-sub">
          or <span className="sv-link-like">choose a file</span> from your device
        </span>
        <input
          id={inputId}
          data-testid="file-input"
          className="sv-visually-hidden"
          type="file"
          accept={ACCEPT}
          disabled={disabled}
          aria-describedby={`${hintId}${error ? ` ${errId}` : ""}`}
          aria-invalid={Boolean(error) || undefined}
          onChange={(e) => {
            pick(e.target.files);
            e.target.value = ""; // allow re-selecting the same file
          }}
        />
      </label>
      <p id={hintId} className="sv-hint sv-drop-hint">
        PDF, PNG, JPG or WebP · up to {formatBytes(MAX_BYTES)} · one diagram or page at a time
      </p>
      {error && (
        <p id={errId} className="sv-field-error" data-testid="upload-error">
          {error}
        </p>
      )}
    </div>
  );
}

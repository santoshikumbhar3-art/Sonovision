/** Mirrors the limits enforced by POST /api/analyze so users get instant feedback. */
export const MAX_BYTES = 8 * 1024 * 1024;
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const PDF_TYPE = "application/pdf";
export const ACCEPT = [...IMAGE_TYPES, PDF_TYPE].join(",");

export type FileValidation =
  | { ok: true; kind: "image" | "pdf" }
  | { ok: false; message: string };

const EXT_TO_TYPE: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  pdf: PDF_TYPE,
};

export function resolveMime(file: Pick<File, "name" | "type">): string {
  if (file.type) return file.type === "image/jpg" ? "image/jpeg" : file.type;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return EXT_TO_TYPE[ext] ?? "";
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} bytes`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function validateFile(file: Pick<File, "name" | "type" | "size">): FileValidation {
  if (file.size === 0) return { ok: false, message: `"${file.name}" is empty. Choose a file that has content.` };
  const mime = resolveMime(file);
  const isImage = (IMAGE_TYPES as readonly string[]).includes(mime);
  if (!isImage && mime !== PDF_TYPE) {
    return {
      ok: false,
      message: `"${file.name}" is not supported. Use a PDF, PNG, JPG or WebP file.`,
    };
  }
  if (file.size > MAX_BYTES) {
    return {
      ok: false,
      message: `"${file.name}" is ${formatBytes(file.size)}. The limit is ${formatBytes(MAX_BYTES)}.`,
    };
  }
  return { ok: true, kind: isImage ? "image" : "pdf" };
}

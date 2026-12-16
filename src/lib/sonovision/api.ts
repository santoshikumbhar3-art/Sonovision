import type { DiagramTree } from "@/types/diagram";

export interface SampleItem {
  id: string;
  name: string;
  previewUrl: string;
  tree: DiagramTree;
}

export interface AnalyzeSuccess {
  ok: true;
  tree: DiagramTree;
  cacheHit: boolean;
  modelUsed: string | null;
  qualityFlags: string[];
}

export interface AnalyzeFailure {
  ok: false;
  /** "aborted" = user cancelled; "network" = request never completed. */
  reason: "aborted" | "network" | "timeout" | "rate_limited" | "rejected" | "fallback";
  message: string;
  /** Only set for reason === "fallback" (HTTP 200, tree: null). */
  fallbackReason?: string;
}

export type AnalyzeResult = AnalyzeSuccess | AnalyzeFailure;

export interface AnalyzeHandle {
  promise: Promise<AnalyzeResult>;
  abort: () => void;
}

const CLIENT_TIMEOUT_MS = 60_000;

export async function fetchSamples(signal?: AbortSignal): Promise<SampleItem[]> {
  const res = await fetch("/api/samples", { signal });
  if (!res.ok) throw new Error(`Samples request failed (${res.status}).`);
  const data: unknown = await res.json();
  if (!Array.isArray(data)) throw new Error("Samples response was not a list.");
  return data as SampleItem[];
}

/**
 * POST /api/analyze as multipart/form-data. XHR is used (not fetch) because it
 * is the only way to observe upload progress.
 */
export function analyzeFile(
  file: Blob,
  filename: string,
  onUploadProgress: (fraction: number) => void,
  onUploadDone: () => void,
): AnalyzeHandle {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<AnalyzeResult>((resolve) => {
    xhr.open("POST", "/api/analyze");
    xhr.responseType = "json";
    xhr.timeout = CLIENT_TIMEOUT_MS;

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onUploadProgress(e.loaded / e.total);
    };
    xhr.upload.onload = () => {
      onUploadProgress(1);
      onUploadDone();
    };
    xhr.onabort = () => resolve({ ok: false, reason: "aborted", message: "Analysis cancelled." });
    xhr.ontimeout = () =>
      resolve({ ok: false, reason: "timeout", message: "The analysis took too long and was stopped." });
    xhr.onerror = () =>
      resolve({
        ok: false,
        reason: "network",
        message: "Could not reach the SonoVision server. Check your connection and try again.",
      });
    xhr.onload = () => {
      const body = (xhr.response ?? {}) as Record<string, unknown>;
      if (xhr.status === 429) {
        return resolve({
          ok: false,
          reason: "rate_limited",
          message: "Too many requests right now. Wait a minute and try again.",
        });
      }
      if (xhr.status !== 200) {
        const msg = typeof body.error === "string" ? body.error : `Server returned ${xhr.status}.`;
        return resolve({ ok: false, reason: "rejected", message: msg });
      }
      if (body.fallback || !body.tree) {
        return resolve({
          ok: false,
          reason: "fallback",
          fallbackReason: typeof body.fallbackReason === "string" ? body.fallbackReason : undefined,
          message: "I could not analyze this image",
        });
      }
      resolve({
        ok: true,
        tree: body.tree as DiagramTree,
        cacheHit: Boolean(body.cacheHit),
        modelUsed: typeof body.modelUsed === "string" ? body.modelUsed : null,
        qualityFlags: Array.isArray(body.qualityFlags) ? (body.qualityFlags as string[]) : [],
      });
    };

    const form = new FormData();
    form.append("file", file, filename);
    xhr.send(form);
  });
  return { promise, abort: () => xhr.abort() };
}

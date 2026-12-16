/**
 * Client-side PDF handling. The backend rejects multi-page PDFs, so we render
 * the chosen page to a PNG here (as the README instructs) and send that.
 * pdfjs-dist is loaded lazily so it never ships in the main bundle.
 */
import type { PDFDocumentProxy } from "pdfjs-dist";

let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;

async function loadPdfjs() {
  pdfjsPromise ??= import("pdfjs-dist").then((mod) => {
    mod.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url,
    ).toString();
    return mod;
  });
  return pdfjsPromise;
}

export interface LoadedPdf {
  doc: PDFDocumentProxy;
  pageCount: number;
}

export async function loadPdf(file: File): Promise<LoadedPdf> {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  try {
    const doc = await pdfjs.getDocument({ data }).promise;
    return { doc, pageCount: doc.numPages };
  } catch (err) {
    const name = (err as { name?: string })?.name;
    if (name === "PasswordException") {
      throw new Error("This PDF is password protected. Remove the password and try again.");
    }
    throw new Error("This PDF could not be read. It may be damaged.");
  }
}

/** Render one page (1-based) to a PNG blob, capped to ~2000px on the long edge. */
export async function renderPdfPage(doc: PDFDocumentProxy, pageNumber: number): Promise<Blob> {
  const page = await doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(2, 2000 / Math.max(base.width, base.height));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser could not create a drawing surface for the PDF.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, canvas, viewport }).promise;
  page.cleanup();

  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Could not convert the PDF page to an image."))),
      "image/png",
    ),
  );
}

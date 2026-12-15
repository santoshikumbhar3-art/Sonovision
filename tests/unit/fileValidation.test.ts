import { describe, expect, it } from "vitest";
import { MAX_BYTES, formatBytes, resolveMime, validateFile } from "@/lib/sonovision/fileValidation";

const f = (name: string, type: string, size = 1000) => ({ name, type, size });

describe("validateFile", () => {
  it.each([
    ["a.png", "image/png", "image"],
    ["a.jpg", "image/jpeg", "image"],
    ["a.jpeg", "image/jpg", "image"],
    ["a.webp", "image/webp", "image"],
    ["a.pdf", "application/pdf", "pdf"],
  ])("accepts %s", (name, type, kind) => {
    expect(validateFile(f(name, type))).toEqual({ ok: true, kind });
  });

  it("falls back to the extension when the browser gives no MIME type", () => {
    expect(resolveMime(f("scan.PDF", ""))).toBe("application/pdf");
    expect(validateFile(f("scan.png", ""))).toEqual({ ok: true, kind: "image" });
  });

  it.each([["notes.txt", "text/plain"], ["pic.gif", "image/gif"], ["doc.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"], ["noext", ""]])(
    "rejects %s with a helpful message",
    (name, type) => {
      const r = validateFile(f(name, type));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message).toMatch(/PDF, PNG, JPG or WebP/);
    },
  );

  it("rejects empty files", () => {
    const r = validateFile(f("a.png", "image/png", 0));
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.message).toMatch(/empty/);
  });

  it("enforces the backend's 8MB limit exactly", () => {
    expect(validateFile(f("a.png", "image/png", MAX_BYTES)).ok).toBe(true);
    const r = validateFile(f("a.png", "image/png", MAX_BYTES + 1));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/8\.0 MB/);
  });

  it("formats sizes", () => {
    expect(formatBytes(512)).toBe("512 bytes");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
  });
});

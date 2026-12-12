import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import samplesData from "@/data/samples.json";
import { mathToSpeech } from "@/lib/mathToSpeech";
import { qualityCheck } from "@/lib/qualityCheck";
import { validateTree } from "@/lib/validateTree";
import type { DiagramNode, DiagramTree } from "@/types/diagram";

export const maxDuration = 60;

const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "application/pdf",
]);
const TIMEOUT_MS = 20_000;
const RATE_LIMIT_MAX = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;

type FallbackReason = "timeout" | "invalid_tree" | "gemini_error" | "bad_image";

interface SampleItem {
  id: string;
  name: string;
  previewUrl: string;
  tree: DiagramTree;
}

const samples = samplesData as unknown as SampleItem[];
const memoryCache = new Map<string, DiagramTree>();
const rateLimitMap = new Map<string, number[]>();

const SYSTEM_PROMPT = `You are an accessibility expert describing STEM diagrams, equations, and PDFs for a blind or low-vision student.
Convert the uploaded file into a hierarchical JSON node tree.
Rules:
- Hierarchical nodes, max depth 4, max 20 nodes total.
- Every node "label" must be under 8 words.
- Every node "description" must be 1 to 2 clear, natural spoken sentences (strictly between 5 and 45 words).
- Include "spatialHint" using concrete positions (e.g. "top left", "right of the equals sign", "below the fraction bar"). Siblings under the same parent MUST NEVER share the same spatialHint.
- NO math symbols or LaTeX anywhere in the output (^, _, \\, $, {, }). Speak every equation fully in natural English words.
- For math: break equations into drillable sub-expressions (numerator, denominator, each term, radicand, etc.) with depth up to 4 and at least 6 nodes total. Never create filler nodes like "the left side variable"; every leaf node must add new mathematical meaning.
- For charts/graphs: ALWAYS state axis names, units, overall trend, and key max/min values.
- For flowcharts: describe branch conditions explicitly (e.g., "if yes, goes to...").
- For circuits: describe components and connections in order along the path.
- Ensure rootId exists in nodes, every child id exists in nodes, and there are no orphan nodes or cycles (cycles are only allowed if diagramType is "biology").`;

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    diagramType: {
      type: Type.STRING,
      enum: ["flowchart", "chart", "math", "circuit", "biology", "other"],
    },
    summary: { type: Type.STRING },
    rootId: { type: Type.STRING },
    nodes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          label: { type: Type.STRING },
          description: { type: Type.STRING },
          spatialHint: { type: Type.STRING },
          children: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ["id", "label", "description", "children"],
      },
    },
  },
  required: ["title", "diagramType", "summary", "rootId", "nodes"],
};

interface GeminiRawTree {
  title: string;
  diagramType: DiagramTree["diagramType"];
  summary: string;
  rootId: string;
  nodes: DiagramNode[];
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const timestamps = (rateLimitMap.get(ip) ?? []).filter(
    (t) => now - t < RATE_LIMIT_WINDOW_MS
  );
  if (timestamps.length >= RATE_LIMIT_MAX) {
    rateLimitMap.set(ip, timestamps);
    return false;
  }
  timestamps.push(now);
  rateLimitMap.set(ip, timestamps);
  return true;
}

function countPdfPages(buf: Buffer): number {
  const text = buf.toString("latin1");
  const matches = text.match(/\/Type\s*\/Page\b(?!s)/g);
  return matches ? matches.length : 1;
}

function toDiagramTree(raw: GeminiRawTree): DiagramTree {
  const isMath = raw.diagramType === "math";
  const nodesRecord: Record<string, DiagramNode> = {};
  for (const node of raw.nodes ?? []) {
    nodesRecord[node.id] = {
      id: node.id,
      label: mathToSpeech(node.label, isMath),
      description: mathToSpeech(node.description, isMath),
      ...(node.spatialHint ? { spatialHint: node.spatialHint } : {}),
      children: Array.isArray(node.children) ? node.children : [],
    };
  }
  return {
    title: mathToSpeech(raw.title, isMath),
    diagramType: raw.diagramType,
    summary: mathToSpeech(raw.summary, isMath),
    rootId: raw.rootId,
    nodes: nodesRecord,
  };
}

function fallbackResponse(reason: FallbackReason, startTime: number) {
  console.warn(
    `[POST /api/analyze] fallback=true reason=${reason} duration=${Date.now() - startTime}ms`
  );
  return NextResponse.json({
    tree: samples[0].tree,
    fallback: true,
    fallbackReason: reason,
  });
}

async function callGeminiWithTimeout(
  ai: GoogleGenAI,
  model: string,
  base64Data: string,
  mimeType: string,
  extraInstruction?: string
): Promise<DiagramTree> {
  const prompt = extraInstruction
    ? `${SYSTEM_PROMPT}\n\nFix these issues from the previous attempt:\n${extraInstruction}`
    : SYSTEM_PROMPT;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await Promise.race([
      ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              { text: prompt },
              { inlineData: { data: base64Data, mimeType } },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA,
        },
      }),
      new Promise<never>((_, reject) =>
        controller.signal.addEventListener("abort", () =>
          reject(new Error("TIMEOUT"))
        )
      ),
    ]);

    const text = response.text;
    if (!text) {
      throw new Error("Empty response from Gemini");
    }
    const parsed = JSON.parse(text) as GeminiRawTree;
    return toDiagramTree(parsed);
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(request: Request) {
  const startTime = Date.now();
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const noCache = request.headers.get("x-no-cache") === "1";
  const skipRateLimit = noCache && process.env.NODE_ENV !== "production";

  if (!skipRateLimit && !checkRateLimit(ip)) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Maximum 30 requests per minute." },
      { status: 429 }
    );
  }

  let fileBuffer: Buffer;
  let mimeType: string;

  const contentType = request.headers.get("content-type") ?? "";

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      if (!file || !(file instanceof File)) {
        return NextResponse.json(
          { error: 'Missing "file" field in multipart/form-data.' },
          { status: 400 }
        );
      }
      mimeType = file.type;
      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        return NextResponse.json(
          {
            error: `Unsupported file type "${mimeType}". Allowed: PNG, JPG, WebP, PDF.`,
          },
          { status: 400 }
        );
      }
      if (file.size > MAX_BYTES) {
        return NextResponse.json(
          { error: `File exceeds maximum size of 8MB (${file.size} bytes).` },
          { status: 400 }
        );
      }
      fileBuffer = Buffer.from(await file.arrayBuffer());
    } else if (contentType.includes("application/json")) {
      const body = (await request.json()) as {
        imageBase64?: string;
        mimeType?: string;
      };
      if (!body.imageBase64 || !body.mimeType) {
        return NextResponse.json(
          { error: 'JSON body must include "imageBase64" and "mimeType".' },
          { status: 400 }
        );
      }
      mimeType = body.mimeType;
      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        return NextResponse.json(
          {
            error: `Unsupported mimeType "${mimeType}". Allowed: PNG, JPG, WebP, PDF.`,
          },
          { status: 400 }
        );
      }
      const cleaned = body.imageBase64.replace(/^data:[^;]+;base64,/, "");
      fileBuffer = Buffer.from(cleaned, "base64");
      if (fileBuffer.length === 0) {
        return fallbackResponse("bad_image", startTime);
      }
      if (fileBuffer.length > MAX_BYTES) {
        return NextResponse.json(
          {
            error: `File exceeds maximum size of 8MB (${fileBuffer.length} bytes).`,
          },
          { status: 400 }
        );
      }
    } else {
      return NextResponse.json(
        { error: "Content-Type must be multipart/form-data or application/json." },
        { status: 400 }
      );
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid request payload." },
      { status: 400 }
    );
  }

  if (mimeType === "application/pdf" && countPdfPages(fileBuffer) > 1) {
    return NextResponse.json(
      {
        error:
          "Multi-page PDFs are not supported directly. Please send a single-page PDF or render the target page client-side with pdfjs-dist and send it as PNG.",
      },
      { status: 400 }
    );
  }

  const hash = createHash("sha256").update(fileBuffer).digest("hex");
  const cached = noCache ? undefined : memoryCache.get(hash);
  if (cached) {
    console.log(
      `[POST /api/analyze] cache=hit hash=${hash.slice(0, 8)} duration=${Date.now() - startTime}ms`
    );
    return NextResponse.json({ tree: cached, fallback: false, cacheHit: true, qualityFlags: [] });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";

  if (!apiKey) {
    return fallbackResponse("gemini_error", startTime);
  }

  const ai = new GoogleGenAI({ apiKey });
  const base64Data = fileBuffer.toString("base64");

  try {
    let tree = await callGeminiWithTimeout(ai, model, base64Data, mimeType);
    let validation = validateTree(tree);
    let quality = qualityCheck(tree);

    if (!validation.valid || !quality.ok) {
      const issues = [...validation.errors, ...quality.flags];
      console.warn(
        `[POST /api/analyze] First attempt flagged (${issues.join("; ")}), retrying once...`
      );
      tree = await callGeminiWithTimeout(
        ai,
        model,
        base64Data,
        mimeType,
        issues.join("; ")
      );
      validation = validateTree(tree);
      quality = qualityCheck(tree);
    }

    if (!validation.valid) {
      return fallbackResponse("invalid_tree", startTime);
    }

    if (!quality.ok) {
      console.warn(
        `[POST /api/analyze] Quality flags after retry: ${quality.flags.join("; ")}`
      );
    }

    memoryCache.set(hash, tree);
    console.log(
      `[POST /api/analyze] cache=miss success=true flags=${quality.flags.length} duration=${Date.now() - startTime}ms`
    );
    return NextResponse.json({
      tree,
      fallback: false,
      cacheHit: false,
      qualityFlags: quality.flags,
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.message === "TIMEOUT";
    return fallbackResponse(isTimeout ? "timeout" : "gemini_error", startTime);
  }
}

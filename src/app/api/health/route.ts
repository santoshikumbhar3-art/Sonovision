import { NextResponse } from "next/server";

export async function GET() {
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const hasKey = Boolean(process.env.GEMINI_API_KEY);
  return NextResponse.json({ ok: true, model, hasKey });
}

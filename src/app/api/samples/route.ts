import { NextResponse } from "next/server";
import samplesData from "@/data/samples.json";
import { validateTree } from "@/lib/validateTree";
import type { DiagramTree } from "@/types/diagram";

interface SampleItem {
  id: string;
  name: string;
  previewUrl: string;
  tree: DiagramTree;
}

const samples = samplesData as unknown as SampleItem[];

for (const sample of samples) {
  const result = validateTree(sample.tree);
  if (!result.valid) {
    throw new Error(`Invalid sample "${sample.id}": ${result.errors.join("; ")}`);
  }
}

export async function GET() {
  return NextResponse.json(samples);
}

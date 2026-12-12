import type { DiagramTree } from "@/types/diagram";

export interface QualityResult {
  ok: boolean;
  flags: string[];
}

const FORBIDDEN_SYMBOL_RE = /[\^_\\${}]/;

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function qualityCheck(tree: DiagramTree): QualityResult {
  const flags: string[] = [];
  const nodeEntries = Object.entries(tree.nodes);

  // (b) Math tree must have at least 6 nodes
  if (tree.diagramType === "math" && nodeEntries.length < 6) {
    flags.push(`Math tree has only ${nodeEntries.length} nodes (minimum 6 required).`);
  }

  // (b2) Chart tree must contain at least one node with a numeric value/word
  if (tree.diagramType === "chart") {
    const hasValue = nodeEntries.some(([, n]) =>
      /\d|\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|percent)\b/i.test(
        n.description || ""
      )
    );
    if (!hasValue) {
      flags.push("Chart tree must contain at least one node with a numeric value or unit.");
    }
  }

  // (b3) Reject generic-only descriptions
  const GENERIC_RE = /\b(asks a question|a box that|a shape that)\b/i;
  for (const [id, node] of nodeEntries) {
    if (GENERIC_RE.test(node.description || "")) {
      flags.push(`Node "${id}" description is too generic: "${node.description}".`);
    }
  }

  // (a) Siblings must never share the same spatialHint
  for (const [parentId, parent] of nodeEntries) {
    if (!Array.isArray(parent.children) || parent.children.length < 2) continue;
    const seenHints = new Map<string, string>();
    for (const childId of parent.children) {
      const child = tree.nodes[childId];
      if (!child?.spatialHint) continue;
      const norm = child.spatialHint.trim().toLowerCase();
      if (!norm) continue;
      if (seenHints.has(norm)) {
        flags.push(
          `Siblings "${seenHints.get(norm)}" and "${childId}" under "${parentId}" share spatialHint "${child.spatialHint}".`
        );
      } else {
        seenHints.set(norm, childId);
      }
    }
  }

  // (c) Description word count (5..45) and (d) Forbidden symbols
  for (const [id, node] of nodeEntries) {
    const wc = wordCount(node.description || "");
    if (wc < 5 || wc > 45) {
      flags.push(`Node "${id}" description has ${wc} words (must be 5-45).`);
    }
    if (FORBIDDEN_SYMBOL_RE.test(node.label || "")) {
      flags.push(`Node "${id}" label contains forbidden symbol/LaTeX: "${node.label}".`);
    }
    if (FORBIDDEN_SYMBOL_RE.test(node.description || "")) {
      flags.push(`Node "${id}" description contains forbidden symbol/LaTeX: "${node.description}".`);
    }
  }

  return {
    ok: flags.length === 0,
    flags,
  };
}

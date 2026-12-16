import { describe, expect, it } from "vitest";
import samples from "@/data/samples.json";
import type { DiagramTree } from "@/types/diagram";
import { buildRows, countNodes, findBackLinkTarget, fullText, maxDepth, moveText } from "@/lib/sonovision/treeNav";

const byId = (id: string) => (samples as unknown as { id: string; tree: DiagramTree }[]).find((s) => s.id === id)!.tree;
const bst = byId("binary-search-tree");
const water = byId("water-cycle");

describe("buildRows", () => {
  it("shows only the root when collapsed", () => {
    const rows = buildRows(bst, new Set());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ nodeId: "n50", level: 1, posInSet: 1, setSize: 1, hasChildren: true, expanded: false });
  });

  it("reveals children with correct level / posinset / setsize when expanded", () => {
    const rows = buildRows(bst, new Set(["n50"]));
    expect(rows.map((r) => r.nodeId)).toEqual(["n50", "n30", "n70"]);
    expect(rows[1]).toMatchObject({ level: 2, posInSet: 1, setSize: 2, parentKey: "n50" });
    expect(rows[2]).toMatchObject({ level: 2, posInSet: 2, setSize: 2 });
  });

  it("is depth-first and remembers nested expansion", () => {
    const rows = buildRows(bst, new Set(["n50", "n50/n30"]));
    expect(rows.map((r) => r.nodeId)).toEqual(["n50", "n30", "n20", "n40", "n70"]);
    expect(rows[2].level).toBe(3);
  });

  it("marks leaves as having no children", () => {
    const rows = buildRows(bst, new Set(["n50", "n50/n30"]));
    expect(rows.find((r) => r.nodeId === "n20")).toMatchObject({ hasChildren: false, expanded: false });
  });

  it("ignores expansion state of a leaf", () => {
    const rows = buildRows(bst, new Set(["n50", "n50/n30", "n50/n30/n20"]));
    expect(rows.find((r) => r.nodeId === "n20")!.expanded).toBe(false);
  });
});

describe("cyclic diagrams (water cycle)", () => {
  it("terminates and turns the return edge into a non-expandable loop row", () => {
    const open = new Set(["evaporation", "evaporation/condensation", "evaporation/condensation/precipitation", "evaporation/condensation/precipitation/collection"]);
    const rows = buildRows(water, open);
    expect(rows.map((r) => r.nodeId)).toEqual(["evaporation", "condensation", "precipitation", "collection", "evaporation"]);
    const loop = rows[4];
    expect(loop.backLinkTo).toBe("evaporation");
    expect(loop.hasChildren).toBe(false);
    expect(loop.key).toBe("evaporation/condensation/precipitation/collection/evaporation");
  });

  it("finds the ancestor row a loop points back to", () => {
    const open = new Set(["evaporation", "evaporation/condensation", "evaporation/condensation/precipitation", "evaporation/condensation/precipitation/collection"]);
    const rows = buildRows(water, open);
    expect(findBackLinkTarget(rows, rows[4])).toBe("evaporation");
    expect(findBackLinkTarget(rows, rows[0])).toBeNull();
  });

  it("maxDepth does not loop forever", () => {
    expect(maxDepth(water)).toBe(4);
  });
});

describe("spoken text", () => {
  it("moveText = label, description, and how many parts", () => {
    const row = buildRows(bst, new Set())[0];
    const t = moveText(row);
    expect(t).toContain("Root: 50.");
    expect(t).toContain(bst.nodes.n50.description);
    expect(t).toMatch(/2 parts, closed\.$/);
  });

  it("moveText says Open when expanded", () => {
    const row = buildRows(bst, new Set(["n50"]))[0];
    expect(moveText(row)).toMatch(/Open, 2 parts\.$/);
  });

  it("fullText adds location and child names; leaves are called end points", () => {
    const rows = buildRows(bst, new Set(["n50", "n50/n30"]));
    expect(fullText(bst, rows[0])).toContain("Location: Top center.");
    expect(fullText(bst, rows[0])).toContain("It has 2 parts: Left Child: 30, Right Child: 70.");
    const leaf = rows.find((r) => r.nodeId === "n20")!;
    expect(fullText(bst, leaf)).toContain("end point");
  });

  it("counts nodes", () => {
    expect(countNodes(bst)).toBe(7);
    expect(maxDepth(bst)).toBe(3);
  });
});

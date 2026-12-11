export interface DiagramNode {
  id: string;
  label: string;
  description: string;
  spatialHint?: string;
  children: string[];
}

export interface DiagramTree {
  title: string;
  diagramType: "flowchart" | "chart" | "math" | "circuit" | "biology" | "other";
  summary: string;
  rootId: string;
  nodes: Record<string, DiagramNode>;
}

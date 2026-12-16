import type { DiagramNode, DiagramTree } from "@/types/diagram";

/**
 * One visible line of the tree. A node reachable by several paths (or a cycle,
 * allowed for "biology" diagrams) is represented once per path, so `key` is the
 * path of node ids and NOT the node id.
 */
export interface TreeRow {
  key: string;
  nodeId: string;
  node: DiagramNode;
  /** 1-based, matches aria-level. */
  level: number;
  parentKey: string | null;
  posInSet: number;
  setSize: number;
  hasChildren: boolean;
  expanded: boolean;
  /** Child that points back at one of its own ancestors (a loop). Not expandable. */
  backLinkTo: string | null;
}

const SEP = "/";

export const rowKey = (parentKey: string | null, nodeId: string) =>
  parentKey ? `${parentKey}${SEP}${nodeId}` : nodeId;

/** Flatten the tree into the rows that are currently visible. */
export function buildRows(tree: DiagramTree, expanded: ReadonlySet<string>): TreeRow[] {
  const rows: TreeRow[] = [];

  const visit = (
    nodeId: string,
    parentKey: string | null,
    level: number,
    posInSet: number,
    setSize: number,
    ancestors: string[],
  ) => {
    const node = tree.nodes[nodeId];
    if (!node) return;
    const key = rowKey(parentKey, nodeId);
    const backLink = ancestors.includes(nodeId);
    const kids = backLink ? [] : node.children.filter((c) => tree.nodes[c]);
    const isOpen = kids.length > 0 && expanded.has(key);

    rows.push({
      key,
      nodeId,
      node,
      level,
      parentKey,
      posInSet,
      setSize,
      hasChildren: kids.length > 0,
      expanded: isOpen,
      backLinkTo: backLink ? nodeId : null,
    });

    if (isOpen) {
      kids.forEach((childId, i) =>
        visit(childId, key, level + 1, i + 1, kids.length, [...ancestors, nodeId]),
      );
    }
  };

  visit(tree.rootId, null, 1, 1, 1, []);
  return rows;
}

/** Key of the ancestor row a loop row points back to, if it is currently visible. */
export function findBackLinkTarget(rows: TreeRow[], row: TreeRow): string | null {
  if (!row.backLinkTo) return null;
  let key = row.parentKey;
  while (key) {
    const r = rows.find((x) => x.key === key);
    if (!r) return null;
    if (r.nodeId === row.backLinkTo) return r.key;
    key = r.parentKey;
  }
  return null;
}

export function countNodes(tree: DiagramTree): number {
  return Object.keys(tree.nodes).length;
}

export function maxDepth(tree: DiagramTree): number {
  const seen = new Set<string>();
  const walk = (id: string, d: number): number => {
    if (seen.has(id) || !tree.nodes[id]) return d - 1;
    seen.add(id);
    const kids = tree.nodes[id].children;
    return kids.length ? Math.max(...kids.map((k) => walk(k, d + 1))) : d;
  };
  return walk(tree.rootId, 1);
}

/** Spoken when a row is selected by moving onto it: what it is, then how to go deeper. */
export function moveText(row: TreeRow): string {
  const { node } = row;
  const parts = [`${node.label}.`, node.description];
  if (row.backLinkTo) parts.push("This loops back to an earlier step.");
  else if (row.hasChildren) {
    const n = node.children.length;
    parts.push(row.expanded ? `Open, ${n} parts.` : `${n} part${n === 1 ? "" : "s"}, closed.`);
  }
  return parts.join(" ");
}

/** Spoken when a row is explored (Enter) or repeated (Space): adds location and child names. */
export function fullText(tree: DiagramTree, row: TreeRow): string {
  const { node } = row;
  const parts = [`${node.label}.`];
  if (node.spatialHint) parts.push(`Location: ${node.spatialHint}.`);
  parts.push(node.description);
  if (row.backLinkTo) {
    parts.push(`This returns to ${node.label}, earlier in the loop. Press Enter to jump back to it.`);
  } else if (row.hasChildren) {
    const names = node.children.map((c) => tree.nodes[c]?.label).filter(Boolean);
    parts.push(
      `It has ${names.length} part${names.length === 1 ? "" : "s"}: ${names.join(", ")}.`,
    );
  } else {
    parts.push("This is an end point with no further parts.");
  }
  return parts.join(" ");
}

export function overviewText(tree: DiagramTree): string {
  return `${tree.title}. ${tree.summary}`;
}

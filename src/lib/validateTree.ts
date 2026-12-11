import type { DiagramTree } from "@/types/diagram";

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateTree(tree: DiagramTree): ValidationResult {
  const errors: string[] = [];

  if (!tree || typeof tree !== "object") {
    return { valid: false, errors: ["Tree must be an object."] };
  }

  if (!tree.nodes || typeof tree.nodes !== "object") {
    return { valid: false, errors: ["Tree.nodes must be a record."] };
  }

  const nodeIds = Object.keys(tree.nodes);
  if (nodeIds.length === 0) {
    errors.push("Tree.nodes must not be empty.");
  }

  if (!tree.rootId || !tree.nodes[tree.rootId]) {
    errors.push(`rootId "${tree.rootId}" does not exist in nodes.`);
  }

  for (const [id, node] of Object.entries(tree.nodes)) {
    if (!Array.isArray(node.children)) {
      errors.push(`Node "${id}" children must be an array.`);
      continue;
    }
    for (const childId of node.children) {
      if (!tree.nodes[childId]) {
        errors.push(`Node "${id}" references missing child "${childId}".`);
      }
    }
  }

  if (tree.rootId && tree.nodes[tree.rootId]) {
    const visited = new Set<string>();
    const inStack = new Set<string>();
    const allowCycles = tree.diagramType === "biology";

    const dfs = (currentId: string) => {
      visited.add(currentId);
      inStack.add(currentId);

      const node = tree.nodes[currentId];
      if (node && Array.isArray(node.children)) {
        for (const childId of node.children) {
          if (!tree.nodes[childId]) continue;
          if (!visited.has(childId)) {
            dfs(childId);
          } else if (!allowCycles && inStack.has(childId)) {
            errors.push(`Cycle detected involving node "${childId}".`);
          }
        }
      }

      inStack.delete(currentId);
    };

    dfs(tree.rootId);

    for (const id of nodeIds) {
      if (!visited.has(id)) {
        errors.push(`Orphan node "${id}" is not reachable from rootId "${tree.rootId}".`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

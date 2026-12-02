export function findLayoutNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findLayoutNode(child, id);
    if (found) return found;
  }
  return null;
}

export function paneHeaderMod(node) {
  if (node?.content?.pane?.header?.content?.mod) return node.content.pane.header.content.mod;
  for (const child of node?.children ?? []) {
    const found = paneHeaderMod(child);
    if (found) return found;
  }
  return null;
}

type SourceNode = { type: string; value?: string; children?: readonly SourceNode[] };

function allText(node: SourceNode): string {
  return node.value ?? (node.children ?? []).map(allText).join('');
}

export function sourceText(node: SourceNode | undefined): string {
  if (node === undefined) {
    return '';
  }
  return allText(node).replace(/\n$/, '');
}

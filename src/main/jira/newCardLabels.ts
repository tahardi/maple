export function newCardLabels(summary: string): string[] {
  return summary.trim().startsWith('[TEST]') ? ['needs-refinement', 'test-card'] : ['needs-refinement'];
}

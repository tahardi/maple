import type { Card } from '../types/jira/card';

function cardLine(card: Card): string {
  const blockers = card.blockedBy.filter((b) => b.status !== 'Done').map((b) => b.key);
  const notes = [...card.labels, ...(blockers.length > 0 ? [`blocked by ${blockers.join(', ')}`] : [])];
  return [card.key, card.status, card.epic?.summary ?? '-', notes.join(', ') || '-', card.summary].join(' | ');
}

export function directionPrompt(jiraKey: string, direction: string, cards: readonly Card[], plan: string): string {
  const goal = direction.replace(/\s+/g, ' ').trim();
  return [
    `My new direction for ${jiraKey}: ${goal}`,
    '',
    `These are the open ${jiraKey} cards in the active sprint and the backlog, one per line ` +
      '(key | status | epic | labels and blockers | summary):',
    ...cards.map(cardLine),
    '',
    'Judge each card against my direction from its line alone. Run jira.py get only on a card whose line leaves you ' +
      'unsure, and never read the others. Sort every card into one of four groups: start now (fits the direction and ' +
      'can start in parallel right now, considering blockers, the parallelizable label, needs-taylor cards, and what ' +
      'is In Progress or In Review), keep (fits, leave as is), rework (still wanted but must change for the ' +
      'direction), and drop (no longer wanted, will be deleted). Give one line of reasoning per card in rework and ' +
      'drop. Then list, in plain sentences, the new cards the direction needs that no card covers. Change nothing in ' +
      'Jira.',
    '',
    `After that, write one line for each rework card in the form MAPLE-REWORK: <key> [${plan}] and one line for each ` +
      `drop card in the form MAPLE-DROP: <key> [${plan}], each on its own line with nothing else on it, and with ` +
      `[${plan}] copied exactly. End your answer with exactly one line in this format and nothing after it: ` +
      'MAPLE-BATCH: KEY-1, KEY-2 (or MAPLE-BATCH: none).',
  ].join('\n');
}

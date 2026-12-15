import type { Assignee } from '@shared/types/jira/assignee';

type Props = { pick: string; options: readonly Assignee[]; onPick: (pick: string) => void };

export function AssigneeFilter({ pick, options, onPick }: Props) {
  return (
    <select
      aria-label="Filter by assignee"
      value={pick}
      onChange={(e) => {
        onPick(e.target.value);
      }}
    >
      <option value="everyone">Everyone</option>
      {options.map((person) => (
        <option key={person.accountId} value={person.accountId}>
          {person.name}
        </option>
      ))}
      <option value="unassigned">Unassigned</option>
    </select>
  );
}

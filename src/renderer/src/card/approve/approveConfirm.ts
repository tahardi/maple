type ApproveConfirmInput = {
  prs: readonly { label: string; headSha: string }[];
  undecided: number;
  unviewed: number;
};

type ApproveConfirm = { title: string; body: string; danger: boolean };

export function approveConfirm({ prs, undecided, unviewed }: ApproveConfirmInput): ApproveConfirm {
  const warnings = [
    ...(undecided > 0 ? [`${String(undecided)} ${undecided === 1 ? 'finding' : 'findings'} not decided.`] : []),
    ...(unviewed > 0 ? [`${String(unviewed)} changed ${unviewed === 1 ? 'file' : 'files'} not viewed.`] : []),
  ];
  const named = prs.map((pr) => `${pr.label} at ${pr.headSha.slice(0, 7)}`).join(', ');
  return {
    title: `Approve & merge ${prs.length === 1 ? (prs[0]?.label ?? '') : `${String(prs.length)} PRs`}?`,
    body: [...warnings, `Approves and merges ${named}.`].join(' '),
    danger: warnings.length > 0,
  };
}

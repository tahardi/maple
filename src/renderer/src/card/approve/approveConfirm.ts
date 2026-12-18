type ApproveConfirmInput = {
  prs: readonly { label: string; headSha: string }[];
  unviewed: number;
};

type ApproveConfirm = { title: string; body: string; danger: boolean };

export function approveConfirm({ prs, unviewed }: ApproveConfirmInput): ApproveConfirm {
  const warnings = unviewed > 0 ? [`${String(unviewed)} changed ${unviewed === 1 ? 'file' : 'files'} not viewed.`] : [];
  const named = prs.map((pr) => `${pr.label} at ${pr.headSha.slice(0, 7)}`).join(', ');
  return {
    title: `Approve & merge ${prs.length === 1 ? (prs[0]?.label ?? '') : `${String(prs.length)} PRs`}?`,
    body: [...warnings, `Approves and merges ${named}.`].join(' '),
    danger: warnings.length > 0,
  };
}

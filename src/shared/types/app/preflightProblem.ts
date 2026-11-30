export type PreflightProblem = {
  tool: 'claude' | 'gh' | 'git' | 'tmux' | 'jq' | 'ssh' | 'gh-auth' | 'jira-env' | 'claude-trust';
  message: string;
};

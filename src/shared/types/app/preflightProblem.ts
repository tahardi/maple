export type PreflightProblem = {
  tool: 'claude' | 'gh' | 'git' | 'tmux' | 'ssh' | 'gh-auth' | 'jira-env' | 'claude-trust';
  message: string;
};

export type InstructionsTarget = {
  readCommits(): Promise<{ instructions: string | null; main: string | null }>;
  installBeta(sha: string): Promise<void>;
  restoreMain(): Promise<void>;
};

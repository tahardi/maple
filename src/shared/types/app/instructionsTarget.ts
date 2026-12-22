export type InstructionsTarget = {
  readCommits(): Promise<{ instructions: string | null; main: string | null }>;
  installVibe(sha: string): Promise<void>;
  restoreMain(): Promise<void>;
};

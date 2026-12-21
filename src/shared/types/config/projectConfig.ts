export type ProjectConfig = {
  name: string;
  jiraKey: string;
  jiraBoardId: number;
  plannerDir: string;
  repo: string;
  otherRepos: string[];
  direction?: string;
};

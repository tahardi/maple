type XenaVmVersions = { xena: string; dotclaude: string; claudeCode: string };

export type XenaStatus = { red: boolean; reasons: string[]; checkedAt: string; vmVersions?: XenaVmVersions };

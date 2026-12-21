type XenaVmVersions = { xena: string; dotclaude: string; claudeCode: string };
type XenaVmRecipe = { ok: boolean; detail: string };

export type XenaStatus = {
  red: boolean;
  reasons: string[];
  checkedAt: string;
  vmVersions?: XenaVmVersions;
  vmRecipe?: XenaVmRecipe;
};

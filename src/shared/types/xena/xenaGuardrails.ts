export type XenaGuardrails = {
  vm: Record<string, unknown> | null;
  hosts: string[];
  tokenHosts: string[];
  alwaysHosts: string[];
  errors: string[];
};

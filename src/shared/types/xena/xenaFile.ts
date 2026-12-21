export const XENA_FILES = ['audit', 'backup', 'inventory', 'github-app'] as const;

export type XenaFile = (typeof XENA_FILES)[number];

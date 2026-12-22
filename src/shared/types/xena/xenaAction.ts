export const XENA_ACTIONS = ['update', 'start', 'stop'] as const;

export type XenaAction = (typeof XENA_ACTIONS)[number];

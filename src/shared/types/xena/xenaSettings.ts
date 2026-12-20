import type { XenaFile } from './xenaFile';

type XenaFileSettings = { exists: boolean; settings: Record<string, unknown> | null; error: string | null };

export type XenaSettings = { files: Partial<Record<XenaFile, XenaFileSettings>>; error: string | null };

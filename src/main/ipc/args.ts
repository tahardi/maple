import { PROJECT_KEY } from '@shared/jira/projectKey';
import { z } from 'zod';

export const tabIdArg = z.string().min(1).max(100);
export const projectKeyArg = z.string().regex(PROJECT_KEY);
export const cardKeyArg = z.string().regex(/^[A-Z][A-Z0-9]+-\d+$/);
export const sizeArg = z.number().int().min(1).max(10_000);

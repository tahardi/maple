import type { ActionConfig } from '../types/config/actionConfig';
import { syncPrompt } from './syncPrompt';

export const DEFAULT_ACTIONS: readonly ActionConfig[] = [
  { label: 'Address review', prompt: '/card {key}' },
  { label: 'Merge main', prompt: syncPrompt('{key}') },
];

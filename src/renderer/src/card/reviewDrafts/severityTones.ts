import type { Severity } from '@shared/types/reviews/severity';
import type { Tone } from '@renderer/shell/blocks/tone';

export const SEVERITY_TONES: Record<Severity, Tone | 'neutral'> = { high: 'danger', medium: 'warning', low: 'neutral' };

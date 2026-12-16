import type { ChannelKind } from './mapleApi';
import type { Fetched } from '../types/app/fetched';
import type { Unsubscribe } from '../types/app/unsubscribe';
import type { DecisionInput } from '../types/findings/decisionInput';
import type { FindingsFile } from '../types/findings/findingsFile';
import type { Severity } from '../types/findings/severity';
import type { ReviewDrafts } from '../types/reviews/reviewDrafts';

export type FindingsApi = {
  get(tabId: string): Promise<Fetched<FindingsFile>>;
  drafts(tabId: string): Promise<Fetched<ReviewDrafts>>;
  decide(tabId: string, findingId: string, fingerprint: string, decision: DecisionInput | null): Promise<void>;
  override(tabId: string, findingId: string, fingerprint: string, severity: Severity | null): Promise<void>;
  apply(tabId: string): Promise<void>;
  onChanged(cb: () => void): Unsubscribe;
};

export const FINDINGS_CHANNELS = {
  get: 'invoke',
  drafts: 'invoke',
  decide: 'invoke',
  override: 'invoke',
  apply: 'invoke',
  onChanged: 'event',
} as const satisfies { [M in keyof FindingsApi]: ChannelKind };

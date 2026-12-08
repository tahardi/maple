import type { PrInfo } from '@shared/types/github/prInfo';
import { Badge } from '../../shell/blocks/Badge';
import type { Tone } from '../../shell/blocks/tone';
import { CiBadge } from '../CiBadge';
import { prLabel } from '../prLabel';

const STATES: Record<PrInfo['state'], { label: string; tone: Tone | 'neutral' }> = {
  OPEN: { label: 'Open', tone: 'success' },
  MERGED: { label: 'Merged', tone: 'info' },
  CLOSED: { label: 'Closed', tone: 'neutral' },
};

export function OtherPrs({ prs, shownUrl }: { prs: readonly PrInfo[]; shownUrl: string | null }) {
  return prs
    .filter((pr) => pr.url !== shownUrl)
    .map((pr) => (
      <span key={pr.url}>
        <a href={pr.url} target="_blank" rel="noreferrer" title="Open on GitHub">
          {prLabel(pr)}
        </a>{' '}
        <Badge tone={STATES[pr.state].tone}>{STATES[pr.state].label}</Badge>
        {pr.state === 'OPEN' && <CiBadge pr={pr} reviewError={null} />}
      </span>
    ));
}

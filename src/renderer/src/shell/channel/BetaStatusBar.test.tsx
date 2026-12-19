import { render, screen } from '@testing-library/react';
import { useMaple } from '@renderer/store';
import { RELEASE_CHANNEL } from '@renderer/testing/fakeMaple';
import { BetaStatusBar } from './BetaStatusBar';

describe('BetaStatusBar', () => {
  beforeEach(() => {
    useMaple.setState(useMaple.getInitialState(), true);
  });

  test('renders nothing on a release build', () => {
    // given
    useMaple.setState({ channel: RELEASE_CHANNEL });
    // when
    const { container } = render(<BetaStatusBar />);
    // then
    expect(container).toBeEmptyDOMElement();
  });

  test('names the commit, build time, and the warning on a beta build', () => {
    // given
    const built = '2026-12-19T10:00:00.000Z';
    useMaple.setState({ channel: { ...RELEASE_CHANNEL, channel: 'beta', sha: 'abc1234', built } });
    // when
    render(<BetaStatusBar />);
    // then
    expect(screen.getByRole('status')).toHaveTextContent(
      `Running in Vibe mode abc1234, built ${new Date(built).toLocaleString()}. ` +
        'Unreviewed code runs on this desktop with your full access.',
    );
  });
});

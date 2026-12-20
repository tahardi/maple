import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

  test.each([
    { where: 'Maple (H)', host: true, want: 'Vibe mode: unreviewed code with your full access.' },
    { where: 'the VM', host: false, want: 'Vibe mode: unreviewed code, inside the VM.' },
  ])('says the code is unreviewed and what it can reach in $where', ({ host, want }) => {
    // given
    useMaple.setState({ channel: { ...RELEASE_CHANNEL, channel: 'beta', host } });
    // when
    render(<BetaStatusBar />);
    // then
    expect(screen.getByRole('status').textContent).toBe(want);
  });

  test('asks to merge main into Vibemode', async () => {
    // given
    useMaple.setState({ channel: { ...RELEASE_CHANNEL, channel: 'beta', host: true } });
    render(<BetaStatusBar />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Merge main into Vibemode' }));
    // then
    expect(useMaple.getState().mergeMainRequests).toBe(1);
  });
});

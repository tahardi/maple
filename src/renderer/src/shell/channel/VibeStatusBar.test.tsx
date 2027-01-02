import { render, screen } from '@testing-library/react';
import { useMaple } from '@renderer/store';
import { RELEASE_CHANNEL } from '@renderer/testing/fakeMaple';
import { VibeStatusBar } from './VibeStatusBar';

describe('VibeStatusBar', () => {
  beforeEach(() => {
    useMaple.setState(useMaple.getInitialState(), true);
  });

  test('renders nothing on a release build', () => {
    // given
    useMaple.setState({ channel: RELEASE_CHANNEL });
    // when
    const { container } = render(<VibeStatusBar />);
    // then
    expect(container).toBeEmptyDOMElement();
  });

  test.each([
    { where: 'Maple (H)', host: true, text: 'Vibemode: unreviewed code with your full access.' },
    { where: 'the VM', host: false, text: 'Vibemode: unreviewed code, inside the VM.' },
  ])('says the code is unreviewed and what it can reach in $where', ({ host, text }) => {
    // given
    useMaple.setState({ channel: { ...RELEASE_CHANNEL, channel: 'vibe', host } });
    // when
    render(<VibeStatusBar />);
    // then
    expect(screen.getByRole('status').textContent).toBe(text);
  });

  test('has no merge button', () => {
    // given
    useMaple.setState({ channel: { ...RELEASE_CHANNEL, channel: 'vibe', host: true } });
    // when
    render(<VibeStatusBar />);
    // then
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

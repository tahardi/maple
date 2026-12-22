import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

  test('asks to merge main into Vibemode', async () => {
    // given
    useMaple.setState({ channel: { ...RELEASE_CHANNEL, channel: 'vibe', host: true } });
    render(<VibeStatusBar />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Merge main into Vibemode' }));
    // then
    expect(useMaple.getState().mergeMainRequests).toBe(1);
  });

  test('shows the merge is starting', () => {
    // given
    useMaple.setState({
      channel: { ...RELEASE_CHANNEL, channel: 'vibe', host: true },
      mergeMainStatus: 'starting',
    });
    // when
    render(<VibeStatusBar />);
    // then
    const button = screen.getByRole('button', { name: 'Starting merge…' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
  });

  test.each([
    { status: 'merging' as const, reason: 'A merge is already running.' },
    { status: 'restarting' as const, reason: 'Maple is restarting.' },
  ])('says why it cannot merge while $status', ({ status, reason }) => {
    // given
    useMaple.setState({ channel: { ...RELEASE_CHANNEL, channel: 'vibe', host: true }, mergeMainStatus: status });
    // when
    render(<VibeStatusBar />);
    // then
    const button = screen.getByRole('button', { name: 'Merge main into Vibemode' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(reason);
    expect(screen.getByText(reason)).toBeVisible();
  });
});

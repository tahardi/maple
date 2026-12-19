import type { ChannelInfo } from '@shared/types/app/channelInfo';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMaple } from '@renderer/store';
import { fakeMaple, RELEASE_CHANNEL } from '@renderer/testing/fakeMaple';
import { ChannelMenu } from './ChannelMenu';

const BETA: ChannelInfo = { ...RELEASE_CHANNEL, channel: 'beta' };
const WARNING = "Beta runs unreviewed code on this desktop with your full access. Xena's walls don't cover it.";

function setup(channel: ChannelInfo, switchChannel = vi.fn(() => Promise.resolve())) {
  fakeMaple({ app: { switchChannel } });
  useMaple.setState(useMaple.getInitialState(), true);
  useMaple.setState({ channel });
  render(<ChannelMenu />);
  return { switchChannel };
}

const trigger = () => screen.getByRole('button', { name: /^(Release|Beta)/ });

describe('ChannelMenu', () => {
  test('labels the button Release 0.1.0 on a release build', () => {
    // when
    setup(RELEASE_CHANNEL);
    // then
    expect(trigger()).toHaveTextContent('Release 0.1.0');
  });

  test('labels the button Beta · abc1234 on a beta build', () => {
    // when
    setup(BETA);
    // then
    expect(trigger()).toHaveTextContent('Beta · abc1234');
  });

  test('shows the beta warning as text in the open menu', async () => {
    // given
    setup(RELEASE_CHANNEL);
    // when
    await userEvent.click(trigger());
    // then
    expect(screen.getByRole('menu')).toHaveTextContent(WARNING);
  });

  test('shows why the other channel is unavailable as visible text', async () => {
    // given
    setup({ ...BETA, switchable: false, reason: 'No release installed. Run make install.' });
    // when
    await userEvent.click(trigger());
    // then
    const release = screen.getByRole('menuitemradio', { name: /Release/ });
    expect(release).toBeDisabled();
    expect(release).not.toHaveAttribute('title');
    expect(screen.getByText('No release installed. Run make install.')).toBeVisible();
  });

  test('asks to confirm before switching to beta', async () => {
    // given
    const { switchChannel } = setup(RELEASE_CHANNEL);
    await userEvent.click(trigger());
    // when
    await userEvent.click(screen.getByRole('menuitemradio', { name: /Beta/ }));
    // then
    const dialog = screen.getByRole('dialog', { name: 'Switch to beta' });
    expect(dialog).toHaveTextContent(
      "Maple closes and reopens as beta after building it. Sessions keep running in this machine's tmux " +
        'server and come back. Beta runs unreviewed code on this desktop with your full access.',
    );
    expect(switchChannel).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Build and switch to beta' }));
    expect(switchChannel).toHaveBeenCalledWith('beta');
  });

  test('asks to confirm before switching to release', async () => {
    // given
    const { switchChannel } = setup(BETA);
    await userEvent.click(trigger());
    // when
    await userEvent.click(screen.getByRole('menuitemradio', { name: /Release/ }));
    // then
    expect(screen.getByRole('dialog', { name: 'Switch to release' })).toBeInTheDocument();
    expect(switchChannel).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Switch to release' }));
    expect(switchChannel).toHaveBeenCalledWith('release');
  });

  test('shows Building beta… while the switch runs and the error when it fails', async () => {
    // given
    let fail: (err: Error) => void = () => undefined;
    const switchChannel = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          fail = reject;
        }),
    );
    setup(RELEASE_CHANNEL, switchChannel);
    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole('menuitemradio', { name: /Beta/ }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Build and switch to beta' }));
    const building = screen.getByRole('button', { name: 'Building beta…' });
    fail(new Error('building beta: make: *** [build] Error 2'));
    // then
    expect(building).toBeDisabled();
    expect(await screen.findByRole('alert')).toHaveTextContent('building beta: make: *** [build] Error 2');
    expect(trigger()).toHaveTextContent('Release 0.1.0');
  });
});

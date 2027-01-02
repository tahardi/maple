import type { ChannelInfo } from '@shared/types/app/channelInfo';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMaple } from '@renderer/store';
import { fakeMaple, RELEASE_CHANNEL } from '@renderer/testing/fakeMaple';
import { ChannelMenu } from './ChannelMenu';

const VIBE: ChannelInfo = { ...RELEASE_CHANNEL, channel: 'vibe' };
const WARNING = "Vibemode runs unreviewed code on this desktop with your full access. Xena's walls don't cover it.";

function setup(info: ChannelInfo, switchChannel = vi.fn(() => Promise.resolve())) {
  const channel = vi.fn(() => Promise.resolve(info));
  fakeMaple({ app: { switchChannel, channel } });
  useMaple.setState(useMaple.getInitialState(), true);
  useMaple.setState({ channel: info });
  render(<ChannelMenu />);
  return { switchChannel, channel };
}

const trigger = () => screen.getByRole('button', { name: /^(Release|Vibe)/ });

describe('ChannelMenu', () => {
  test('labels the button Release 0.1.0 on a release build', () => {
    // when
    setup(RELEASE_CHANNEL);
    // then
    expect(trigger()).toHaveTextContent('Release 0.1.0');
  });

  test('labels the button Vibe · abc1234 on a vibe build', () => {
    // when
    setup(VIBE);
    // then
    expect(trigger()).toHaveTextContent('Vibe · abc1234');
  });

  test('shows the vibe warning as text in the open menu', async () => {
    // given
    setup(RELEASE_CHANNEL);
    // when
    await userEvent.click(trigger());
    // then
    expect(screen.getByRole('menu')).toHaveTextContent(WARNING);
  });

  test('describes Vibemode', async () => {
    // given
    setup(RELEASE_CHANNEL);
    // when
    await userEvent.click(trigger());
    // then
    const row = screen.getByRole('menuitemradio', { name: /Vibemode/ });
    expect(row).toHaveTextContent('Unreviewed changes from vibe sessions');
  });

  test('in the VM the vibe warning says the code runs inside the VM, not with full access', async () => {
    // given
    setup({ ...RELEASE_CHANNEL, host: false });
    // when
    await userEvent.click(trigger());
    // then
    const menu = screen.getByRole('menu');
    expect(menu).toHaveTextContent('Vibemode runs unreviewed code inside the VM.');
    expect(menu).not.toHaveTextContent('full access');
  });

  test('in the VM the Switch to Vibemode confirm says the code runs inside the VM', async () => {
    // given
    setup({ ...RELEASE_CHANNEL, host: false });
    await userEvent.click(trigger());
    // when
    await userEvent.click(screen.getByRole('menuitemradio', { name: /Vibemode/ }));
    // then
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(
      "Maple puts Vibemode's instructions in the VM, builds Vibemode there, opens it in the VM viewer, then " +
        'closes. Touch your YubiKey when asked. Sessions keep running in the VM. Vibemode runs unreviewed code ' +
        'inside the VM.',
    );
    expect(dialog).not.toHaveTextContent('full access');
  });

  test('shows why the other channel is unavailable as visible text', async () => {
    // given
    setup({ ...VIBE, switchable: false, reason: 'No release installed. Run make install.' });
    // when
    await userEvent.click(trigger());
    // then
    const release = screen.getByRole('menuitemradio', { name: /Release/ });
    expect(release).toBeDisabled();
    expect(release).not.toHaveAttribute('title');
    expect(screen.getByText('No release installed. Run make install.')).toBeVisible();
  });

  test('asks to confirm before switching to vibe', async () => {
    // given
    const { switchChannel } = setup(RELEASE_CHANNEL);
    await userEvent.click(trigger());
    // when
    await userEvent.click(screen.getByRole('menuitemradio', { name: /Vibemode/ }));
    // then
    const dialog = screen.getByRole('dialog', { name: 'Switch to Vibemode?' });
    expect(dialog).toHaveTextContent(
      "Maple closes and reopens as Vibemode after building it. Sessions keep running in this machine's tmux " +
        'server and come back. Vibemode runs unreviewed code on this desktop with your full access.',
    );
    expect(within(dialog).getByRole('button', { name: 'Build and switch to Vibemode' })).toBeInTheDocument();
    expect(switchChannel).not.toHaveBeenCalled();
  });

  test('asks to confirm before switching to release', async () => {
    // given
    const { switchChannel } = setup(VIBE);
    await userEvent.click(trigger());
    // when
    await userEvent.click(screen.getByRole('menuitemradio', { name: /Release/ }));
    // then
    const dialog = screen.getByRole('dialog', { name: 'Switch to release?' });
    expect(within(dialog).getByRole('button', { name: 'Switch to release' })).toBeInTheDocument();
    expect(switchChannel).not.toHaveBeenCalled();
  });

  test.each([
    { from: RELEASE_CHANNEL, pick: /Vibemode/, confirm: 'Build and switch to Vibemode', want: 'vibe' },
    { from: VIBE, pick: /Release/, confirm: 'Switch to release', want: 'release' },
  ])('confirming switches to $want', async ({ from, pick, confirm, want }) => {
    // given
    const { switchChannel } = setup(from);
    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole('menuitemradio', { name: pick }));
    // when
    await userEvent.click(screen.getByRole('button', { name: confirm }));
    // then
    expect(switchChannel).toHaveBeenCalledWith(want);
  });

  test('cancelling the dialog does not switch', async () => {
    // given
    const { switchChannel } = setup(RELEASE_CHANNEL);
    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole('menuitemradio', { name: /Vibemode/ }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    // then
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(switchChannel).not.toHaveBeenCalled();
  });

  test('picking the channel already running closes the menu without a dialog', async () => {
    // given
    const { switchChannel } = setup(RELEASE_CHANNEL);
    await userEvent.click(trigger());
    // when
    await userEvent.click(screen.getByRole('menuitemradio', { name: /Release/ }));
    // then
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(switchChannel).not.toHaveBeenCalled();
  });

  test('reloads the channel info when the menu opens', async () => {
    // given
    const unavailable = { ...VIBE, switchable: false, reason: 'No release installed. Run make install.' };
    const { channel } = setup(unavailable);
    channel.mockResolvedValue(VIBE);
    // when
    await userEvent.click(trigger());
    // then
    expect(await screen.findByRole('menuitemradio', { name: /Release/ })).toBeEnabled();
    expect(screen.queryByText('No release installed. Run make install.')).not.toBeInTheDocument();
  });

  test('shows Building Vibemode… while the switch runs and the error when it fails', async () => {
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
    await userEvent.click(screen.getByRole('menuitemradio', { name: /Vibemode/ }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Build and switch to Vibemode' }));
    const building = screen.getByRole('button', { name: 'Building Vibemode…' });
    fail(new Error('building vibe: make: *** [build] Error 2'));
    // then
    expect(building).toBeDisabled();
    expect(await screen.findByRole('alert')).toHaveTextContent('building vibe: make: *** [build] Error 2');
    expect(trigger()).toHaveTextContent('Release 0.1.0');
  });

  test('a release build has no merge item', async () => {
    // given
    setup(RELEASE_CHANNEL);
    // when
    await userEvent.click(trigger());
    // then
    expect(screen.queryByRole('menuitem', { name: 'Merge main into Vibemode' })).not.toBeInTheDocument();
  });

  test('the merge item asks to merge main into Vibemode and closes the menu', async () => {
    // given
    setup(VIBE);
    await userEvent.click(trigger());
    // when
    await userEvent.click(screen.getByRole('menuitem', { name: 'Merge main into Vibemode' }));
    // then
    expect(useMaple.getState().mergeMainRequests).toBe(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  test.each([
    { status: 'starting' as const, reason: 'A merge is starting.' },
    { status: 'merging' as const, reason: 'A merge is already running.' },
    { status: 'restarting' as const, reason: 'Maple is restarting.' },
  ])('the merge item says why it cannot merge while $status', async ({ status, reason }) => {
    // given
    setup(VIBE);
    useMaple.setState({ mergeMainStatus: status });
    // when
    await userEvent.click(trigger());
    // then
    const item = screen.getByRole('menuitem', { name: 'Merge main into Vibemode' });
    expect(item).toBeDisabled();
    expect(item).toHaveAccessibleDescription(reason);
  });
});

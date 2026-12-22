import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeMaple } from '../../testing/fakeMaple';
import { Dialog } from '../blocks/Dialog';
import { SettingsLauncher } from './SettingsLauncher';

function setup() {
  let requested: () => void = () => undefined;
  fakeMaple({
    config: {
      onSettingsRequested: (cb) => {
        requested = cb;
        return () => undefined;
      },
    },
  });
  render(<SettingsLauncher />);
  const request = () => {
    act(() => {
      requested();
    });
  };
  return { request };
}

describe('SettingsLauncher', () => {
  test('shows nothing until settings are requested', () => {
    // given
    setup();
    // when
    const dialog = screen.queryByRole('dialog');
    // then
    expect(dialog).not.toBeInTheDocument();
  });

  test('a settings request opens the dialog', () => {
    // given
    const { request } = setup();
    // when
    request();
    // then
    expect(screen.getByRole('dialog', { name: 'Settings' })).toBeInTheDocument();
  });

  test.each([
    { name: 'Cancel', close: async () => userEvent.click(await screen.findByRole('button', { name: 'Cancel' })) },
    {
      name: 'the cancel event (Escape)',
      close: () => fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true })),
    },
  ])('closing the dialog with $name hides it', async ({ close }) => {
    // given
    const { request } = setup();
    request();
    // when
    await close();
    // then
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('unmounting stops listening', () => {
    // given
    const stop = vi.fn();
    fakeMaple({ config: { onSettingsRequested: () => stop } });
    const { unmount } = render(<SettingsLauncher />);
    // when
    unmount();
    // then
    expect(stop).toHaveBeenCalledOnce();
  });

  test('a request while another dialog is open does nothing', () => {
    // given
    let requested: () => void = () => undefined;
    fakeMaple({
      config: {
        onSettingsRequested: (cb) => {
          requested = cb;
          return () => undefined;
        },
      },
    });
    render(
      <>
        <Dialog title="Other" onClose={vi.fn()}>
          <p>body</p>
        </Dialog>
        <SettingsLauncher />
      </>,
    );
    // when
    act(() => {
      requested();
    });
    // then
    expect(screen.queryByRole('dialog', { name: 'Settings' })).not.toBeInTheDocument();
  });
});

import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeMaple } from '../../testing/fakeMaple';
import { Dialog } from '../blocks/Dialog';
import { ProjectsLauncher } from './ProjectsLauncher';

describe('ProjectsLauncher', () => {
  test('a projects request opens the dialog and Close hides it', async () => {
    // given
    let requested: () => void = () => undefined;
    fakeMaple({
      config: {
        onProjectsRequested: (cb) => {
          requested = cb;
          return () => undefined;
        },
      },
    });
    render(<ProjectsLauncher />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // when
    act(() => {
      requested();
    });
    // then
    expect(screen.getByRole('dialog', { name: 'Projects' })).toBeInTheDocument();
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Close' }));
    // then
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('a request while another dialog is open does nothing', () => {
    // given
    let requested: () => void = () => undefined;
    fakeMaple({
      config: {
        onProjectsRequested: (cb) => {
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
        <ProjectsLauncher />
      </>,
    );
    // when
    act(() => {
      requested();
    });
    // then
    expect(screen.queryByRole('dialog', { name: 'Projects' })).not.toBeInTheDocument();
  });
});

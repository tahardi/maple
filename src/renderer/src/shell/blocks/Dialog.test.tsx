import { fireEvent, render, screen } from '@testing-library/react';
import { Dialog } from './Dialog';

describe('Dialog', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('opens as a modal named by its title', () => {
    // given
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    // when
    render(
      <Dialog title="Quit Maple" onClose={vi.fn()}>
        <p>Sessions are still working.</p>
      </Dialog>,
    );
    // then
    expect(showModal).toHaveBeenCalledOnce();
    expect(screen.getByRole('dialog', { name: 'Quit Maple' })).toHaveTextContent('Sessions are still working.');
  });

  test('the cancel event calls onClose and keeps the dialog open', () => {
    // given
    const onClose = vi.fn();
    render(
      <Dialog title="Quit Maple" onClose={onClose}>
        <p>body</p>
      </Dialog>,
    );
    const event = new Event('cancel', { cancelable: true });
    // when
    fireEvent(screen.getByRole('dialog'), event);
    // then
    expect(onClose).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
  });

  test.each([
    { name: 'a click outside it closes a dismissable dialog', dismissable: true, x: 500, closes: true },
    { name: 'a click inside it keeps a dismissable dialog open', dismissable: true, x: 0, closes: false },
    { name: 'a click outside it keeps a plain dialog open', dismissable: false, x: 500, closes: false },
  ])('$name', ({ dismissable, x, closes }) => {
    // given
    const onClose = vi.fn();
    render(
      <Dialog title="Projects" onClose={onClose} dismissable={dismissable}>
        <p>body</p>
      </Dialog>,
    );
    // when
    fireEvent.click(screen.getByRole('dialog'), { clientX: x, clientY: x });
    // then
    expect(onClose).toHaveBeenCalledTimes(closes ? 1 : 0);
  });

  test('a click on its content keeps a dismissable dialog open', () => {
    // given
    const onClose = vi.fn();
    render(
      <Dialog title="Projects" onClose={onClose} dismissable>
        <p>body</p>
      </Dialog>,
    );
    // when
    fireEvent.click(screen.getByText('body'), { clientX: 500, clientY: 500 });
    // then
    expect(onClose).not.toHaveBeenCalled();
  });

  test('focuses the element marked data-autofocus', () => {
    // given
    const children = (
      <>
        <button>First</button>
        <input aria-label="Title" data-autofocus />
      </>
    );
    // when
    render(
      <Dialog title="Report" onClose={vi.fn()}>
        {children}
      </Dialog>,
    );
    // then
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveFocus();
  });
});

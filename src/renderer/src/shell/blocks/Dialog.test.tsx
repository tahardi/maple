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

  test('stays open when a dialog inside it is cancelled', () => {
    // given
    const outer = vi.fn();
    const inner = vi.fn();
    render(
      <Dialog title="Outer" onClose={outer}>
        <Dialog title="Inner" onClose={inner}>
          x
        </Dialog>
      </Dialog>,
    );
    // when
    fireEvent(screen.getByRole('dialog', { name: 'Inner' }), new Event('cancel', { cancelable: true }));
    // then
    expect(inner).toHaveBeenCalledOnce();
    expect(outer).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'a click outside it closes a dismissable dialog', at: 500, props: { dismissable: true }, closes: 1 },
    { name: 'a click inside it keeps a dismissable dialog open', at: 0, props: { dismissable: true }, closes: 0 },
    { name: 'a click outside it keeps a plain dialog open', at: 500, props: {}, closes: 0 },
    {
      name: 'a click outside it keeps a busy dismissable dialog open',
      at: 500,
      props: { dismissable: true, busy: true },
      closes: 0,
    },
  ])('$name', ({ at, props, closes }) => {
    // given
    const onClose = vi.fn();
    render(
      <Dialog title="Projects" onClose={onClose} {...props}>
        <p>body</p>
      </Dialog>,
    );
    const dialog = screen.getByRole('dialog');
    const point = { clientX: at, clientY: at };
    // when
    fireEvent.mouseDown(dialog, point);
    fireEvent.click(dialog, point);
    // then
    expect(onClose).toHaveBeenCalledTimes(closes);
  });

  test('a click on its content keeps a dismissable dialog open', () => {
    // given
    const onClose = vi.fn();
    render(
      <Dialog title="Projects" onClose={onClose} dismissable>
        <p>body</p>
      </Dialog>,
    );
    const point = { clientX: 500, clientY: 500 };
    // when
    fireEvent.mouseDown(screen.getByText('body'), point);
    fireEvent.click(screen.getByText('body'), point);
    // then
    expect(onClose).not.toHaveBeenCalled();
  });

  test('a drag that starts on its content and ends outside keeps a dismissable dialog open', () => {
    // given
    const onClose = vi.fn();
    render(
      <Dialog title="Projects" onClose={onClose} dismissable>
        <input aria-label="Name" />
      </Dialog>,
    );
    // when
    fireEvent.mouseDown(screen.getByRole('textbox', { name: 'Name' }));
    fireEvent.click(screen.getByRole('dialog'), { clientX: 500, clientY: 500 });
    // then
    expect(onClose).not.toHaveBeenCalled();
  });
});

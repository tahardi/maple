import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { fakeMaple } from '../../../testing/fakeMaple';
import { PathInput } from './PathInput';

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return {
    promise,
    resolve: (value: T) => {
      resolve(value);
    },
  };
}

function Harness({ start }: { start: string }) {
  const [text, setText] = useState(start);
  return <PathInput id="model" kind="file" label="Model file" text={text} onText={setText} />;
}

const box = () => screen.getByRole('combobox');
const browse = () => screen.getByRole('button', { name: 'Browse for Model file' });
const offered = () => [...document.querySelectorAll('option')].map((option) => option.value);

describe('PathInput', () => {
  test('offers the entries of the folder being typed', async () => {
    // given
    const pathChoices = vi.fn((typed: string) => Promise.resolve(typed === '~/m' ? ['~/models/', '~/music/'] : []));
    fakeMaple({ config: { pathChoices } });
    render(<Harness start="" />);
    // when
    await userEvent.type(box(), '~/m');
    // then
    await waitFor(() => {
      expect(offered()).toEqual(['~/models/', '~/music/']);
    });
  });

  test('asks for suggestions when a filled field is focused', async () => {
    // given
    fakeMaple({ config: { pathChoices: (typed) => Promise.resolve([`${typed}/tiny.bin`]) } });
    render(<Harness start="~/models" />);
    // when
    await userEvent.click(box());
    // then
    await waitFor(() => {
      expect(offered()).toEqual(['~/models/tiny.bin']);
    });
  });

  test('clears the suggestions when a request fails', async () => {
    // given
    const pathChoices = vi.fn((typed: string) =>
      typed === '/a' ? Promise.resolve(['/a/']) : Promise.reject(new Error('listing: gone')),
    );
    fakeMaple({ config: { pathChoices } });
    render(<Harness start="" />);
    fireEvent.change(box(), { target: { value: '/a' } });
    await waitFor(() => {
      expect(offered()).toEqual(['/a/']);
    });
    // when
    fireEvent.change(box(), { target: { value: '/b' } });
    // then
    await waitFor(() => {
      expect(offered()).toEqual([]);
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('drops the answer to an older request', async () => {
    // given
    const older = deferred<string[]>();
    const pathChoices = vi.fn((typed: string) => (typed === '/a' ? older.promise : Promise.resolve(['/b/'])));
    fakeMaple({ config: { pathChoices } });
    render(<Harness start="" />);
    fireEvent.change(box(), { target: { value: '/a' } });
    fireEvent.change(box(), { target: { value: '/b' } });
    await waitFor(() => {
      expect(offered()).toEqual(['/b/']);
    });
    // when
    older.resolve(['/a/']);
    await older.promise;
    // then
    expect(offered()).toEqual(['/b/']);
  });

  test.each([
    { name: 'fills in the picked file', picked: '~/models/tiny.bin', want: '~/models/tiny.bin' },
    { name: 'keeps the text when the picker is cancelled', picked: null, want: '~/old.bin' },
  ])('$name', async ({ picked, want }) => {
    // given
    const pickPath = vi.fn(() => Promise.resolve(picked));
    fakeMaple({ config: { pickPath } });
    render(<Harness start="~/old.bin" />);
    // when
    await userEvent.click(browse());
    // then
    await waitFor(() => {
      expect(browse()).toBeEnabled();
    });
    expect(box()).toHaveValue(want);
    expect(pickPath).toHaveBeenCalledExactlyOnceWith('file', '~/old.bin');
  });

  test('hands a pick to the latest handler, and to none once it is gone', async () => {
    // given
    const picking = deferred<string | null>();
    fakeMaple({ config: { pickPath: () => picking.promise } });
    const [before, after] = [vi.fn(), vi.fn()];
    const props = { id: 'model', kind: 'file' as const, label: 'Model file', text: '' };
    const shown = render(<PathInput {...props} onText={before} />);
    const gone = render(<PathInput {...props} label="Old file" onText={before} />);
    await userEvent.click(browse());
    await userEvent.click(screen.getByRole('button', { name: 'Browse for Old file' }));
    shown.rerender(<PathInput {...props} onText={after} />);
    gone.unmount();
    // when
    picking.resolve('/m/tiny.bin');
    // then
    await waitFor(() => {
      expect(after).toHaveBeenCalledExactlyOnceWith('/m/tiny.bin');
    });
    expect(before).not.toHaveBeenCalled();
  });

  test('shows why the picker failed', async () => {
    // given
    fakeMaple({ config: { pickPath: () => Promise.reject(new Error('opening picker: no portal')) } });
    render(<Harness start="" />);
    // when
    await userEvent.click(browse());
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('opening picker: no portal');
    expect(browse()).toBeEnabled();
  });
});

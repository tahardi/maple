import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { fakeMaple } from '../../../testing/fakeMaple';
import { PathInput } from './PathInput';

function Harness({ start }: { start: string }) {
  const [text, setText] = useState(start);
  return <PathInput id="model" kind="file" label="Model file" text={text} onText={setText} />;
}

describe('PathInput', () => {
  test('offers the entries of the folder being typed', async () => {
    // given
    const pathChoices = vi.fn((typed: string) => Promise.resolve(typed === '~/m' ? ['~/models/', '~/music/'] : []));
    fakeMaple({ config: { pathChoices } });
    const { container } = render(<Harness start="" />);
    // when
    await userEvent.type(screen.getByRole('combobox'), '~/m');
    // then
    await waitFor(() => {
      expect([...container.querySelectorAll('option')].map((o) => o.value)).toEqual(['~/models/', '~/music/']);
    });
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
    await userEvent.click(screen.getByRole('button', { name: 'Browse for Model file' }));
    // then
    await waitFor(() => {
      expect(screen.getByRole('combobox')).toHaveValue(want);
    });
    expect(pickPath).toHaveBeenCalledWith('file', '~/old.bin');
  });
});

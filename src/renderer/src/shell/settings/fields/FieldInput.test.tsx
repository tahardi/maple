import { fireEvent, render, screen } from '@testing-library/react';
import { FieldInput } from './FieldInput';

describe('FieldInput', () => {
  test.each([
    { name: 'splits a comma list', kind: 'list' as const, typed: ' a, b ,, c ', want: ['a', 'b', 'c'] },
    { name: 'trims text', kind: 'text' as const, typed: '  ~/wts ', want: '~/wts' },
    { name: 'keeps a decimal number', kind: 'number' as const, typed: '0.8', want: 0.8 },
    { name: 'drops blank text', kind: 'text' as const, typed: '   ', want: undefined },
  ])('$name', ({ kind, typed, want }) => {
    // given
    const onChange = vi.fn();
    render(<FieldInput field={{ key: 'k', label: 'Field', kind }} value={undefined} onChange={onChange} />);
    // when
    fireEvent.change(screen.getByLabelText('Field'), { target: { value: typed } });
    // then
    expect(onChange).toHaveBeenCalledExactlyOnceWith(want);
  });

  test('shows every note a field has', () => {
    // given
    const field = { key: 'k', label: 'Field', kind: 'text' as const, required: true, restart: true, hint: 'In the VM' };
    // when
    render(<FieldInput field={field} value="a" onChange={vi.fn()} />);
    // then
    expect(screen.getByLabelText('Field')).toHaveAccessibleDescription('Required. Applies after restart. In the VM');
  });

  test('draws a multiline field as a text area holding its value', () => {
    // given
    const field = { key: 'k', label: 'Prompt', kind: 'text' as const, multiline: true };
    // when
    render(<FieldInput field={field} value="/card {key}" onChange={vi.fn()} />);
    // then
    const area = screen.getByLabelText('Prompt');
    expect(area.tagName).toBe('TEXTAREA');
    expect(area).toHaveValue('/card {key}');
  });
});

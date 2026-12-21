import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

  test.each([
    { name: 'down from the default', value: undefined, stepped: '-1', step: undefined, hint: '120', want: 119 },
    { name: 'up from the default', value: undefined, stepped: '1', step: undefined, hint: '120', want: 121 },
    { name: 'down from its own value', value: 77, stepped: '76', step: undefined, hint: '120', want: 76 },
    { name: 'by its own step from the default', value: undefined, stepped: '-1', step: 0.1, hint: '0.8', want: 0.7 },
    { name: 'by its own step from its value', value: 1.2, stepped: '2.2', step: 0.1, hint: '0.8', want: 1.3 },
    { name: 'from zero without a default', value: undefined, stepped: '1', step: undefined, hint: undefined, want: 1 },
  ])('the arrows count $name', ({ value, stepped, step, hint, want }) => {
    // given
    const onChange = vi.fn();
    const field = { key: 'k', label: 'Field', kind: 'number' as const, placeholder: hint, step };
    render(<FieldInput field={field} value={value} onChange={onChange} />);
    // when
    fireEvent.change(screen.getByLabelText('Field'), { target: { value: stepped } });
    // then
    expect(onChange).toHaveBeenCalledExactlyOnceWith(want);
    expect(screen.getByLabelText('Field')).toHaveValue(want);
  });

  test('keeps a typed 1 in an empty field that has a default', async () => {
    // given
    const onChange = vi.fn();
    const field = { key: 'k', label: 'Field', kind: 'number' as const, placeholder: '120' };
    render(<FieldInput field={field} value={undefined} onChange={onChange} />);
    // when
    await userEvent.type(screen.getByLabelText('Field'), '1');
    // then
    expect(onChange).toHaveBeenCalledExactlyOnceWith(1);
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

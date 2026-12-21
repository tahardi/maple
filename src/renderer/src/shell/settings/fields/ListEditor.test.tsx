import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { ListEditor } from './ListEditor';

const FIELDS = [
  { key: 'label', label: 'Label', kind: 'text' as const },
  { key: 'prompt', label: 'Prompt', kind: 'text' as const },
];

function Harness() {
  const [items, setItems] = useState<Record<string, unknown>[]>([{ label: 'One' }, { label: 'Two' }]);
  return <ListEditor items={items} fields={FIELDS} noun="button" newItem={{}} onChange={setItems} />;
}

describe('ListEditor', () => {
  test('keeps the text of the other items when one is removed', async () => {
    // given
    render(<Harness />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Remove One' }));
    // then
    expect(screen.queryByRole('group', { name: 'One' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Two' })).getByLabelText('Label')).toHaveValue('Two');
  });

  test('titles an item by its first text and keeps the focus while the title changes', async () => {
    // given
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Add button' }));
    const added = screen.getByRole('group', { name: 'New button 3' });
    // when
    await userEvent.type(within(added).getByLabelText('Prompt'), '/go');
    // then
    expect(added).toHaveAccessibleName('/go');
    expect(within(added).getByLabelText('Prompt')).toHaveFocus();
  });
});

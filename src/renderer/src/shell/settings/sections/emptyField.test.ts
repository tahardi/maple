import { emptyField } from './emptyField';

const whisper = { kind: 'whisper-cli', name: 'large', model: '/m' };

describe('emptyField', () => {
  test.each([
    {
      name: 'a transcriber field',
      error: 'saving config: transcribers.1.command: Invalid input',
      config: { transcribers: [{ ...whisper, command: '/w' }, whisper] },
      want: 'Dictation: large needs a value for whisper-cli program',
    },
    {
      name: 'a button field',
      error: 'saving config: actions.0.label: Invalid input',
      config: { actions: [{ prompt: '/go' }] },
      want: 'Card buttons: /go needs a value for Button label',
    },
    {
      name: 'a VM field',
      error: 'saving config: remote.keyPath: Invalid input',
      config: { remote: { host: 'vm' } },
      want: 'VM connection needs a value for SSH key',
    },
    {
      name: 'a single setting',
      error: 'saving config: worktreesDir: Invalid input',
      config: {},
      want: 'General needs a value for Worktrees folder',
    },
    {
      name: 'nothing when the refused field has a value',
      error: 'saving config: remote.host: Invalid string',
      config: { remote: { host: 'a b' } },
      want: null,
    },
    {
      name: 'nothing when the save was not authorized',
      error: 'authorizing settings change: not authorized',
      config: { actions: [{ label: '', prompt: '' }] },
      want: null,
    },
    {
      name: 'nothing for an error about a whole section',
      error: 'saving config: remote: remote is required',
      config: {},
      want: null,
    },
  ])('finds $name', ({ error, config, want }) => {
    // when
    const empty = emptyField(error, config);
    // then
    expect(empty).toBe(want);
  });
});

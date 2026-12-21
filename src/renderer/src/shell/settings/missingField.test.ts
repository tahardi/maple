import { missingField } from './missingField';

const whisper = { kind: 'whisper-cli', name: 'large', command: '/w', model: '/m' };
const remote = { host: 'vm', user: 'dev', keyPath: '~/k', knownHostsPath: '~/h' };

describe('missingField', () => {
  test.each([
    { name: 'nothing for a full config', draft: { transcribers: [whisper], remote }, want: null },
    { name: 'nothing for an unset config', draft: { remote: null }, want: null },
    {
      name: 'a transcriber field',
      draft: { transcribers: [whisper, { ...whisper, command: undefined }] },
      want: 'Dictation: large needs a value for whisper-cli program',
    },
    {
      name: 'a button field',
      draft: { actions: [{ prompt: '/go' }] },
      want: 'Card buttons: /go needs a value for Button label',
    },
    {
      name: 'a VM field',
      draft: { remote: { ...remote, keyPath: ' ' } },
      want: 'VM connection needs a value for SSH key',
    },
  ])('finds $name', ({ draft, want }) => {
    // when
    const missing = missingField(draft);
    // then
    expect(missing).toBe(want);
  });
});

const ONLY_SOUND_TAGS = /^(?:\([^()]*\) ?)+$/;

export function dictationText(raw: string): string {
  const text = raw
    .replace(/\s+/g, ' ')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
    .replace(/\[[A-Z_]+(?: [A-Z_]+)*\]/g, '')
    .replace(/ {2,}/g, ' ')
    .trim();
  return ONLY_SOUND_TAGS.test(text) ? '' : text;
}

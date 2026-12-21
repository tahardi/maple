export type TranscriberConfig = {
  name: string;
  kind: 'whisper-cli';
  command: string;
  model: string;
  ffmpeg: string;
  timeoutSeconds: number;
};

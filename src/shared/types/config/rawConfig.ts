export type RawConfig = {
  raw: Record<string, unknown> | null;
  error: string | null;
  inherited?: Record<string, unknown>;
};

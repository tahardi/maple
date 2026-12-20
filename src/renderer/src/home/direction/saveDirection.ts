function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function saveDirection(projectKey: string, direction: string): Promise<void> {
  const { raw, error } = await window.maple.config.raw();
  if (raw === null) {
    throw new Error(`saving direction: ${error ?? 'reading config'}`);
  }
  const projects = Array.isArray(raw.projects) ? raw.projects : [];
  const next = projects.map((p: unknown) => (isRecord(p) && p.jiraKey === projectKey ? { ...p, direction } : p));
  const failed = await window.maple.config.save({ ...raw, projects: next });
  if (failed !== null) {
    throw new Error(`saving direction: ${failed}`);
  }
}

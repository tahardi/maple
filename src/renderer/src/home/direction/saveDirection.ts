function isProject(value: unknown, projectKey: string): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && 'jiraKey' in value && value.jiraKey === projectKey;
}

export async function saveDirection(projectKey: string, direction: string): Promise<void> {
  const { raw, error } = await window.maple.config.raw();
  if (raw === null) {
    throw new Error(`saving direction: ${error ?? 'reading config'}`);
  }
  const projects: readonly unknown[] = Array.isArray(raw.projects) ? raw.projects : [];
  if (!projects.some((p) => isProject(p, projectKey))) {
    throw new Error(`saving direction: config.json does not list ${projectKey}`);
  }
  const next = projects.map((p) => (isProject(p, projectKey) ? { ...p, direction } : p));
  const failed = await window.maple.config.save({ ...raw, projects: next });
  if (failed !== null) {
    throw new Error(`saving direction: ${failed}`);
  }
}

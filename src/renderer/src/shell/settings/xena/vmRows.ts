export type Applies = 'update' | 'rebuild' | 'install';

export const APPLIES: Record<Applies, string> = {
  update: 'Applies with Update VM',
  rebuild: 'Needs a rebuild',
  install: 'Applies on make install',
};

export const VM_ROWS: readonly { path: readonly string[]; label: string; applies: Applies }[] = [
  { path: ['claude_code_version'], label: 'Claude Code version', applies: 'update' },
  { path: ['npm_version'], label: 'npm version', applies: 'update' },
  { path: ['git', 'name'], label: 'Git name', applies: 'update' },
  { path: ['git', 'email'], label: 'Git email', applies: 'update' },
  { path: ['repos'], label: 'Repos cloned into the VM', applies: 'update' },
  { path: ['cpus'], label: 'CPUs', applies: 'rebuild' },
  { path: ['memory_mib'], label: 'Memory (MiB)', applies: 'rebuild' },
  { path: ['disk_gib'], label: 'Disk (GiB)', applies: 'rebuild' },
  { path: ['image', 'url'], label: 'Base image', applies: 'rebuild' },
  { path: ['network', 'vm_address'], label: 'VM address', applies: 'rebuild' },
  { path: ['network', 'bridge_address'], label: 'Bridge address', applies: 'rebuild' },
  { path: ['grant', 'default_hours'], label: 'Cloud access hours by default', applies: 'install' },
  { path: ['grant', 'max_hours'], label: 'Most cloud access hours', applies: 'install' },
  { path: ['prompt_timeout_seconds'], label: 'Seconds to answer a new-website prompt', applies: 'install' },
  { path: ['proxy_port'], label: 'Proxy port', applies: 'install' },
];

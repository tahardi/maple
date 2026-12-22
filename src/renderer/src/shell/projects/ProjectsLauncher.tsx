import { useEffect, useState } from 'react';
import { ProjectsDialog } from './ProjectsDialog';

export function ProjectsLauncher() {
  const [open, setOpen] = useState(false);

  useEffect(
    () =>
      window.maple.config.onProjectsRequested(() => {
        if (document.querySelector('dialog[open]') === null) {
          setOpen(true);
        }
      }),
    [],
  );

  if (!open) {
    return null;
  }
  return (
    <ProjectsDialog
      onClose={() => {
        setOpen(false);
      }}
    />
  );
}

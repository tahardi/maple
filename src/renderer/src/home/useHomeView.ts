import { useState } from 'react';

export type HomeView = 'board' | 'backlog';

const storageKey = (projectKey: string) => `maple.homeView.${projectKey}`;

function load(projectKey: string): HomeView {
  try {
    return localStorage.getItem(storageKey(projectKey)) === 'backlog' ? 'backlog' : 'board';
  } catch {
    return 'board';
  }
}

export function useHomeView(projectKey: string): { view: HomeView; show: (view: HomeView) => void } {
  const [view, setView] = useState(() => load(projectKey));

  const show = (next: HomeView) => {
    setView(next);
    try {
      localStorage.setItem(storageKey(projectKey), next);
    } catch {
      return;
    }
  };

  return { view, show };
}

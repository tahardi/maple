import { createContext } from 'react';

export const RunCommand = createContext<((command: string) => void) | null>(null);

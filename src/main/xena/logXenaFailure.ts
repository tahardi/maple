import { appLogger } from '@main/app/log/log';

export function logXenaFailure(operation: string, error: string): void {
  appLogger.warn('xena', 'failed', { operation, error });
}

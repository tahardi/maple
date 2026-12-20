import { execInput, type ExecInput, type ExecResult } from '@main/util/execInput';

export type AnchorholdResult = ExecResult;

export type AnchorholdExec = ExecInput;

export const anchorholdExec: AnchorholdExec = execInput('anchorhold');

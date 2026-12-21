type XenaChange = { part: string; inPlace: boolean };

export type XenaCheck = { upToDate: boolean; needsRebuild: boolean; summary: string; changes: XenaChange[] };

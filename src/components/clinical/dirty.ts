/* Lets an editor tell the visit workspace that it holds unsaved input. */
import { useEffect } from 'react';

export type DirtyReporter = (dirty: boolean) => void;

/** Reports `dirty` while mounted and clears it on unmount. `report` must be stable. */
export function useReportDirty(report: DirtyReporter | undefined, dirty: boolean): void {
  useEffect(() => {
    report?.(dirty);
    return () => report?.(false);
  }, [report, dirty]);
}

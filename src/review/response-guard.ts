/**
 * A review response is only applicable to the snapshot that was sent.
 * If the local route was reset or changed while the request was in flight,
 * the UI must ignore the stale response and must not persist it.
 */
export function isReviewResponseApplicable(
  responseSnapshotId: string,
  currentSnapshotId: string | null,
): boolean {
  return currentSnapshotId !== null && responseSnapshotId === currentSnapshotId;
}

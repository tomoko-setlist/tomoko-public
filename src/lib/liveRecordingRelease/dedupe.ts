import type { LiveRecordingReleaseDetail } from "../setlistSearchDb/types";

export const dedupeLiveRecordingReleases = (
    releases: LiveRecordingReleaseDetail[],
): LiveRecordingReleaseDetail[] => {
    const seenReleaseIds = new Set<number>();
    return releases.filter((release) => {
        if (seenReleaseIds.has(release.releaseId)) return false;
        seenReleaseIds.add(release.releaseId);
        return true;
    });
};

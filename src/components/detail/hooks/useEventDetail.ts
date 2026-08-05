import { useEffect, useState } from "react";

import type { EventSetlistStructure } from "../../../lib/eventSetlistStructure";
import type {
    EventDetail,
    EventSongPerformanceTrend,
    LiveRecordingReleaseDetail,
    OfficialLiveVideoCueDetail,
    PerformerSummaryRow,
    SetlistSearchDb,
    StageDetail,
} from "../../../lib/setlistSearchDb/types";

type EventDetailState = {
    loading: boolean;
    error: string;
    event: EventDetail | null;
    stages: StageDetail[];
    performers: PerformerSummaryRow[];
    setlistStructure: EventSetlistStructure | null;
    performanceTrends: EventSongPerformanceTrend[];
    officialLiveVideoCues: OfficialLiveVideoCueDetail[];
    liveRecordingReleases: LiveRecordingReleaseDetail[];
};

export function useEventDetail(db: SetlistSearchDb, eventId: number): EventDetailState {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [event, setEvent] = useState<EventDetail | null>(null);
    const [stages, setStages] = useState<StageDetail[]>([]);
    const [performers, setPerformers] = useState<PerformerSummaryRow[]>([]);
    const [setlistStructure, setSetlistStructure] =
        useState<EventSetlistStructure | null>(null);
    const [performanceTrends, setPerformanceTrends] = useState<EventSongPerformanceTrend[]>([]);
    const [officialLiveVideoCues, setOfficialLiveVideoCues] =
        useState<OfficialLiveVideoCueDetail[]>([]);
    const [liveRecordingReleases, setLiveRecordingReleases] =
        useState<LiveRecordingReleaseDetail[]>([]);

    useEffect(() => {
        let cancelled = false;
        const run = async () => {
            setLoading(true);
            setError("");
            try {
                await db.whenDetailReady;
                const [eventResult, stageRows, videoCueRows, recordingRows] = await Promise.all([
                    db.getEventDetail(eventId),
                    db.getEventStages(eventId),
                    db.getEventOfficialLiveVideoCues(eventId),
                    db.getEventLiveRecordingReleases(eventId),
                ]);
                const [performerRows, structureResult, trendRows] = await Promise.all([
                    stageRows.length === 1
                        ? db.getStagePerformers(stageRows[0].stageId)
                        : db.getEventPerformers(eventId),
                    stageRows.length >= 2 && db.getEventSetlistStructure
                        ? db.getEventSetlistStructure(eventId).catch(() => null)
                        : Promise.resolve(null),
                    stageRows.length >= 2 && db.getEventSongPerformanceTrends
                        ? db.getEventSongPerformanceTrends(eventId).catch(() => [])
                        : Promise.resolve([]),
                ]);
                if (!cancelled) {
                    setEvent(eventResult);
                    setStages(stageRows);
                    setPerformers(performerRows);
                    setSetlistStructure(structureResult);
                    setPerformanceTrends(trendRows);
                    setOfficialLiveVideoCues(videoCueRows);
                    setLiveRecordingReleases(recordingRows);
                }
            } catch (e) {
                if (!cancelled) {
                    setError(e instanceof Error ? e.message : String(e));
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        void run();
        return () => {
            cancelled = true;
        };
    }, [db, eventId]);

    return {
        loading,
        error,
        event,
        stages,
        performers,
        setlistStructure,
        performanceTrends,
        officialLiveVideoCues,
        liveRecordingReleases,
    };
}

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
    loadingExtras: boolean;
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
    const [loadingExtras, setLoadingExtras] = useState(false);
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
            setLoadingExtras(false);
            setError("");
            setEvent(null);
            setStages([]);
            setPerformers([]);
            setSetlistStructure(null);
            setPerformanceTrends([]);
            setOfficialLiveVideoCues([]);
            setLiveRecordingReleases([]);
            try {
                // `events` is available in the search tier. Resolve and show
                // the event header before the setlist/performer detail tier is
                // loaded into DuckDB.
                const eventResult = await db.getEventDetail(eventId);
                if (!eventResult) {
                    if (!cancelled) setLoading(false);
                    return;
                }
                if (!cancelled) {
                    setEvent(eventResult);
                    setLoading(false);
                    setLoadingExtras(true);
                }
                await db.ensureDetailReady?.();
                const [stageRows, videoCueRows, recordingRows] = await Promise.all([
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
                if (!cancelled) {
                    setLoading(false);
                    setLoadingExtras(false);
                }
            }
        };
        void run();
        return () => {
            cancelled = true;
        };
    }, [db, eventId]);

    return {
        loading,
        loadingExtras,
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

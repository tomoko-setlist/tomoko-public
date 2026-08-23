import { useEffect, useState } from "react";

import type {
    AlbumDetail,
    OfficialLiveVideoCueDetail,
    SetlistDetail,
    SetlistSearchDb,
    SongDetail,
    SongPerformerCount,
    SongTopPercentiles,
    SongVersionDetail,
} from "../../../lib/setlistSearchDb/types";

type SongDetailState = {
    loading: boolean;
    error: string;
    song: SongDetail | null;
    setlists: SetlistDetail[];
    versions: SongVersionDetail[];
    albums: AlbumDetail[];
    topPercentiles: SongTopPercentiles | null;
    loadingExtras: boolean;
    officialLiveVideoCues: OfficialLiveVideoCueDetail[];
    performerCounts: SongPerformerCount[];
};

export function useSongDetail(db: SetlistSearchDb, songId: number): SongDetailState {
    const [loading, setLoading] = useState(true);
    const [loadingExtras, setLoadingExtras] = useState(false);
    const [error, setError] = useState("");
    const [song, setSong] = useState<SongDetail | null>(null);
    const [setlists, setSetlists] = useState<SetlistDetail[]>([]);
    const [versions, setVersions] = useState<SongVersionDetail[]>([]);
    const [albums, setAlbums] = useState<AlbumDetail[]>([]);
    const [topPercentiles, setTopPercentiles] = useState<SongTopPercentiles | null>(null);
    const [officialLiveVideoCues, setOfficialLiveVideoCues] =
        useState<OfficialLiveVideoCueDetail[]>([]);
    const [performerCounts, setPerformerCounts] = useState<SongPerformerCount[]>([]);

    useEffect(() => {
        let cancelled = false;
        const run = async () => {
            setLoading(true);
            setLoadingExtras(false);
            setError("");
            setSong(null);
            setSetlists([]);
            setVersions([]);
            setAlbums([]);
            setTopPercentiles(null);
            setOfficialLiveVideoCues([]);
            setPerformerCounts([]);
            try {
                // `songs` belongs to the search tier, which is already loaded
                // when a user opens a song from search results. Show this
                // small summary before materializing the larger detail tier.
                const songResult = await db.getSongDetail(songId);
                if (!songResult) {
                    if (!cancelled) {
                        setLoading(false);
                    }
                    return;
                }
                if (!cancelled) {
                    setSong(songResult);
                    setLoading(false);
                    setLoadingExtras(true);
                }

                await db.ensureDetailReady?.();
                const [setlistRows, videoCueRows] = await Promise.all([
                    db.getSongSetlists(songId),
                    db.getSongOfficialLiveVideoCues(songId),
                ]);
                if (!cancelled) {
                    setSetlists(setlistRows);
                    setOfficialLiveVideoCues(videoCueRows);
                }

                const dbCompat = db as Partial<SetlistSearchDb>;
                const versionsPromise =
                    typeof dbCompat.getSongVersions === "function"
                        ? dbCompat.getSongVersions(songId)
                        : Promise.resolve<SongVersionDetail[]>([]);
                const topPercentilesPromise =
                    typeof dbCompat.getSongTopPercentiles === "function"
                        ? dbCompat.getSongTopPercentiles(songId)
                        : Promise.resolve<SongTopPercentiles | null>(null);
                const performerCountsPromise =
                    typeof dbCompat.getSongPerformerCounts === "function"
                        ? dbCompat.getSongPerformerCounts(songId, 10)
                        : Promise.resolve<SongPerformerCount[]>([]);
                const [albumRows, versionRows, percentileRows, performerRows] = await Promise.all([
                    db.getAlbumsBySong(songId),
                    versionsPromise,
                    topPercentilesPromise,
                    performerCountsPromise,
                ]);
                if (!cancelled) {
                    setAlbums(albumRows);
                    setVersions(versionRows);
                    setTopPercentiles(percentileRows);
                    setPerformerCounts(performerRows);
                }
            } catch (e) {
                if (!cancelled) setError(e instanceof Error ? e.message : String(e));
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
    }, [db, songId]);

    return {
        loading,
        error,
        song,
        setlists,
        versions,
        albums,
        topPercentiles,
        loadingExtras,
        officialLiveVideoCues,
        performerCounts,
    };
}

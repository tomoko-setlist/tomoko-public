import { useEffect, useState, type CSSProperties } from "react";

import { getNodeeArtworkUrl } from "../../lib/services/nodeeArtwork";
import { extractYouTubeId } from "../../lib/services/youtube";
import { toSafeNodeeUrl } from "../../shared/url/externalUrl";

import type { SetlistSearchDb } from "../../lib/setlistSearchDb/types";

type MobileSongMediaObjectsProps = {
    db: SetlistSearchDb;
    songId: number;
    x: number;
    y: number;
    width?: number;
    height?: number;
    gap?: number;
    onListen: () => void;
    onWatch: () => void;
    onAvailabilityChange?: (key: string, available: boolean) => void;
};

export function MobileSongMediaObjects({
    db,
    songId,
    x,
    y,
    width = 168,
    height = 106,
    gap = 12,
    onListen,
    onWatch,
    onAvailabilityChange,
}: MobileSongMediaObjectsProps) {
    const [mediaState, setMediaState] = useState<{
        songId: number;
        youtubeId: string | null;
        nodeeArtwork: string | null;
        hasNodeeLink: boolean;
        ready: boolean;
    }>({
        songId: 0,
        youtubeId: null,
        nodeeArtwork: null,
        hasNodeeLink: false,
        ready: false,
    });
    const currentMedia = mediaState.songId === songId
        ? mediaState
        : {
              songId,
              youtubeId: null,
              nodeeArtwork: null,
              hasNodeeLink: false,
              ready: false,
          };
    const { youtubeId, nodeeArtwork, hasNodeeLink, ready } = currentMedia;

    useEffect(() => {
        let cancelled = false;
        void Promise.all([
            db.getSongVersions(songId),
            db.getSongOfficialLiveVideoCues(songId),
        ])
            .then(async ([versions, liveVideos]) => {
                const versionVideoId = versions
                    .flatMap((version) => [...(version.youtubeIds ?? []), version.youtubeId ?? ""])
                    .map(extractYouTubeId)
                    .find((candidate): candidate is string => Boolean(candidate));
                const liveVideoId = liveVideos
                    .flatMap((video) => [video.externalId, video.url])
                    .map(extractYouTubeId)
                    .find((candidate): candidate is string => Boolean(candidate));
                const id = versionVideoId ?? liveVideoId ?? null;
                const nodeeUrl = versions
                    .map((version) => toSafeNodeeUrl(version.nodeeUrl))
                    .find((candidate): candidate is string => Boolean(candidate));
                if (cancelled) return;
                setMediaState({
                    songId,
                    youtubeId: id,
                    nodeeArtwork: null,
                    hasNodeeLink: Boolean(nodeeUrl),
                    ready: true,
                });
                onAvailabilityChange?.(`song:${songId}`, Boolean(id || nodeeUrl));
                const artwork = nodeeUrl ? await getNodeeArtworkUrl(nodeeUrl) : null;
                if (!cancelled) {
                    setMediaState((current) => current.songId === songId
                        ? { ...current, nodeeArtwork: artwork }
                        : current);
                }
            })
            .catch(() => {
                if (cancelled) return;
                setMediaState({
                    songId,
                    youtubeId: null,
                    nodeeArtwork: null,
                    hasNodeeLink: false,
                    ready: true,
                });
                onAvailabilityChange?.(`song:${songId}`, false);
            });
        return () => {
            cancelled = true;
        };
    }, [db, onAvailabilityChange, songId]);

    const style = {
        "--media-object-x": `${x}px`,
        "--media-object-y": `${y}px`,
        "--media-object-w": `${width}px`,
        "--media-object-h": `${height}px`,
        "--media-object-gap": `${gap}px`,
        "--media-object-scale": String(Math.min(1, Math.max(0.55, width / 168))),
    } as CSSProperties;
    const watchThumbnail = youtubeId
        ? `https://i.ytimg.com/vi/${encodeURIComponent(youtubeId)}/mqdefault.jpg`
        : null;

    if (!ready || (!youtubeId && !hasNodeeLink)) return null;

    return (
        <div
            className="explore-mobile-media-objects"
            style={style}
            aria-label="楽曲メディア"
            onPointerDown={(event) => event.stopPropagation()}
        >
            {youtubeId ? (
                <button type="button" className="is-watch" onClick={onWatch}>
                    {watchThumbnail ? <img src={watchThumbnail} alt="" loading="eager" /> : <span aria-hidden="true">▶</span>}
                    <strong>観る</strong>
                    <small>公式MV・ライブ</small>
                </button>
            ) : null}
            {hasNodeeLink ? (
                <button type="button" className="is-listen" onClick={onListen}>
                    {nodeeArtwork ? (
                        <img src={nodeeArtwork} alt="" loading="eager" />
                    ) : (
                        <span className="explore-mobile-nodee-mark" aria-hidden="true">
                            <b>nodee</b>
                        </span>
                    )}
                    <strong>聴く</strong>
                    <small>音楽配信</small>
                </button>
            ) : null}
        </div>
    );
}

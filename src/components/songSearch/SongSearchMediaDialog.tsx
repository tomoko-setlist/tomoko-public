import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

import {
    extractYouTubeId,
    toYouTubeEmbedUrl,
    toYouTubeWatchUrl,
} from "../../lib/services/youtube";
import { toSafeExternalUrl, toSafeNodeeUrl } from "../../shared/url/externalUrl";
import { MusicServicePlayControls } from "../detail/MusicServicePlayControls";
import {
    ExternalLinkIcon,
    LoadingMessage,
    MusicIcon,
    PlayIcon,
    XIcon,
} from "../ui";

import type {
    OfficialLiveVideoCueDetail,
    SetlistSearchDb,
    SongVersionDetail,
} from "../../lib/setlistSearchDb/types";

type SongSearchMediaDialogProps = {
    db: SetlistSearchDb;
    songId: number;
    songName: string;
    mode: "listen" | "watch";
    onClose: () => void;
};

type WatchItem = {
    key: string;
    category: "公式MV" | "公式ライブ";
    title: string;
    subtitle: string;
    youtubeId: string;
    embedUrl: string;
    externalUrl: string;
};

type ListenItem = {
    key: string;
    title: string;
    externalUrl: string;
};

const buildWatchItems = (
    songName: string,
    versions: SongVersionDetail[],
    liveVideos: OfficialLiveVideoCueDetail[],
): WatchItem[] => {
    const items: WatchItem[] = [];
    const officialMvs = new Map<string, string[]>();
    for (const version of versions) {
        const ids = new Set(
            [...(version.youtubeIds ?? []), version.youtubeId ?? ""]
                .map(extractYouTubeId)
                .filter((id): id is string => Boolean(id)),
        );
        for (const youtubeId of ids) {
            const names = officialMvs.get(youtubeId) ?? [];
            if (!names.includes(version.versionName)) names.push(version.versionName);
            officialMvs.set(youtubeId, names);
        }
    }
    for (const [youtubeId, versionNames] of officialMvs) {
        items.push({
            key: `mv:${youtubeId}`,
            category: "公式MV",
            title: songName,
            subtitle: versionNames.join("・"),
            youtubeId,
            embedUrl: toYouTubeEmbedUrl(youtubeId),
            externalUrl: toYouTubeWatchUrl(youtubeId),
        });
    }

    const seenLiveVideoIds = new Set<number>();
    for (const video of liveVideos) {
        if (seenLiveVideoIds.has(video.videoId)) continue;
        const youtubeId = extractYouTubeId(video.externalId) ?? extractYouTubeId(video.url);
        const externalUrl = toSafeExternalUrl(video.url);
        if (!youtubeId || !externalUrl) continue;
        seenLiveVideoIds.add(video.videoId);
        items.push({
            key: `live:${video.videoId}`,
            category: "公式ライブ",
            title: video.title,
            subtitle: [video.eventName, video.stageDate, video.channelName]
                .filter(Boolean)
                .join("・"),
            youtubeId,
            embedUrl: toYouTubeEmbedUrl(youtubeId, {
                startSeconds: video.startSeconds,
                endSeconds: video.endSeconds,
            }),
            externalUrl,
        });
    }
    return items;
};

const buildListenItems = (versions: SongVersionDetail[]): ListenItem[] => {
    const seenUrls = new Set<string>();
    const items: ListenItem[] = [];
    for (const version of versions) {
        const externalUrl = toSafeNodeeUrl(version.nodeeUrl);
        if (!externalUrl || seenUrls.has(externalUrl)) continue;
        seenUrls.add(externalUrl);
        items.push({
            key: `streaming:${externalUrl}`,
            title: version.versionName,
            externalUrl,
        });
    }
    return items;
};

export function SongSearchMediaDialog({
    db,
    songId,
    songName,
    mode,
    onClose,
}: SongSearchMediaDialogProps) {
    const [versions, setVersions] = useState<SongVersionDetail[]>([]);
    const [liveVideos, setLiveVideos] = useState<OfficialLiveVideoCueDetail[]>([]);
    const [activeIndex, setActiveIndex] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;
        const liveVideoRequest = mode === "watch"
            ? db.getSongOfficialLiveVideoCues(songId)
            : Promise.resolve([]);
        void Promise.all([db.getSongVersions(songId), liveVideoRequest])
            .then(([versionRows, liveVideoRows]) => {
                if (cancelled) return;
                setVersions(versionRows);
                setLiveVideos(liveVideoRows);
            })
            .catch(() => {
                if (!cancelled) setError("映像・配信情報を読み込めませんでした。");
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [db, mode, songId]);

    const watchItems = useMemo(
        () => buildWatchItems(songName, versions, liveVideos),
        [liveVideos, songName, versions],
    );
    const listenItems = useMemo(() => buildListenItems(versions), [versions]);
    const itemCount = mode === "watch" ? watchItems.length : listenItems.length;
    const selectedIndex = itemCount > 0 ? activeIndex % itemCount : 0;
    const activeWatchItem = mode === "watch" ? watchItems[selectedIndex] ?? null : null;
    const activeListenItem = mode === "listen" ? listenItems[selectedIndex] ?? null : null;

    const move = useCallback((amount: number) => {
        if (itemCount < 2) return;
        setActiveIndex((current) => (current + amount + itemCount) % itemCount);
    }, [itemCount]);

    useEffect(() => {
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
            if (event.key === "ArrowLeft") move(-1);
            if (event.key === "ArrowRight") move(1);
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener("keydown", handleKeyDown);
        };
    }, [move, onClose]);

    const emptyMessage = mode === "watch"
        ? "この楽曲には、再生できる公式映像がまだ登録されていません。"
        : "この楽曲には、音楽配信情報がまだ登録されていません。";

    return createPortal(
        <div
            className="fixed inset-0 z-[80] bg-slate-950/60 sm:grid sm:place-items-center sm:p-5"
            role="presentation"
            onClick={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="song-search-media-dialog-title"
                data-mobile-layout="portrait"
                className="flex h-[100dvh] w-full flex-col overflow-hidden bg-ui-subtle sm:h-auto sm:max-h-[calc(100dvh-2.5rem)] sm:max-w-4xl sm:border-2 sm:border-ui-strong sm:shadow-[6px_6px_0px_0px_rgba(31,41,55,0.75)]"
            >
                <header className="flex min-h-14 shrink-0 items-center gap-3 border-b-2 border-ui-strong bg-ui-surface px-3 py-2 sm:px-4">
                    <span
                        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center border-2 border-ui-strong ${mode === "watch" ? "bg-red-600 text-white" : "bg-ui-surface text-ui-secondary"}`}
                        aria-hidden="true"
                    >
                        {mode === "watch" ? (
                            <PlayIcon className="h-4 w-4" />
                        ) : (
                            <MusicIcon className="h-4 w-4" />
                        )}
                    </span>
                    <div className="min-w-0 flex-1">
                        <p className="text-[10px] font-bold tracking-[0.12em] text-ui-muted-text">
                            {mode === "watch" ? "公式映像" : "音楽配信"}
                        </p>
                        <h2
                            id="song-search-media-dialog-title"
                            className="truncate text-base font-bold leading-tight text-ui-primary"
                        >
                            {songName}
                        </h2>
                    </div>
                    {activeListenItem ? (
                        <a
                            href={activeListenItem.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex shrink-0 items-center gap-1 px-1.5 py-1 text-[11px] font-bold text-ui-link hover:underline"
                            title="nodeeで開く"
                        >
                            nodeeで開く
                            <ExternalLinkIcon className="h-3 w-3" />
                        </a>
                    ) : null}
                    <button
                        type="button"
                        onClick={onClose}
                        autoFocus
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center border-2 border-ui-strong bg-ui-surface text-ui-secondary shadow-[2px_2px_0px_0px_rgba(31,41,55,0.65)] hover:bg-ui-subtle"
                        aria-label="閉じる"
                        title="閉じる"
                    >
                        <XIcon className="h-4 w-4" />
                    </button>
                </header>

                {loading ? (
                    <div className="grid min-h-0 flex-1 place-items-center p-5">
                        <div className="border-2 border-ui-strong bg-ui-surface p-5 shadow-[3px_3px_0px_0px_rgba(31,41,55,0.65)]">
                            <LoadingMessage label="映像・配信情報を読み込み中…" />
                        </div>
                    </div>
                ) : error ? (
                    <div className="m-3 border-2 border-red-700 bg-ui-surface p-4 text-sm font-semibold text-red-700 sm:m-4">
                        {error}
                    </div>
                ) : itemCount === 0 ? (
                    <div className="grid min-h-0 flex-1 place-items-center p-4">
                        <p className="w-full max-w-lg border-2 border-ui-strong bg-ui-surface p-5 text-center text-sm text-ui-secondary shadow-[3px_3px_0px_0px_rgba(31,41,55,0.65)]">
                            {emptyMessage}
                        </p>
                    </div>
                ) : activeWatchItem ? (
                    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                        <div className="bg-black sm:m-4 sm:mb-0 sm:border-2 sm:border-ui-strong">
                            <div className="relative aspect-video w-full">
                                <iframe
                                    key={activeWatchItem.key}
                                    title={`${activeWatchItem.category}: ${activeWatchItem.title}を再生`}
                                    src={activeWatchItem.embedUrl}
                                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                    referrerPolicy="strict-origin-when-cross-origin"
                                    allowFullScreen
                                    className="absolute inset-0 h-full w-full border-0"
                                />
                            </div>
                        </div>
                        <div className="border-b-2 border-ui-strong bg-ui-surface px-3 py-3 sm:mx-4 sm:border-x-2 sm:px-4">
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <span className="inline-flex border border-ui-strong bg-gray-800 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                        {activeWatchItem.category}
                                    </span>
                                    <h3 className="mt-1 break-words text-sm font-bold text-ui-primary">
                                        {activeWatchItem.title}
                                    </h3>
                                    {activeWatchItem.subtitle ? (
                                        <p className="mt-0.5 text-[11px] leading-4 text-ui-muted-text">
                                            {activeWatchItem.subtitle}
                                        </p>
                                    ) : null}
                                </div>
                                <a
                                    href={activeWatchItem.externalUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex shrink-0 items-center gap-1 border-2 border-ui-strong bg-ui-surface px-2 py-1.5 text-[11px] font-bold text-ui-secondary hover:bg-ui-subtle"
                                >
                                    YouTube
                                    <ExternalLinkIcon className="h-3 w-3" />
                                </a>
                            </div>
                        </div>
                        {watchItems.length > 1 ? (
                            <nav className="p-3 sm:p-4" aria-label="映像を選ぶ">
                                <div className="mb-2 flex items-baseline justify-between gap-2">
                                    <h3 className="text-xs font-bold text-ui-secondary">ほかの映像</h3>
                                    <span className="text-[10px] font-semibold text-ui-muted-text">
                                        {selectedIndex + 1} / {watchItems.length}
                                    </span>
                                </div>
                                <div className="grid gap-2 sm:grid-cols-2">
                                    {watchItems.map((item, index) => (
                                        <button
                                            type="button"
                                            key={item.key}
                                            onClick={() => setActiveIndex(index)}
                                            aria-label={`${item.category}: ${item.title}を表示`}
                                            aria-current={index === selectedIndex ? "true" : undefined}
                                            className={`grid min-w-0 grid-cols-[6rem_minmax(0,1fr)] items-center gap-2 border-2 p-1.5 text-left ${index === selectedIndex ? "border-red-700 bg-red-50" : "border-ui-strong bg-ui-surface hover:bg-ui-muted"}`}
                                        >
                                            <img
                                                src={`https://i.ytimg.com/vi/${encodeURIComponent(item.youtubeId)}/mqdefault.jpg`}
                                                alt=""
                                                loading="lazy"
                                                className="aspect-video w-24 bg-black object-cover"
                                            />
                                            <span className="min-w-0">
                                                <small className="block text-[9px] font-bold text-red-700">
                                                    {item.category}
                                                </small>
                                                <strong className="line-clamp-2 block text-[11px] leading-4 text-ui-primary">
                                                    {item.title}
                                                </strong>
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            </nav>
                        ) : null}
                    </div>
                ) : activeListenItem ? (
                    <div
                        className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${listenItems.length > 1 ? "p-3 sm:p-4" : ""}`}
                    >
                        <div className={listenItems.length > 1 ? "mx-auto max-w-3xl space-y-3" : "w-full"}>
                            {listenItems.length > 1 ? (
                                <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="配信バージョンを選ぶ">
                                    {listenItems.map((item, index) => (
                                        <button
                                            type="button"
                                            key={item.key}
                                            onClick={() => setActiveIndex(index)}
                                            aria-current={index === selectedIndex ? "true" : undefined}
                                            className={`shrink-0 border-2 border-ui-strong px-2.5 py-1.5 text-[11px] font-bold shadow-[1px_1px_0px_0px_rgba(31,41,55,0.55)] ${index === selectedIndex ? "bg-gray-800 text-white" : "bg-ui-surface text-ui-secondary hover:bg-ui-subtle"}`}
                                        >
                                            {item.title}
                                        </button>
                                    ))}
                                </nav>
                            ) : null}
                            <MusicServicePlayControls
                                nodeeUrl={activeListenItem.externalUrl}
                                label="nodeeで開く"
                                title={activeListenItem.title}
                                compact
                                showExternalLink={false}
                                className="!mt-0 !max-w-none overflow-hidden bg-ui-surface [&_iframe]:!rounded-none"
                            />
                        </div>
                    </div>
                ) : null}
            </section>
        </div>,
        document.body,
    );
}

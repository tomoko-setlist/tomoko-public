import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

import { detectExploreSmartphone } from "./exploreDevice";
import { getNodeeMetadata, type NodeeMetadata } from "../../lib/services/nodeeArtwork";
import { extractYouTubeId, toYouTubeEmbedUrl, toYouTubeWatchUrl } from "../../lib/services/youtube";
import { toSafeExternalUrl, toSafeNodeeUrl } from "../../shared/url/externalUrl";

import type {
    OfficialLiveVideoCueDetail,
    SetlistSearchDb,
    SongVersionDetail,
} from "../../lib/setlistSearchDb/types";

type ExploreSongMediaDialogProps = {
    db: SetlistSearchDb;
    songId: number;
    songName: string;
    mode: "listen" | "watch";
    mobile?: boolean;
    onClose: () => void;
};

type OfficialMv = {
    youtubeId: string;
    versionNames: string[];
};

type MediaItem = {
    key: string;
    kind: "mv" | "live" | "streaming";
    category: string;
    title: string;
    subtitle: string;
    embedUrl: string | null;
    externalUrl: string;
    youtubeId?: string;
};

function NodeeServicePanel({
    item,
    metadata,
}: {
    item: MediaItem;
    metadata: NodeeMetadata | undefined;
}) {
    return (
        <div className="explore-nodee-service-panel">
            <div className="explore-nodee-service-artwork">
                {metadata?.artworkUrl ? (
                    <img src={metadata.artworkUrl} alt="" />
                ) : (
                    <span className="explore-media-thumb-placeholder">
                        <b>♪</b><small>音楽配信</small>
                    </span>
                )}
            </div>
            <div className="explore-nodee-service-destinations">
                <header>
                    <strong>配信サービス</strong>
                    <small>{metadata ? `${metadata.serviceLinks.length}件` : "読込中"}</small>
                </header>
                {metadata?.serviceLinks.length ? (
                    <nav aria-label="配信サービスを選ぶ">
                        {metadata.serviceLinks.map((service) => (
                            <a
                                key={service.id}
                                href={service.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`${service.name}で聴く`}
                            >
                                <img src={service.logoUrl} alt="" />
                                <span>{service.name}</span>
                            </a>
                        ))}
                    </nav>
                ) : metadata ? (
                    <a
                        className="explore-nodee-fallback"
                        href={item.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        nodee
                    </a>
                ) : (
                    <div className="explore-nodee-service-loading" aria-hidden="true">
                        <i /><i /><i /><i />
                    </div>
                )}
                <a className="explore-nodee-credit" href={item.externalUrl} target="_blank" rel="noopener noreferrer">
                    powered by nodee
                </a>
            </div>
        </div>
    );
}

export function ExploreSongMediaDialog({
    db,
    songId,
    songName,
    mode,
    mobile = false,
    onClose,
}: ExploreSongMediaDialogProps) {
    const [versions, setVersions] = useState<SongVersionDetail[]>([]);
    const [liveVideos, setLiveVideos] = useState<OfficialLiveVideoCueDetail[]>([]);
    const [activeIndex, setActiveIndex] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [nodeeByUrl, setNodeeByUrl] = useState<Record<string, NodeeMetadata>>({});
    const mobileDialog = mobile || detectExploreSmartphone();

    useEffect(() => {
        let cancelled = false;
        void Promise.all([
            db.getSongVersions(songId),
            db.getSongOfficialLiveVideoCues(songId),
        ])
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
    }, [db, songId]);

    useEffect(() => {
        let cancelled = false;
        const urls = Array.from(new Set(
            versions
                .map((version) => toSafeNodeeUrl(version.nodeeUrl))
                .filter((url): url is string => Boolean(url)),
        ));
        void Promise.all(urls.map(async (url) => [url, await getNodeeMetadata(url)] as const))
            .then((entries) => {
                if (!cancelled) setNodeeByUrl(Object.fromEntries(entries));
            });
        return () => {
            cancelled = true;
        };
    }, [versions]);

    const officialMvs = useMemo(() => {
        const videos = new Map<string, OfficialMv>();
        for (const version of versions) {
            const ids = new Set(
                [...(version.youtubeIds ?? []), version.youtubeId ?? ""]
                    .map(extractYouTubeId)
                    .filter((id): id is string => Boolean(id)),
            );
            for (const youtubeId of ids) {
                const current = videos.get(youtubeId);
                if (current) {
                    if (!current.versionNames.includes(version.versionName)) {
                        current.versionNames.push(version.versionName);
                    }
                } else {
                    videos.set(youtubeId, { youtubeId, versionNames: [version.versionName] });
                }
            }
        }
        return [...videos.values()];
    }, [versions]);

    const mediaItems = useMemo<MediaItem[]>(() => {
        const items: MediaItem[] = [];

        if (mode === "watch") {
            items.push(...officialMvs.map((video) => ({
                key: `mv:${video.youtubeId}`,
                kind: "mv" as const,
                category: "公式MV",
                title: songName,
                subtitle: video.versionNames.join("・"),
                embedUrl: toYouTubeEmbedUrl(video.youtubeId),
                externalUrl: toYouTubeWatchUrl(video.youtubeId),
                youtubeId: video.youtubeId,
            })));
        }

        const seenLiveVideos = new Set<number>();
        for (const video of mode === "watch" ? liveVideos : []) {
            const externalUrl = toSafeExternalUrl(video.url);
            const youtubeId = extractYouTubeId(video.externalId) ?? extractYouTubeId(video.url);
            if (!externalUrl || !youtubeId || seenLiveVideos.has(video.videoId)) continue;
            seenLiveVideos.add(video.videoId);
            items.push({
                key: `live:${video.videoId}`,
                kind: "live",
                category: "公式ライブ",
                title: video.title,
                subtitle: [video.eventName, video.stageDate, video.channelName].filter(Boolean).join("・"),
                embedUrl: toYouTubeEmbedUrl(youtubeId, {
                    startSeconds: video.startSeconds,
                    endSeconds: video.endSeconds,
                }),
                externalUrl,
                youtubeId,
            });
        }

        const seenStreamingUrls = new Set<string>();
        for (const version of mode === "listen" ? versions : []) {
            const externalUrl = toSafeNodeeUrl(version.nodeeUrl);
            if (!externalUrl || seenStreamingUrls.has(externalUrl)) continue;
            seenStreamingUrls.add(externalUrl);
            items.push({
                key: `streaming:${externalUrl}`,
                kind: "streaming",
                category: "音楽配信",
                title: version.artistName || songName,
                subtitle: version.versionName,
                embedUrl: null,
                externalUrl,
            });
        }
        return items;
    }, [liveVideos, mode, officialMvs, songName, versions]);

    const selectedIndex = mediaItems.length > 0 ? activeIndex % mediaItems.length : 0;
    const activeItem = mediaItems[selectedIndex] ?? null;
    const move = useCallback((amount: number) => {
        if (mediaItems.length < 2) return;
        setActiveIndex((current) => (current + amount + mediaItems.length) % mediaItems.length);
    }, [mediaItems.length]);

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
            if (event.key === "ArrowLeft") move(-1);
            if (event.key === "ArrowRight") move(1);
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [move, onClose]);

    if (mobileDialog) {
        return createPortal(
            <div className="explore-media-backdrop is-mobile" role="presentation">
                <section
                    className="explore-media-dialog is-mobile"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="explore-mobile-media-dialog-title"
                >
                    <header>
                        <div>
                            <small>{mode === "listen" ? "音楽配信" : "公式映像"}</small>
                            <h2 id="explore-mobile-media-dialog-title">{songName}</h2>
                        </div>
                        <button type="button" onClick={onClose} autoFocus aria-label="閉じる">
                            <span aria-hidden="true">×</span><b>閉じる</b>
                        </button>
                    </header>

                    {loading ? (
                        <div className="explore-media-message" role="status">映像・配信情報を読み込んでいます</div>
                    ) : error ? (
                        <div className="explore-media-message is-error" role="alert">{error}</div>
                    ) : !activeItem ? (
                        <div className="explore-media-message">
                            {mode === "listen"
                                ? "この楽曲には、音楽配信情報がまだ登録されていません。"
                                : "この楽曲には、再生できる公式映像がまだ登録されていません。"}
                        </div>
                    ) : (
                        <div className={`explore-mobile-media-viewer is-${mode}`}>
                            <div className="explore-mobile-media-primary">
                                <div className={`explore-mobile-media-preview is-${activeItem.kind}`}>
                                    {activeItem.kind === "streaming" ? (
                                        <NodeeServicePanel
                                            item={activeItem}
                                            metadata={nodeeByUrl[activeItem.externalUrl]}
                                        />
                                    ) : activeItem.embedUrl ? (
                                        <iframe
                                            key={activeItem.key}
                                            title={`${activeItem.category}: ${activeItem.title}を再生`}
                                            src={activeItem.embedUrl}
                                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                            referrerPolicy="strict-origin-when-cross-origin"
                                            allowFullScreen
                                        />
                                    ) : null}
                                </div>
                                <div className="explore-mobile-media-copy">
                                    <div>
                                        <small>{activeItem.category}</small>
                                        <strong>{activeItem.title}</strong>
                                        {activeItem.subtitle ? <span>{activeItem.subtitle}</span> : null}
                                    </div>
                                    {activeItem.kind !== "streaming" ? (
                                        <a href={activeItem.externalUrl} target="_blank" rel="noopener noreferrer">
                                            YouTubeで観る
                                        </a>
                                    ) : null}
                                </div>
                            </div>

                            <nav
                                className="explore-mobile-media-list"
                                aria-label={mode === "listen" ? "配信バージョンを選ぶ" : "映像を選ぶ"}
                            >
                                <header>
                                    <strong>{mode === "listen" ? "配信バージョン" : "映像"}</strong>
                                    <span>{mediaItems.length}件</span>
                                </header>
                                <div>
                                    {mediaItems.map((item, index) => (
                                        <button
                                            type="button"
                                            key={item.key}
                                            className={index === selectedIndex ? "is-active" : ""}
                                            onClick={() => setActiveIndex(index)}
                                            aria-label={`${item.category}: ${item.title}を表示`}
                                            aria-current={index === selectedIndex ? "true" : undefined}
                                        >
                                            <span className="explore-mobile-media-list-visual">
                                                {item.youtubeId ? (
                                                    <img
                                                        src={`https://i.ytimg.com/vi/${encodeURIComponent(item.youtubeId)}/mqdefault.jpg`}
                                                        alt=""
                                                        loading="lazy"
                                                    />
                                                ) : nodeeByUrl[item.externalUrl]?.artworkUrl ? (
                                                    <img src={nodeeByUrl[item.externalUrl].artworkUrl ?? ""} alt="" loading="lazy" />
                                                ) : (
                                                    <span aria-hidden="true">♪</span>
                                                )}
                                            </span>
                                            <span>
                                                <small>{item.category}</small>
                                                <strong>{item.title}</strong>
                                                {item.subtitle ? <em>{item.subtitle}</em> : null}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            </nav>
                        </div>
                    )}
                </section>
            </div>,
            document.body,
        );
    }

    return createPortal(
        <div
            className="explore-media-backdrop"
            role="presentation"
            onClick={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <section
                className="explore-media-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="explore-media-dialog-title"
            >
                <header>
                    <div>
                        <small>{mode === "listen" ? "楽曲を聴く" : "映像を観る"}</small>
                        <h2 id="explore-media-dialog-title">{songName}</h2>
                    </div>
                    <button type="button" onClick={onClose} autoFocus>閉じる</button>
                </header>

                {loading ? (
                    <div className="explore-media-message" role="status">映像・配信情報を読み込んでいます</div>
                ) : error ? (
                    <div className="explore-media-message is-error" role="alert">{error}</div>
                ) : !activeItem ? (
                    <div className="explore-media-message">
                        {mode === "listen"
                            ? "この楽曲には、音楽配信情報がまだ登録されていません。"
                            : "この楽曲には、再生できる公式映像がまだ登録されていません。"}
                    </div>
                ) : (
                    <div className="explore-media-viewer">
                        <div className="explore-media-now">
                            <div>
                                <small>{activeItem.category}</small>
                                <strong>{activeItem.title}</strong>
                                {activeItem.subtitle ? <span>{activeItem.subtitle}</span> : null}
                            </div>
                            <div>
                                <span>{selectedIndex + 1} / {mediaItems.length}</span>
                                {activeItem.kind !== "streaming" ? (
                                    <a href={activeItem.externalUrl} target="_blank" rel="noopener noreferrer">
                                        YouTubeで開く
                                    </a>
                                ) : null}
                            </div>
                        </div>

                        <div className="explore-media-stage">
                            {mediaItems.length > 1 ? (
                                <button
                                    type="button"
                                    className="explore-media-nav is-prev"
                                    onClick={() => move(-1)}
                                    aria-label="前のメディアへ"
                                >
                                    <b aria-hidden="true">‹</b><small>前へ</small>
                                </button>
                            ) : null}
                            <div className={`explore-media-frame is-${activeItem.kind}`}>
                                {activeItem.kind === "streaming" ? (
                                    <NodeeServicePanel
                                        item={activeItem}
                                        metadata={nodeeByUrl[activeItem.externalUrl]}
                                    />
                                ) : activeItem.embedUrl ? (
                                    <iframe
                                        key={activeItem.key}
                                        title={`${activeItem.category}: ${activeItem.title}を再生`}
                                        src={activeItem.embedUrl}
                                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                        referrerPolicy="strict-origin-when-cross-origin"
                                        allowFullScreen
                                    />
                                ) : null}
                            </div>
                            {mediaItems.length > 1 ? (
                                <button
                                    type="button"
                                    className="explore-media-nav is-next"
                                    onClick={() => move(1)}
                                    aria-label="次のメディアへ"
                                >
                                    <b aria-hidden="true">›</b><small>次へ</small>
                                </button>
                            ) : null}
                        </div>

                        <nav
                            className="explore-media-thumbnails"
                            aria-label={mode === "listen" ? "配信バージョンを選ぶ" : "映像を選ぶ"}
                        >
                            {mediaItems.map((item, index) => (
                                <button
                                    type="button"
                                    key={item.key}
                                    className={index === selectedIndex ? "is-active" : ""}
                                    onClick={() => setActiveIndex(index)}
                                    aria-label={`${item.category}: ${item.title}を表示`}
                                    aria-current={index === selectedIndex ? "true" : undefined}
                                >
                                    <span className="explore-media-thumb-visual">
                                        {item.youtubeId ? (
                                            <img
                                                src={`https://i.ytimg.com/vi/${encodeURIComponent(item.youtubeId)}/mqdefault.jpg`}
                                                alt=""
                                                loading="lazy"
                                            />
                                        ) : nodeeByUrl[item.externalUrl]?.artworkUrl ? (
                                            <img
                                                src={nodeeByUrl[item.externalUrl].artworkUrl ?? ""}
                                                alt=""
                                                loading="lazy"
                                            />
                                        ) : (
                                            <span className="explore-media-thumb-placeholder">
                                                <b>nodee</b><small>音楽配信</small>
                                            </span>
                                        )}
                                        <i aria-hidden="true">{item.kind === "streaming" ? "♪" : "▶"}</i>
                                    </span>
                                    <span className="explore-media-thumb-copy">
                                        <small>{item.category}</small>
                                        <strong>{item.title}</strong>
                                    </span>
                                </button>
                            ))}
                        </nav>
                    </div>
                )}
            </section>
        </div>,
        document.body,
    );
}

import { useEffect, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

import { dedupeLiveRecordingReleases } from "../../lib/liveRecordingRelease/dedupe";
import { extractYouTubeId, toYouTubeEmbedUrl } from "../../lib/services/youtube";
import { toSafeExternalUrl } from "../../shared/url/externalUrl";
import { CommercialRecordingLinkModal } from "../commercialRecording/CommercialRecordingLinkModal";

import type {
    LiveRecordingReleaseDetail,
    OfficialLiveVideoCueDetail,
    SetlistSearchDb,
} from "../../lib/setlistSearchDb/types";

type PerformanceFocus = {
    kind: "event" | "stage";
    id: number;
    name: string;
};

type ExplorePerformanceMediaObjectsProps = {
    db: SetlistSearchDb;
    focus: PerformanceFocus;
    x: number;
    y: number;
    width?: number;
    height?: number;
    gap?: number;
    onAvailabilityChange?: (key: string, available: boolean) => void;
};

type ProductRelease = {
    release: LiveRecordingReleaseDetail;
};

type DialogMode = "watch" | "buy";

const dedupeVideos = (
    videos: OfficialLiveVideoCueDetail[],
): OfficialLiveVideoCueDetail[] => {
    const seen = new Set<number>();
    return videos.filter((video) => {
        if (seen.has(video.videoId)) return false;
        seen.add(video.videoId);
        return true;
    });
};

const videoYoutubeId = (video: OfficialLiveVideoCueDetail): string | null =>
    extractYouTubeId(video.externalId) ?? extractYouTubeId(video.url);

const releaseOfficialUrl = (release: LiveRecordingReleaseDetail): string => {
    if (release.distributionKind !== "GENERAL_RETAIL") return release.officialInfoUrl;
    if (release.officialInfoUrl.includes("#")) return release.officialInfoUrl;
    return Number.isFinite(release.officialEditionAnchorIndex) &&
        release.officialEditionAnchorIndex >= 0
        ? `${release.officialInfoUrl}#edition-${release.officialEditionAnchorIndex}`
        : release.officialInfoUrl;
};

function PerformanceMediaDialog({
    focus,
    mode,
    videos,
    products,
    loading,
    error,
    onClose,
    onSelectProduct,
}: {
    focus: PerformanceFocus;
    mode: DialogMode;
    videos: OfficialLiveVideoCueDetail[];
    products: ProductRelease[];
    loading: boolean;
    error: string;
    onClose: () => void;
    onSelectProduct: (product: ProductRelease) => void;
}) {
    const [activeIndex, setActiveIndex] = useState(0);
    const activeVideo = videos[activeIndex % Math.max(1, videos.length)] ?? null;
    const activeYoutubeId = activeVideo ? videoYoutubeId(activeVideo) : null;

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [onClose]);

    return createPortal(
        <div className="explore-media-backdrop is-mobile" role="presentation">
            <section
                className="explore-media-dialog is-mobile"
                role="dialog"
                aria-modal="true"
                aria-labelledby="explore-performance-media-title"
            >
                <header>
                    <div>
                        <small>{mode === "watch" ? "公式ライブ映像" : "映像作品"}</small>
                        <h2 id="explore-performance-media-title">{focus.name}</h2>
                    </div>
                    <button type="button" onClick={onClose} autoFocus aria-label="閉じる">
                        <span aria-hidden="true">×</span><b>閉じる</b>
                    </button>
                </header>

                {loading ? (
                    <div className="explore-media-message" role="status">
                        ライブ映像・映像作品情報を読み込んでいます
                    </div>
                ) : error ? (
                    <div className="explore-media-message is-error" role="alert">{error}</div>
                ) : mode === "watch" ? (
                    activeVideo && activeYoutubeId ? (
                        <div className="explore-mobile-media-viewer is-watch">
                            <div className="explore-mobile-media-primary">
                                <div className="explore-mobile-media-preview is-live">
                                    <iframe
                                        key={activeVideo.videoId}
                                        title={`公式ライブ映像: ${activeVideo.title}`}
                                        src={toYouTubeEmbedUrl(activeYoutubeId, {
                                            startSeconds: activeVideo.startSeconds,
                                            endSeconds: activeVideo.endSeconds,
                                        })}
                                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                        referrerPolicy="strict-origin-when-cross-origin"
                                        allowFullScreen
                                    />
                                </div>
                                <div className="explore-mobile-media-copy">
                                    <div>
                                        <small>公式ライブ</small>
                                        <strong>{activeVideo.title}</strong>
                                        <span>
                                            {[activeVideo.stageDate, activeVideo.channelName]
                                                .filter(Boolean)
                                                .join("・")}
                                        </span>
                                    </div>
                                    <a
                                        href={toSafeExternalUrl(activeVideo.url) ?? "#"}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        YouTubeで観る
                                    </a>
                                </div>
                            </div>
                            <nav className="explore-mobile-media-list" aria-label="ライブ映像を選ぶ">
                                <header><strong>ライブ映像</strong><span>{videos.length}件</span></header>
                                <div>
                                    {videos.map((video, index) => {
                                        const youtubeId = videoYoutubeId(video);
                                        return (
                                            <button
                                                type="button"
                                                key={video.videoId}
                                                className={index === activeIndex ? "is-active" : ""}
                                                onClick={() => setActiveIndex(index)}
                                                aria-label={`${video.title}を表示`}
                                                aria-current={index === activeIndex ? "true" : undefined}
                                            >
                                                <span className="explore-mobile-media-list-visual">
                                                    {youtubeId ? (
                                                        <img
                                                            src={`https://i.ytimg.com/vi/${encodeURIComponent(youtubeId)}/mqdefault.jpg`}
                                                            alt=""
                                                            loading="lazy"
                                                        />
                                                    ) : <span aria-hidden="true">▶</span>}
                                                </span>
                                                <span>
                                                    <small>公式ライブ</small>
                                                    <strong>{video.title}</strong>
                                                    {video.stageDate ? <em>{video.stageDate}</em> : null}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </nav>
                        </div>
                    ) : (
                        <div className="explore-media-message">
                            この{focus.kind === "event" ? "イベント" : "公演"}には、再生できる公式ライブ映像がまだ登録されていません。
                        </div>
                    )
                ) : products.length > 0 ? (
                    <div className="explore-performance-products">
                        <header><strong>この公演を収録した映像作品</strong><span>{products.length}件</span></header>
                        <div>
                            {products.map((item) => (
                                    <article key={item.release.releaseId}>
                                        <div className="explore-performance-product-artwork">
                                            <span aria-hidden="true">▣</span>
                                        </div>
                                        <div className="explore-performance-product-copy">
                                            <small>{item.release.releaseDate?.slice(0, 10) ??
                                                (item.release.announcedAt
                                                    ? `告知 ${item.release.announcedAt.slice(0, 10)}`
                                                    : "発売日未設定")}</small>
                                            <strong>{item.release.title}</strong>
                                            <span>{item.release.artistLabel}</span>
                                            <button type="button" onClick={() => onSelectProduct(item)}>
                                                {item.release.distributionKind === "FC_LIMITED"
                                                    ? "公式DVD告知を開く"
                                                    : "公式情報を開く"}
                                            </button>
                                        </div>
                                    </article>
                                ))}
                        </div>
                    </div>
                ) : (
                    <div className="explore-media-message">
                        この{focus.kind === "event" ? "イベント" : "公演"}には、映像作品情報がまだ登録されていません。
                    </div>
                )}
            </section>
        </div>,
        document.body,
    );
}

export function ExplorePerformanceMediaObjects({
    db,
    focus,
    x,
    y,
    width = 168,
    height = 106,
    gap = 12,
    onAvailabilityChange,
}: ExplorePerformanceMediaObjectsProps) {
    const focusKey = `${focus.kind}:${focus.id}`;
    const [loadState, setLoadState] = useState<{
        key: string;
        videos: OfficialLiveVideoCueDetail[];
        products: ProductRelease[];
        error: string;
    }>({ key: "", videos: [], products: [], error: "" });
    const [dialogMode, setDialogMode] = useState<DialogMode | null>(null);
    const [selectedProduct, setSelectedProduct] = useState<ProductRelease | null>(null);
    const currentLoadState = loadState.key === focusKey
        ? loadState
        : { key: focusKey, videos: [], products: [], error: "" };
    const { videos, products, error } = currentLoadState;
    const loading = loadState.key !== focusKey;

    useEffect(() => {
        let cancelled = false;
        const videoPromise = focus.kind === "event"
            ? db.getEventOfficialLiveVideoCues(focus.id)
            : db.getStageOfficialLiveVideoCues(focus.id);
        const releasePromise = focus.kind === "event"
            ? db.getEventLiveRecordingReleases(focus.id)
            : db.getStageLiveRecordingReleases(focus.id);

        void Promise.all([videoPromise, releasePromise])
            .then(([videoRows, releaseRows]) => {
                const releases = dedupeLiveRecordingReleases(releaseRows);
                const productRows = releases.map((release) => ({ release }));
                if (cancelled) return;
                const nextVideos = dedupeVideos(videoRows);
                setLoadState({
                    key: focusKey,
                    videos: nextVideos,
                    products: productRows,
                    error: "",
                });
                onAvailabilityChange?.(
                    focusKey,
                    nextVideos.length > 0 || productRows.length > 0,
                );
            })
            .catch(() => {
                if (!cancelled) {
                    setLoadState({
                        key: focusKey,
                        videos: [],
                        products: [],
                        error: "ライブ映像・映像作品情報を読み込めませんでした。",
                    });
                    onAvailabilityChange?.(focusKey, false);
                }
            });
        return () => {
            cancelled = true;
        };
    }, [db, focus.id, focus.kind, focusKey, onAvailabilityChange]);

    const style = {
        "--media-object-x": `${x}px`,
        "--media-object-y": `${y}px`,
        "--media-object-w": `${width}px`,
        "--media-object-h": `${height}px`,
        "--media-object-gap": `${gap}px`,
        "--media-object-scale": String(Math.min(1, Math.max(0.55, width / 168))),
    } as CSSProperties;
    const leadVideoId = videos[0] ? videoYoutubeId(videos[0]) : null;
    if (loading || error || (videos.length === 0 && products.length === 0)) return null;

    return (
        <>
            <div
                className="explore-mobile-media-objects is-performance"
                style={style}
                aria-label="イベント・公演メディア"
                onPointerDown={(event) => event.stopPropagation()}
            >
                {videos.length > 0 ? (
                    <button type="button" className="is-watch" onClick={() => setDialogMode("watch")}>
                        {leadVideoId ? (
                            <img
                                src={`https://i.ytimg.com/vi/${encodeURIComponent(leadVideoId)}/mqdefault.jpg`}
                                alt=""
                                loading="eager"
                            />
                        ) : <span aria-hidden="true">▶</span>}
                        <strong>観る</strong>
                        <small>公式ライブ映像 {videos.length}件</small>
                    </button>
                ) : null}
                {products.length > 0 ? (
                    <button
                        type="button"
                        className="is-buy"
                        onClick={() => {
                            if (products.length === 1) {
                                setSelectedProduct(products[0]);
                            } else {
                                setDialogMode("buy");
                            }
                        }}
                    >
                        <span className="explore-mobile-product-mark" aria-hidden="true">▣</span>
                        <strong>作品</strong>
                        <small>映像作品 {products.length}件</small>
                    </button>
                ) : null}
            </div>
            {dialogMode ? (
                <PerformanceMediaDialog
                    focus={focus}
                    mode={dialogMode}
                    videos={videos}
                    products={products}
                    loading={loading}
                    error={error}
                    onClose={() => setDialogMode(null)}
                    onSelectProduct={(product) => {
                        setDialogMode(null);
                        setSelectedProduct(product);
                    }}
                />
            ) : null}
            {selectedProduct ? (
                <CommercialRecordingLinkModal
                    open
                    onClose={() => setSelectedProduct(null)}
                    title={selectedProduct.release.title}
                    officialUrl={releaseOfficialUrl(selectedProduct.release)}
                    distributionKind={selectedProduct.release.distributionKind}
                    searchQuery={selectedProduct.release.title}
                />
            ) : null}
        </>
    );
}

import { useMemo, useState } from "react";

import { toYouTubeEmbedUrl } from "../../lib/services/youtube";
import { PlayIcon } from "../ui";
import { DetailPanel } from "./DetailUi";

import type { OfficialLiveVideoCueDetail } from "../../lib/setlistSearchDb/types";

type OfficialLiveVideoPanelProps = {
    cues: OfficialLiveVideoCueDetail[];
    activeCueId: number | null;
    onSelectCue: (cueId: number) => void;
    panelId?: string;
    title?: string;
    variant?: "default" | "dialog" | "gallery";
    showTitle?: boolean;
};

const formatCueTime = (seconds: number | null): string | null => {
    if (seconds === null) return null;
    const minutes = Math.floor(seconds / 60);
    const remaining = seconds % 60;
    return `${minutes}:${String(remaining).padStart(2, "0")}`;
};

const cueButtonLabel = (cue: OfficialLiveVideoCueDetail): string => {
    const title = cue.cueLabel || cue.songName || "動画を再生";
    const start = formatCueTime(cue.startSeconds);
    return start ? `${title} (${start})` : title;
};

export function OfficialLiveVideoPanel({
    cues,
    activeCueId,
    onSelectCue,
    panelId = "official-live-videos",
    title = "この公演の公式ライブ映像",
    variant = "default",
    showTitle = true,
}: OfficialLiveVideoPanelProps) {
    const [cueReplayNonce, setCueReplayNonce] = useState<Record<number, number>>({});

    const videoGroups = useMemo(() => {
        const grouped = new Map<number, OfficialLiveVideoCueDetail[]>();
        cues.forEach((cue) => {
            const rows = grouped.get(cue.videoId);
            if (rows) rows.push(cue);
            else grouped.set(cue.videoId, [cue]);
        });
        return Array.from(grouped.values());
    }, [cues]);

    const replayCue = (cueId: number) => {
        setCueReplayNonce((current) => ({
            ...current,
            [cueId]: (current[cueId] ?? 0) + 1,
        }));
    };

    if (videoGroups.length === 0) return null;

    return (
        <div id={panelId} className="scroll-mt-4">
        <DetailPanel
            className={
                variant === "dialog"
                    ? "!border-0 !bg-transparent !p-0 !shadow-none"
                    : "p-4"
            }
        >
            {showTitle ? (
                <h2 className={`${variant === "dialog" ? "mb-2" : "mb-3"} text-base font-semibold text-ui-primary`}>
                    {title}
                </h2>
            ) : null}
            <div
                className={
                    variant === "gallery"
                        ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
                        : variant === "dialog"
                          ? "space-y-5"
                          : "space-y-4"
                }
            >
                {videoGroups.map((videoCues) => {
                    const video = videoCues[0];
                    const activeCue = videoCues.find((cue) => cue.cueId === activeCueId);
                    if (!video) return null;
                    return (
                        <article
                            key={video.videoId}
                            className={
                                variant === "dialog"
                                    ? "bg-transparent"
                                    : variant === "gallery"
                                      ? "overflow-hidden border-2 border-ui-strong bg-ui-surface"
                                    : "border-2 border-ui-strong bg-ui-surface p-2.5"
                            }
                        >
                            <div
                                className={
                                variant === "dialog"
                                    ? "grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(16rem,1fr)]"
                                    : variant === "gallery"
                                      ? "block"
                                    : "grid gap-3 md:grid-cols-[minmax(0,22rem)_1fr]"
                                }
                            >
                                <div>
                                    {activeCue ? (
                                        <div className="relative aspect-video w-full overflow-hidden bg-black">
                                            <iframe
                                                key={`${activeCue.cueId}:${cueReplayNonce[activeCue.cueId] ?? 0}`}
                                                title={`公式ライブ映像: ${video.title}`}
                                                src={toYouTubeEmbedUrl(video.externalId, {
                                                    startSeconds: activeCue.startSeconds,
                                                    endSeconds: activeCue.endSeconds,
                                                    autoplay: true,
                                                })}
                                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                                referrerPolicy="strict-origin-when-cross-origin"
                                                allowFullScreen
                                                className="absolute inset-0 h-full w-full border-0"
                                            />
                                        </div>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => onSelectCue(video.cueId)}
                                            className="group relative block aspect-video w-full overflow-hidden bg-black text-white"
                                            aria-label={`公式ライブ映像を再生: ${video.title}`}
                                        >
                                            <img
                                                src={`https://i.ytimg.com/vi/${encodeURIComponent(video.externalId)}/hqdefault.jpg`}
                                                alt=""
                                                loading="lazy"
                                                className="absolute inset-0 h-full w-full object-cover opacity-80 transition group-hover:opacity-65"
                                            />
                                            <span className="absolute inset-0 flex items-center justify-center">
                                                <span className="inline-flex h-12 w-12 items-center justify-center border-2 border-white bg-red-600 shadow-sm">
                                                    <PlayIcon className="h-6 w-6" />
                                                </span>
                                            </span>
                                        </button>
                                    )}
                                </div>
                                <div className={`min-w-0 ${variant === "gallery" ? "p-3" : ""}`}>
                                    <h3 className="break-words text-sm font-bold text-ui-primary">
                                        {video.title}
                                    </h3>
                                    {video.channelName ? (
                                        <p className="mt-1 text-xs text-ui-muted-text">{video.channelName}</p>
                                    ) : null}
                                    <div className="mt-2 flex flex-wrap gap-1.5">
                                        {videoCues.map((cue) => (
                                            <button
                                                key={cue.cueId}
                                                type="button"
                                                onClick={() => {
                                                    if (activeCueId === cue.cueId) {
                                                        replayCue(cue.cueId);
                                                        return;
                                                    }
                                                    onSelectCue(cue.cueId);
                                                }}
                                                className={`inline-flex items-center gap-1 border-2 border-ui-strong px-2 py-1 text-xs font-semibold ${
                                                    activeCueId === cue.cueId
                                                        ? "bg-red-600 text-white"
                                                        : "bg-ui-surface text-ui-secondary hover:bg-ui-subtle"
                                                }`}
                                                aria-label={`公式ライブ映像を再生: ${cueButtonLabel(cue)}`}
                                            >
                                                <PlayIcon className="h-3 w-3" />
                                                {cueButtonLabel(cue)}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </article>
                    );
                })}
            </div>
        </DetailPanel>
        </div>
    );
}

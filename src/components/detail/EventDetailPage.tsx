import { useEffect, useMemo, useState } from "react";

import {
    DetailErrorState,
    DetailLoadingState,
    DetailNotFoundState,
    DetailPanel,
    DetailResponsiveTable,
    DetailShareLinkButton,
} from "./DetailUi";
import { EventSetlistStructurePanel } from "./EventSetlistStructurePanel";
import { shouldHideEventSetlistAggregate } from "./eventSetlistVisibility";
import { useEventDetail } from "./hooks/useEventDetail";
import { LiveRecordingReleasePanel } from "./LiveRecordingReleasePanel";
import { OfficialLiveVideoPanel } from "./OfficialLiveVideoPanel";
import { PerformerList } from "./PerformerList";
import { StageDetailPage } from "./StageDetailPage";
import {
    hasRegisteredStagePattern,
    normalizeRegisteredStagePattern,
} from "../../lib/stagePattern";
import { formatDateRangeYmd, formatDateYmd, formatTimeHm, parseTags } from "../../lib/uiFormat";
import { CommercialRecordingTag } from "../search/SearchResultsViews";
import {
    SetlistSubmissionModal,
    type SetlistSubmissionTarget,
} from "../setlistSubmission/SetlistSubmissionModal";
import { LoadingMessage, SetlistIcon, UsersIcon } from "../ui";

import type { SetlistSearchDb, StageDetail } from "../../lib/setlistSearchDb/types";

const EVENT_DETAIL_TAG_CLASS =
    "inline-flex items-center rounded-none border-2 border-ui-strong bg-ui-subtle px-2 py-0.5 text-[11px] font-semibold leading-4 text-ui-primary shadow-[1px_1px_0_rgba(31,41,55,0.45)]";

type EventDetailPageProps = {
    db: SetlistSearchDb;
    eventId: number;
    onResolveTitle?: (title: string) => void;
    onOpenStage: (stageId: number) => void;
    onOpenSong?: (songId: number) => void;
    onOpenVenue: (venueId: number) => void;
    onOpenMember: (personId: number) => void;
    onOpenGroup: (groupId: number) => void;
};

export function EventDetailPage({
    db,
    eventId,
    onResolveTitle,
    onOpenStage,
    onOpenSong,
    onOpenVenue,
    onOpenMember,
    onOpenGroup,
}: EventDetailPageProps) {
    const {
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
    } =
        useEventDetail(db, eventId);
    const commercialRecordingStageIds = useMemo(
        () =>
            new Set(
                liveRecordingReleases
                    .filter((release) => release.stageId !== null)
                    .map((release) => release.stageId),
            ),
        [liveRecordingReleases],
    );
    const [submissionTarget, setSubmissionTarget] =
        useState<SetlistSubmissionTarget | null>(null);
    const [activeVideoCue, setActiveVideoCue] = useState<{
        eventId: number;
        cueId: number;
    } | null>(null);
    const activeVideoCueId =
        activeVideoCue?.eventId === eventId ? activeVideoCue.cueId : null;

    useEffect(() => {
        if (event?.eventName) {
            onResolveTitle?.(event.eventName);
        }
    }, [event?.eventName, onResolveTitle]);

    const hasPatternColumn = useMemo(
        () => stages.some((stage) => hasRegisteredStagePattern(stage.pattern)),
        [stages],
    );
    const hasRemarksColumn = useMemo(
        () => stages.some((stage) => Boolean(stage.cancelled)),
        [stages],
    );
    const singleStageId = stages.length === 1 ? stages[0]?.stageId : null;

    useEffect(() => {
        if (!singleStageId || window.location.hash !== "#setlist") return;
        window.requestAnimationFrame(() => {
            document.getElementById("setlist")?.scrollIntoView();
        });
    }, [singleStageId]);

    if (loading) return <DetailLoadingState />;
    if (error) return <DetailErrorState message={error} />;
    if (!event) return <DetailNotFoundState message="イベントが見つかりませんでした。" />;

    const tags = parseTags(event.eventTagsJson);
    const eventScheduleLabel = formatDateRangeYmd(event.firstDate, event.lastDate);
    const isEventCancelled = stages.length > 0 && stages.every((stage) => Boolean(stage.cancelled));
    const singleStage = stages.length === 1 ? stages[0] : null;
    const hideEventSetlistAggregate = shouldHideEventSetlistAggregate({
        eventTagsJson: event.eventTagsJson,
        stages,
        performers,
    });

    return (
        <div className="space-y-4">
            <DetailPanel className="p-4">
                <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                        <p className="text-[10px] font-semibold tracking-[0.12em] text-ui-muted-text">EVENT</p>
                        <div className="flex flex-wrap items-center gap-2">
                            <h1 className="min-w-0 break-words text-lg font-bold text-ui-primary">{event.eventName}</h1>
                            {isEventCancelled ? (
                                <span
                                    aria-label="イベント中止"
                                    className="inline-flex rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700"
                                >
                                    中止
                                </span>
                            ) : null}
                        </div>
                    </div>
                    <DetailShareLinkButton
                        reportSourceContext={
                            setlistStructure
                                ? `event-setlist:${setlistStructure.algorithmVersion}:${setlistStructure.inputFingerprint.slice(0, 16)}`
                                : undefined
                        }
                    />
                </div>
                {tags.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                        {tags.map((tag) => (
                            <span
                                key={tag}
                                className={EVENT_DETAIL_TAG_CLASS}
                            >
                                {tag}
                            </span>
                        ))}
                    </div>
                )}
                {singleStage ? (
                    <div className="mt-3 border-t border-ui-default pt-2 text-sm text-ui-secondary">
                        <p>
                            {formatDateYmd(singleStage.date)} / 開演 {formatTimeHm(singleStage.startTime)}
                            {(() => {
                                const pattern = normalizeRegisteredStagePattern(singleStage.pattern);
                                return pattern ? `【${pattern}】` : "";
                            })()}
                        </p>
                        <button
                            type="button"
                            onClick={() => onOpenVenue(singleStage.venueId)}
                            className="mt-0.5 text-left text-ui-link hover:underline"
                        >
                            @ {singleStage.venueName}
                            {singleStage.prefectureName ? ` (${singleStage.prefectureName})` : ""}
                        </button>
                    </div>
                ) : null}
            </DetailPanel>

            {loadingExtras ? (
                <DetailPanel className="p-4 text-sm text-ui-secondary">
                    <LoadingMessage label="追加の公演情報を読み込み中…" />
                </DetailPanel>
            ) : null}

            {performers.length > 0 ? (
                <DetailPanel className="p-4">
                    <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-ui-primary">
                        <UsersIcon className="h-4 w-4" />
                        出演者
                    </h2>
                    <PerformerList
                        performers={performers}
                        onOpenMember={onOpenMember}
                        onOpenGroup={onOpenGroup}
                    />
                </DetailPanel>
            ) : null}

            {singleStage ? (
                <section id="setlist" className="scroll-mt-4">
                    <StageDetailPage
                        db={db}
                        stageId={singleStage.stageId}
                        embedded
                        onOpenEvent={() => {}}
                        onOpenSong={onOpenSong ?? (() => {})}
                        onOpenArtist={() => {}}
                        onOpenMember={onOpenMember}
                        onOpenGroup={onOpenGroup}
                    />
                </section>
            ) : null}

            {setlistStructure && !singleStage && !hideEventSetlistAggregate ? (
                <EventSetlistStructurePanel
                    structure={setlistStructure}
                    stages={stages}
                    onOpenStage={onOpenStage}
                    onOpenSong={onOpenSong}
                    performanceTrends={performanceTrends}
                    loadSongStageIds={
                        db.getEventSetlistSongStageIds
                            ? (songId) => db.getEventSetlistSongStageIds!(eventId, songId)
                            : undefined
                    }
                    loadStageSetlists={(stageId) => db.getStageSetlists(stageId)}
                />
            ) : null}

            {stages.length > 1 ? (
                <DetailPanel className="p-4">
                    <div className="mb-3 space-y-3">
                        <div className="py-1">
                            <div className="flex items-end justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                    <p className="text-[10px] font-semibold tracking-[0.12em] text-ui-muted-text">
                                        開催日程
                                    </p>
                                    <p className="mt-0.5 whitespace-nowrap text-sm font-bold leading-6 text-ui-primary sm:text-lg">
                                        {eventScheduleLabel}
                                        {isEventCancelled ? (
                                            <span
                                                aria-label="イベント中止"
                                                className="ml-2 inline-flex align-middle rounded bg-red-100 px-2 py-0.5 text-xs font-semibold leading-5 text-red-700"
                                            >
                                                中止
                                            </span>
                                        ) : null}
                                    </p>
                                </div>
                                <div className="shrink-0 text-right">
                                    <p className="text-[10px] font-semibold tracking-[0.12em] text-ui-muted-text">
                                        公演数
                                    </p>
                                    <p className="mt-0.5 whitespace-nowrap text-sm font-bold leading-6 text-ui-primary sm:text-base">
                                        全{stages.length}公演
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                    <DetailResponsiveTable
                        rows={stages}
                        rowKey={(stage) => stage.stageId}
                        disablePagination
                        disableSorting
                        hideSummary
                        mobileRowClassName="border-b border-ui-default bg-ui-surface px-3 py-2 first:border-t first:border-ui-default"
                        columns={(() => {
                        const columns = [
                            {
                                key: "eventStageNumber",
                                header: "#",
                                mobileHidden: true,
                                render: (stage: StageDetail) =>
                                    stage.eventStageNumber
                                        ? stage.eventStageNumber
                                        : "-",
                            },
                            {
                                key: "detail",
                                header: "セトリ",
                                mobileHidden: true,
                                render: (stage: StageDetail) => (
                                    <div className="flex items-center gap-1">
                                        {stage.totalPerformances > 0 ? (
                                            <button
                                                type="button"
                                                onClick={() => onOpenStage(stage.stageId)}
                                                className="inline-flex h-8 w-8 items-center justify-center rounded-none text-ui-link hover:bg-ui-info-soft"
                                                title="ステージ詳細"
                                                aria-label="ステージ詳細"
                                            >
                                                <SetlistIcon className="h-4 w-4" />
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setSubmissionTarget({
                                                        stageId: stage.stageId,
                                                        eventId: stage.eventId,
                                                        eventName: event.eventName,
                                                        stageDate: stage.date,
                                                        startTime: stage.startTime,
                                                        venueName: stage.venueName,
                                                        pattern: stage.pattern,
                                                    })
                                                }
                                                className="inline-flex whitespace-nowrap rounded-none border border-ui-strong bg-ui-surface px-2 py-1 text-xs font-semibold text-ui-secondary hover:bg-ui-subtle"
                                            >
                                                セトリ投稿
                                            </button>
                                        )}
                                    </div>
                                ),
                            },
                            {
                                key: "date",
                                header: "日程",
                                mobileHidden: true,
                                render: (stage: StageDetail) => formatDateYmd(stage.date),
                            },
                            {
                                key: "time",
                                header: "開演時間",
                                mobileHidden: true,
                                render: (stage: StageDetail) => formatTimeHm(stage.startTime),
                            },
                            {
                                key: "mobileCardMain",
                                header: "",
                                desktopClassName: "md:hidden",
                                mobileLabelClassName: "hidden",
                                mobileValueClassName: "col-span-2",
                                render: (stage: StageDetail) => {
                                    const dateLabel = formatDateYmd(stage.date);
                                    const timeLabel = formatTimeHm(stage.startTime);
                                    const dateTimeLabel =
                                        timeLabel && timeLabel !== "-"
                                            ? `${dateLabel} ${timeLabel}`
                                            : dateLabel;
                                    const venueAreaLabel = stage.prefectureName
                                        ? `${stage.venueName}（${stage.prefectureName}）`
                                        : stage.venueName;

                                    return (
                                        <div className="grid grid-cols-[auto_1fr] items-start gap-x-2 gap-y-0.5">
                                            <div className="row-span-2 flex flex-col items-center gap-1 self-center">
                                                <span className="text-xs font-semibold leading-none text-ui-secondary">
                                                    {stage.eventStageNumber
                                                        ? `#${stage.eventStageNumber}`
                                                        : "-"}
                                                </span>
                                                {stage.totalPerformances > 0 ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => onOpenStage(stage.stageId)}
                                                        className="inline-flex h-6 w-6 items-center justify-center rounded-none text-ui-link hover:bg-ui-info-soft"
                                                        title="ステージ詳細"
                                                        aria-label="ステージ詳細"
                                                    >
                                                        <SetlistIcon className="block h-4 w-4" />
                                                    </button>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setSubmissionTarget({
                                                                stageId: stage.stageId,
                                                                eventId: stage.eventId,
                                                                eventName: event.eventName,
                                                                stageDate: stage.date,
                                                                startTime: stage.startTime,
                                                                venueName: stage.venueName,
                                                                pattern: stage.pattern,
                                                            })
                                                        }
                                                        className="inline-flex rounded-none border border-ui-strong bg-ui-surface px-1.5 py-0.5 text-[10px] font-semibold text-ui-secondary"
                                                    >
                                                        投稿
                                                    </button>
                                                )}
                                                {commercialRecordingStageIds.has(stage.stageId) ? (
                                                    <CommercialRecordingTag
                                                        onClick={() => {
                                                            onOpenStage(stage.stageId);
                                                            window.location.hash = "commercial-recording";
                                                        }}
                                                        iconOnly
                                                    />
                                                ) : null}
                                            </div>
                                            <div className="col-start-2 flex min-w-0 items-baseline gap-2">
                                                <p className="min-w-0 truncate text-xs text-ui-primary">
                                                    {dateTimeLabel}
                                                </p>
                                                {(() => {
                                                    const pattern = normalizeRegisteredStagePattern(stage.pattern);
                                                    return pattern ? (
                                                        <>
                                                            <span aria-hidden="true" className="shrink-0 text-slate-300">|</span>
                                                            <span className="shrink-0 text-xs font-bold tracking-wide text-ui-primary">
                                                                {pattern}
                                                            </span>
                                                        </>
                                                    ) : null;
                                                })()}
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => onOpenVenue(stage.venueId)}
                                                className="col-start-2 truncate text-left text-xs text-ui-link hover:underline"
                                            >
                                                {venueAreaLabel}
                                            </button>
                                            {stage.cancelled ? (
                                                <span className="col-start-2 inline-flex w-fit rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                                                    中止
                                                </span>
                                            ) : null}
                                        </div>
                                    );
                                },
                            },
                            {
                                key: "venue",
                                header: "会場",
                                mobileHidden: true,
                                sortValue: (stage: StageDetail) => stage.venueName,
                                render: (stage: StageDetail) => (
                                    <button
                                        type="button"
                                        onClick={() => onOpenVenue(stage.venueId)}
                                        className="text-left text-ui-link hover:underline"
                                    >
                                        {stage.venueName}
                                    </button>
                                ),
                            },
                            {
                                key: "prefecture",
                                header: "都道府県",
                                mobileHidden: true,
                                render: (stage: StageDetail) => stage.prefectureName || "-",
                            },
                            {
                                key: "totalPerformances",
                                header: "曲数",
                                mobileHidden: true,
                                render: (stage: StageDetail) => stage.totalPerformances,
                            },
                        ];
                        if (hasPatternColumn) {
                            columns.push({
                                key: "pattern",
                                header: "パターン",
                                mobileHidden: true,
                                render: (stage: StageDetail) =>
                                    normalizeRegisteredStagePattern(stage.pattern) || "-",
                            });
                        }
                        if (hasRemarksColumn) {
                            columns.push({
                                key: "status",
                                header: "備考",
                                mobileHidden: true,
                                render: (stage: StageDetail) =>
                                    stage.cancelled ? (
                                        <span className="inline-flex rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">
                                            中止
                                        </span>
                                    ) : (
                                        <span className="text-ui-disabled">-</span>
                                    ),
                            });
                        }
                        columns.push({
                            key: "commercialRecording",
                            header: "映像作品",
                            mobileHidden: true,
                            render: (stage: StageDetail) =>
                                commercialRecordingStageIds.has(stage.stageId) ? (
                                    <CommercialRecordingTag
                                        onClick={() => {
                                            onOpenStage(stage.stageId);
                                            window.location.hash = "commercial-recording";
                                        }}
                                        iconOnly
                                    />
                                ) : (
                                    <span className="text-ui-disabled">-</span>
                                ),
                        });
                            return columns;
                        })()}
                    />
                </DetailPanel>
            ) : null}

            {liveRecordingReleases.length > 0 ? (
                <LiveRecordingReleasePanel
                    releases={liveRecordingReleases}
                    title="このイベントに関連する映像作品"
                    showUnspecifiedStages
                />
            ) : null}

            {!singleStage && officialLiveVideoCues.length > 0 ? (
                <OfficialLiveVideoPanel
                    cues={officialLiveVideoCues}
                    activeCueId={activeVideoCueId}
                    onSelectCue={(cueId) => setActiveVideoCue({ eventId, cueId })}
                    title="このイベントの公式ライブ映像"
                    variant="gallery"
                />
            ) : null}

            <SetlistSubmissionModal
                open={submissionTarget !== null}
                target={submissionTarget}
                db={db}
                onClose={() => setSubmissionTarget(null)}
            />
        </div>
    );
}

import { useCallback, useState, type ReactNode } from "react";

import { SearchSortableHeader } from "./SearchSortableHeader";
import { normalizeRegisteredStagePattern } from "../../lib/stagePattern";
import {
    formatDateRangeYmd,
    formatDateYmd,
    formatTimeHm,
    parseTags,
} from "../../lib/uiFormat";
import {
    CommercialRecordingLinkModal,
} from "../commercialRecording/CommercialRecordingLinkModal";
import {
    CalendarIcon,
    MicrophoneIcon,
    MinusIcon,
    PlusIcon,
    SetlistIcon,
    VenueIcon,
    LinkTextButton,
    LoadingMessage,
    PlayIcon,
    VideoWorkIcon,
    type TextSizeLevel,
} from "../ui";
import { EVENT_TAG_CHIP_CLASS } from "../ui/eventTagClass";
import { SortArrowIndicator } from "../ui/SortArrowIndicator";

import type {
    SearchResponse,
    SearchResultRow,
    SearchUnit,
    SortBy,
    SortOrder,
} from "../../lib/setlistSearchDb/types";
import type { SetlistSubmissionTarget } from "../setlistSubmission/SetlistSubmissionModal";

type SharedProps = {
    searchUnit: SearchUnit;
    result: SearchResponse;
    onOpenEvent: (eventId: number) => void;
    onOpenStage: (stageId: number) => void;
    onOpenVenue: (venueId: number) => void;
    onOpenSong: (songId: number) => void;
    onOpenArtist?: (artistId: number) => void;
    onPlayOfficialLiveVideo?: (stageId: number, songId: number) => void;
    onSubmitSetlist?: (target: SetlistSubmissionTarget) => void;
    getPrefectureNameById?: (id: number | null) => string;
    eventStagesById?: Record<number, SearchResultRow[]>;
    loadingEventIds?: Set<number>;
    onExpandEvent?: (eventId: number) => void;
};

type SearchResultsDesktopTableProps = SharedProps & {
    tableHeaders: Array<{
        label: string;
        sortBy?: SortBy;
    }>;
    sortBy: SortBy;
    sortOrder: SortOrder;
    onHeaderSort: (column?: SortBy) => void;
    visible: boolean;
    groupByEvent?: boolean;
    density?: TextSizeLevel;
};

type SearchResultsCardsProps = SharedProps & {
    visible: boolean;
    groupByEvent?: boolean;
};

type StageEventGroup = {
    eventId: number;
    eventName: string;
    tags: string[];
    totalPerformances: number;
    stages: SearchResultRow[];
    summary?: SearchResultRow;
};

const isEventSummaryRow = (row: SearchResultRow): boolean =>
    row.is_event_summary === true;

const isExpandableEventGroup = (group: StageEventGroup): boolean =>
    group.summary ? (group.summary.event_stage_count ?? 0) > 0 : group.stages.length > 1;

const getGroupCountableStageCount = (group: StageEventGroup): number =>
    group.summary?.total_stages ?? getCountableStageCount(group.stages);

const getGroupRegisteredSetlistStageCount = (group: StageEventGroup): number =>
    group.summary?.registered_setlist_stages ?? getRegisteredSetlistStageCount(group.stages);

const isGroupedEventCancelled = (group: StageEventGroup): boolean =>
    group.summary?.cancelled === true || isEventCancelled(group.stages);

const getGroupDateLabel = (group: StageEventGroup): string =>
    group.summary
        ? formatDateRangeYmd(
              group.summary.event_first_date,
              group.summary.event_last_date,
              "-",
          )
        : formatStageGroupDate(group.stages);

const getGroupVenueLabel = (group: StageEventGroup): string =>
    group.summary?.venue_name ?? formatStageGroupVenue(group.stages);

const RESULT_TAG_CLASS = EVENT_TAG_CHIP_CLASS;

type ResultLinkButtonProps = {
    onClick: () => void;
    children: ReactNode;
    className?: string;
};

function ResultLinkButton({
    onClick,
    children,
    className = "",
}: ResultLinkButtonProps) {
    return (
        <LinkTextButton onClick={onClick} className={className}>
            {children}
        </LinkTextButton>
    );
}

function OfficialLiveVideoLink({
    onClick,
    className = "",
    compact = false,
    small = false,
}: {
    onClick?: () => void;
    className?: string;
    compact?: boolean;
    small?: boolean;
}) {
    const sizeClassName = compact
        ? "h-6 w-6"
        : small
          ? "gap-0.5 px-1 py-px text-[10px] leading-3"
          : "gap-1 px-1.5 py-0.5";
    const iconClassName = compact ? "h-3.5 w-3.5" : small ? "h-2.5 w-2.5" : "h-3 w-3";

    if (!onClick) {
        return (
            <span
                className={`inline-flex shrink-0 items-center justify-center border border-red-700 bg-red-600 text-[11px] font-bold leading-4 text-white shadow-[1px_1px_0_rgba(127,29,29,0.5)] ${sizeClassName} ${className}`.trim()}
                aria-label="ライブ映像あり"
                title="ライブ映像あり"
            >
                <PlayIcon className={iconClassName} />
                {compact ? <span className="sr-only">ライブ映像あり</span> : "ライブ映像"}
            </span>
        );
    }

    return (
        <button
            type="button"
            onClick={onClick}
            className={`inline-flex shrink-0 items-center justify-center border border-red-700 bg-red-600 text-[11px] font-bold leading-4 text-white shadow-[1px_1px_0_rgba(127,29,29,0.5)] hover:bg-red-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 ${sizeClassName} ${className}`.trim()}
            aria-label="ライブ映像を再生"
            title="ライブ映像を再生"
        >
            <PlayIcon className={iconClassName} />
            {compact ? <span className="sr-only">ライブ映像</span> : "ライブ映像"}
        </button>
    );
}

type ResultTagListProps = {
    tags: string[];
    tagKeyPrefix: string;
    max?: number;
    showRestCount?: boolean;
};

function ResultTagList({
    tags,
    tagKeyPrefix,
    max = 3,
    showRestCount = false,
}: ResultTagListProps) {
    if (tags.length === 0) {
        return <span className="text-ui-disabled">—</span>;
    }
    return (
        <div className="flex flex-wrap gap-1">
            {tags.slice(0, max).map((tag) => (
                <span key={`${tagKeyPrefix}-${tag}`} className={RESULT_TAG_CLASS}>
                    {tag}
                </span>
            ))}
            {showRestCount && tags.length > max ? (
                <span className="text-xs text-ui-muted-text">+{tags.length - max}</span>
            ) : null}
        </div>
    );
}

function OfficialLiveVideoTag() {
    return (
        <span
            className={`${RESULT_TAG_CLASS} inline-flex items-center gap-0.5 !border-red-700 !bg-red-600 !text-white shadow-[1px_1px_0_rgba(127,29,29,0.5)]`}
            aria-label="ライブ映像あり"
            title="ライブ映像あり"
        >
            <PlayIcon className="h-2.5 w-2.5" />
            動画
        </span>
    );
}

export function CommercialRecordingTag({
    href,
    onClick,
    searchQuery,
    compact = false,
    responsiveCompact = false,
    iconOnly = false,
}: {
    href?: string;
    onClick?: () => void;
    searchQuery?: string;
    compact?: boolean;
    responsiveCompact?: boolean;
    iconOnly?: boolean;
}) {
    const [modalOpen, setModalOpen] = useState(false);
    const closeModal = useCallback(() => setModalOpen(false), []);
    const baseClassName = `${RESULT_TAG_CLASS} !border-violet-800 !bg-violet-600 !text-white shadow-[1px_1px_0_rgba(91,33,182,0.5)]`;
    const className = iconOnly
        ? `${baseClassName} inline-flex h-6 w-6 items-center justify-center gap-1 p-0`
        : responsiveCompact
          ? `${baseClassName} inline-flex h-5 w-5 items-center justify-center gap-1 p-0 md:h-auto md:w-auto md:gap-1 md:px-1.5 md:py-[1px]`
          : compact
            ? `${baseClassName} inline-flex h-[18px] w-[18px] items-center justify-center p-0`
            : `${baseClassName} inline-flex items-center gap-1`;
    const iconClassName = iconOnly
        ? "h-[22px] w-[22px]"
        : responsiveCompact
          ? "h-3 w-3 shrink-0 md:h-3 md:w-3"
          : compact
            ? "h-3.5 w-3.5"
            : "h-3 w-3";
    const label = iconOnly ? (
        <span className="sr-only">映像作品</span>
    ) : compact || responsiveCompact ? (
        <span className={responsiveCompact ? "sr-only md:not-sr-only" : "sr-only"}>
            映像作品
        </span>
    ) : "映像作品";
    if (href) {
        return (
            <>
                <button
                    type="button"
                    onClick={() => setModalOpen(true)}
                    className={`${className} hover:bg-violet-700`}
                    aria-label="映像作品のリンクを開く"
                    title="映像作品のリンクを開く"
                >
                    <VideoWorkIcon className={iconClassName} />
                    {label}
                </button>
                <CommercialRecordingLinkModal
                    open={modalOpen}
                    onClose={closeModal}
                    title={searchQuery || "映像作品"}
                    officialUrl={href}
                    searchQuery={searchQuery}
                />
            </>
        );
    }
    if (!onClick) {
        return (
            <span className={className} aria-label="映像作品あり" title="映像作品あり">
                <VideoWorkIcon className={iconClassName} />
                {label}
            </span>
        );
    }
    return (
        <button
            type="button"
            className={`${className} hover:bg-violet-700`}
            aria-label="映像作品あり"
            title="映像作品あり"
            onClick={onClick}
        >
            <VideoWorkIcon className={iconClassName} />
            {label}
        </button>
    );
}

function ResultTagListWithMediaFlags({
    hasOfficialLiveVideo = false,
    hasCommercialRecording = false,
    commercialRecordingUrl,
    commercialRecordingSearchQuery,
    ...props
}: ResultTagListProps & {
    hasOfficialLiveVideo?: boolean;
    hasCommercialRecording?: boolean;
    commercialRecordingUrl?: string;
    commercialRecordingSearchQuery?: string;
}) {
    return (
        <div className="flex flex-wrap items-center gap-1">
            <ResultTagList {...props} />
            {hasOfficialLiveVideo ? <OfficialLiveVideoTag /> : null}
            {hasCommercialRecording ? (
                <CommercialRecordingTag
                    href={commercialRecordingUrl}
                    searchQuery={commercialRecordingSearchQuery}
                />
            ) : null}
        </div>
    );
}

function ResultTagPills({
    tags,
    tagKeyPrefix,
    max = 3,
}: {
    tags: string[];
    tagKeyPrefix: string;
    max?: number;
}) {
    if (tags.length === 0) return null;
    const [primaryTag, ...restTags] = tags;
    return (
        <div className="flex min-w-0 flex-wrap items-center gap-1">
            <span className="inline-flex border-2 border-ui-strong bg-gray-900 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
                {primaryTag}
            </span>
            {restTags.slice(0, max - 1).map((tag) => (
                <span
                    key={`${tagKeyPrefix}-${tag}`}
                    className="inline-flex border border-ui-default bg-ui-muted px-1.5 py-0.5 text-[10px] font-semibold leading-none text-ui-secondary"
                >
                    {tag}
                </span>
            ))}
            {restTags.length > max - 1 ? (
                <span className="text-[10px] font-semibold leading-none text-ui-muted-text">
                    +{restTags.length - (max - 1)}
                </span>
            ) : null}
        </div>
    );
}

function formatStageDateTime(row: SearchResultRow): string {
    const date = formatDateYmd(row.date_label);
    const time = row.start_time ? formatTimeHm(row.start_time) : "";
    return time ? `${date} ${time}` : date;
}

function formatStagePattern(row: SearchResultRow): string {
    return normalizeRegisteredStagePattern(row.pattern) || "-";
}

function getRegisteredStagePattern(row: SearchResultRow): string | null {
    return normalizeRegisteredStagePattern(row.pattern);
}

function formatStagePatternBrackets(pattern: string): string {
    const first = pattern.at(0);
    const last = pattern.at(-1);
    const isWrapped =
        (first === "[" && last === "]") ||
        (first === "［" && last === "］") ||
        (first === "【" && last === "】");
    const unwrapped = (isWrapped ? pattern.slice(1, -1) : pattern).trim();
    return `【${unwrapped}】`;
}

function formatStageGroupDate(stages: SearchResultRow[]): string {
    if (stages.length === 0) return "-";
    if (stages.length === 1) return formatStageDateTime(stages[0]);
    return formatDateRangeYmd(
        stages[stages.length - 1]?.date_label,
        stages[0]?.date_label,
        "-",
    );
}

function summarizeUniqueValues(values: string[], unitLabel: string): string {
    const unique = Array.from(
        new Set(values.map((value) => value.trim()).filter(Boolean)),
    );
    if (unique.length === 0) return "-";
    if (unique.length === 1) return unique[0] ?? "-";
    return `${unique[0]} ほか${unique.length - 1}${unitLabel}`;
}

function formatStageGroupVenue(stages: SearchResultRow[]): string {
    return summarizeUniqueValues(
        stages.map((stage) => stage.venue_name),
        "会場",
    );
}

function StagePatternText({ pattern }: { pattern: string }) {
    if (pattern === "-") return null;
    return (
        <span className="text-xs font-normal text-ui-muted-text">
            {pattern}
        </span>
    );
}

function isStageCancelled(row: SearchResultRow): boolean {
    return row.cancelled === true;
}

function isEventCancelled(stages: SearchResultRow[]): boolean {
    return stages.length > 0 && stages.every(isStageCancelled);
}

function toSubmissionTarget(row: SearchResultRow): SetlistSubmissionTarget {
    return {
        stageId: row.row_id,
        eventId: row.event_id,
        eventName: row.event_name,
        stageDate: row.date_label,
        startTime: row.start_time,
        venueName: row.venue_name,
        pattern: row.pattern,
    };
}

function getCountableStageCount(stages: SearchResultRow[]): number {
    return stages.filter((stage) => !isStageCancelled(stage)).length;
}

function getRegisteredSetlistStageCount(stages: SearchResultRow[]): number {
    return stages.filter(
        (stage) => !isStageCancelled(stage) && stage.total_performances > 0,
    ).length;
}

function CancelledStageBadge() {
    return (
        <span className="inline-flex min-w-[2.5rem] items-center justify-center whitespace-nowrap border-2 border-red-700 bg-red-600 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white shadow-[1px_1px_0_rgba(127,29,29,0.55)]">
            中止
        </span>
    );
}

function CancelledEventBadge() {
    return (
        <span
            aria-label="イベント中止"
            className="inline-flex min-w-[2.5rem] items-center justify-center whitespace-nowrap border-2 border-red-700 bg-red-600 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white shadow-[1px_1px_0_rgba(127,29,29,0.55)]"
        >
            中止
        </span>
    );
}

function formatStageGroupPrefecture(
    stages: SearchResultRow[],
    getPrefectureNameById?: (id: number | null) => string,
): string {
    if (!getPrefectureNameById) return "-";
    return summarizeUniqueValues(
        stages.map((stage) => getPrefectureNameById(stage.prefecture_id)),
        "都府県",
    );
}

function SetlistOpenButton({
    stageId,
    onOpenStage,
    buttonClassName = "inline-flex h-7 w-7 items-center justify-center rounded-none text-ui-link hover:bg-ui-info-soft",
    label,
}: {
    stageId: number;
    onOpenStage: (stageId: number) => void;
    buttonClassName?: string;
    label?: string;
}) {
    return (
        <button
            type="button"
            onClick={() => onOpenStage(stageId)}
            className={buttonClassName}
            title="セトリ詳細"
            aria-label="セトリ詳細"
        >
            <SetlistIcon className="h-[18px] w-[18px]" />
            {label ? <span>{label}</span> : null}
        </button>
    );
}

function StageSetlistCell({
    stageId,
    totalPerformances,
    onOpenStage,
    onSubmitSetlist,
    cancelled = false,
    emptyLabel = "未登録",
    buttonClassName = "inline-flex h-7 w-7 items-center justify-center rounded-none text-ui-link hover:bg-ui-info-soft",
}: {
    stageId: number;
    totalPerformances: number;
    onOpenStage: (stageId: number) => void;
    onSubmitSetlist?: () => void;
    cancelled?: boolean;
    emptyLabel?: string;
    buttonClassName?: string;
}) {
    if (cancelled) {
        return <CancelledStageBadge />;
    }

    if (totalPerformances <= 0) {
        if (!onSubmitSetlist) {
            return <span className="text-xs text-ui-disabled">{emptyLabel}</span>;
        }
        return (
            <button
                type="button"
                onClick={onSubmitSetlist}
                className="inline-flex whitespace-nowrap rounded-none border border-ui-strong bg-ui-surface px-2 py-1 text-xs font-semibold text-ui-secondary hover:bg-ui-subtle"
            >
                セトリ投稿
            </button>
        );
    }

    return <SetlistOpenButton stageId={stageId} onOpenStage={onOpenStage} buttonClassName={buttonClassName} />;
}

function SetlistLinkCell({
    stageId,
    stageCount = 0,
    onOpenStage,
    buttonClassName,
    label,
    showMultipleAsButton = false,
}: {
    stageId: number;
    stageCount?: number;
    onOpenStage: (stageId: number) => void;
    buttonClassName?: string;
    label?: string;
    showMultipleAsButton?: boolean;
}) {
    if (stageCount > 1 && !showMultipleAsButton) {
        return <span className="text-xs text-ui-muted-text">{stageCount}公演</span>;
    }
    return (
        <SetlistOpenButton
            stageId={stageId}
            onOpenStage={onOpenStage}
            buttonClassName={buttonClassName}
            label={label}
        />
    );
}

function useStageGroupCollapseState(
    stageGroups: StageEventGroup[],
    onExpandEvent?: (eventId: number) => void,
) {
    const collapsibleEventIds = stageGroups
        .filter(isExpandableEventGroup)
        .map((group) => group.eventId);
    const groupKey = collapsibleEventIds.join(",");
    const [collapseState, setCollapseState] = useState<{
        key: string;
        ids: Set<number>;
    }>(() => ({
        key: groupKey,
        ids: new Set(collapsibleEventIds),
    }));
    const collapsedEventIds =
        collapseState.key === groupKey
            ? collapseState.ids
            : new Set(collapsibleEventIds);

    const toggleEventCollapsed = (eventId: number) => {
        if (collapsedEventIds.has(eventId)) {
            onExpandEvent?.(eventId);
        }
        setCollapseState(() => {
            const next = new Set(collapsedEventIds);
            if (next.has(eventId)) {
                next.delete(eventId);
            } else {
                next.add(eventId);
            }
            return { key: groupKey, ids: next };
        });
    };

    const collapseAllGroups = () => {
        setCollapseState({
            key: groupKey,
            ids: new Set(collapsibleEventIds),
        });
    };

    const expandAllGroups = () => {
        for (const eventId of collapsibleEventIds) {
            onExpandEvent?.(eventId);
        }
        setCollapseState({ key: groupKey, ids: new Set() });
    };

    return {
        areAllExpanded: collapsibleEventIds.length > 0 && collapsedEventIds.size === 0,
        collapsibleEventIds,
        collapseAllGroups,
        collapsedEventIds,
        expandAllGroups,
        toggleEventCollapsed,
    };
}

export function SearchResultsDesktopTable({
    searchUnit,
    result,
    tableHeaders,
    sortBy,
    sortOrder,
    onHeaderSort,
    onOpenEvent,
    onOpenStage,
    onOpenVenue,
    onOpenSong,
    onOpenArtist,
    onPlayOfficialLiveVideo,
    onSubmitSetlist,
    getPrefectureNameById,
    visible,
    groupByEvent = false,
    density = "standard",
    eventStagesById = {},
    loadingEventIds = new Set<number>(),
    onExpandEvent,
}: SearchResultsDesktopTableProps) {
    const playOfficialLiveVideo =
        searchUnit === "setlist"
            ? (onPlayOfficialLiveVideo ?? ((stageId: number) => onOpenStage(stageId)))
            : undefined;
    const officialLiveVideoClick = (stageId: number, songId: number) =>
        playOfficialLiveVideo
            ? () => playOfficialLiveVideo(stageId, songId)
            : undefined;
    const stageGroups = groupByEvent
        ? groupStageRowsByEvent(result.rows, eventStagesById)
        : [];
    const {
        areAllExpanded,
        collapsibleEventIds,
        collapseAllGroups,
        collapsedEventIds,
        expandAllGroups,
        toggleEventCollapsed,
    } = useStageGroupCollapseState(stageGroups, onExpandEvent);
    const toggleAllGroups = () => {
        if (areAllExpanded) {
            collapseAllGroups();
            return;
        }
        expandAllGroups();
    };
    const desktopTableHeaders = (() => {
        if (searchUnit !== "setlist") return tableHeaders;
        const patternHeader = tableHeaders.find((header) => header.label === "パターン") ?? {
            label: "パターン",
        };
        const headersWithoutPattern = tableHeaders.filter((header) => header.label !== "パターン");
        const eventIndex = headersWithoutPattern.findIndex((header) => header.label === "イベント");
        headersWithoutPattern.splice(eventIndex + 1, 0, patternHeader);
        headersWithoutPattern.push({ label: "タグ" });
        return headersWithoutPattern;
    })();
    const tableTextClass = {
        tiny: "text-[10px]",
        compact: "text-[11px]",
        small: "text-xs",
        standard: "text-sm",
        large: "text-base",
        xlarge: "text-lg",
    }[density];

    return (
        <div className={visible ? "hidden overflow-x-auto md:block" : "hidden"}>
            <table className={`w-full border-collapse ${tableTextClass}`}>
                <thead className="bg-red-600">
                    <tr>
                        {desktopTableHeaders.map((header, index) => {
                            const isFirst = index === 0;
                            if (
                                isFirst &&
                                searchUnit === "stage" &&
                                groupByEvent &&
                                collapsibleEventIds.length > 0
                            ) {
                                return (
                                    <th
                                        key={`${header.label}-toggle`}
                                        className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-white whitespace-nowrap"
                                    >
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={toggleAllGroups}
                                                className="inline-flex h-5 w-5 items-center justify-center rounded-none text-white/90 hover:text-white"
                                                title={
                                                    areAllExpanded
                                                        ? "すべて折りたたむ"
                                                        : "すべて展開"
                                                }
                                                aria-label={
                                                    areAllExpanded
                                                        ? "すべて折りたたむ"
                                                        : "すべて展開"
                                                }
                                            >
                                                {areAllExpanded ? (
                                                    <MinusIcon className="h-4 w-4" />
                                                ) : (
                                                    <PlusIcon className="h-4 w-4" />
                                                )}
                                            </button>
                                            {header.sortBy ? (
                                                <button
                                                    type="button"
                                                    onClick={() => onHeaderSort(header.sortBy)}
                                                    className="inline-flex items-center gap-1 whitespace-nowrap text-white"
                                                    title={`${header.label}で並び替え`}
                                                >
                                                    <span>{header.label}</span>
                                                    <SortArrowIndicator
                                                        active={sortBy === header.sortBy}
                                                        order={sortOrder}
                                                        className="ml-0.5 inline-flex flex-col gap-[2px] leading-[0.72] text-[9px] select-none"
                                                        activeClassName="text-white"
                                                        inactiveClassName="text-white/45"
                                                        neutralClassName="text-white/75"
                                                    />
                                                </button>
                                            ) : (
                                                <span>{header.label}</span>
                                            )}
                                        </div>
                                    </th>
                                );
                            }
                            return (
                                <SearchSortableHeader
                                    key={header.label}
                                    label={header.label}
                                    sortable={Boolean(header.sortBy)}
                                    active={header.sortBy ? sortBy === header.sortBy : false}
                                    sortOrder={sortOrder}
                                    onSort={() => onHeaderSort(header.sortBy)}
                                    thClassName={`px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-white whitespace-nowrap ${
                                        header.sortBy ? "hover:bg-red-700" : ""
                                    }`}
                                    buttonClassName="inline-flex items-center gap-1 whitespace-nowrap"
                                    activeIconClassName="text-white"
                                    inactiveIconClassName="text-white/45"
                                />
                            );
                        })}
                    </tr>
                </thead>
                <tbody className="divide-y divide-ui-subtle-border">
                    {searchUnit === "stage" && groupByEvent
                        ? stageGroups.flatMap((group) => {
                              if (!group.summary && group.stages.length === 1) {
                                  const stageRow = group.stages[0];
                                  const tags = parseTags(stageRow.event_tags_json);
                                  return (
                                      <tr
                                          key={`stage-single-${stageRow.row_id}`}
                                          className="hover:bg-ui-muted"
                                      >
                                          <td className="px-3 py-3">
                                              <div className="flex flex-col gap-0.5">
                                                  <div className="flex flex-wrap items-center gap-1.5">
                                                      <ResultLinkButton
                                                          onClick={() => onOpenEvent(stageRow.event_id)}
                                                      >
                                                          {stageRow.event_name}
                                                      </ResultLinkButton>
                                                  </div>
                                              </div>
                                          </td>
                                          <td className="px-3 py-3">
                                              <StageSetlistCell
                                                  stageId={stageRow.row_id}
                                                  totalPerformances={stageRow.total_performances}
                                                  onOpenStage={onOpenStage}
                                                  cancelled={isStageCancelled(stageRow)}
                                                  onSubmitSetlist={() =>
                                                      onSubmitSetlist?.(toSubmissionTarget(stageRow))
                                                  }
                                              />
                                          </td>
                                          <td className="px-3 py-3">
                                              {formatDateYmd(stageRow.date_label)}
                                          </td>
                                          <td className="px-3 py-3">
                                              {formatTimeHm(stageRow.start_time)}
                                          </td>
                                          <td className="px-3 py-3">
                                              <ResultLinkButton
                                                  onClick={() => onOpenVenue(stageRow.venue_id)}
                                              >
                                                  {stageRow.venue_name}
                                              </ResultLinkButton>
                                          </td>
                                          <td className="px-3 py-3">
                                              {getPrefectureNameById
                                                  ? getPrefectureNameById(stageRow.prefecture_id)
                                                  : "-"}
                                          </td>
                                          <td className="px-3 py-3">
                                              <ResultTagListWithMediaFlags
                                                  hasOfficialLiveVideo={stageRow.has_official_live_video}
                                                  hasCommercialRecording={stageRow.has_commercial_recording}
                                                  commercialRecordingUrl={stageRow.commercial_recording_url ?? undefined}
                                                  commercialRecordingSearchQuery={stageRow.event_name}
                                                  tags={tags}
                                                  tagKeyPrefix={`stage-tag-single-${stageRow.row_id}`}
                                              />
                                          </td>
                                      </tr>
                                  );
                              }

                              const isCollapsed = collapsedEventIds.has(group.eventId);
                              const registeredSetlistStageCount =
                                  getGroupRegisteredSetlistStageCount(group);
                              const countableStageCount = getGroupCountableStageCount(group);
                              const eventCancelled = isGroupedEventCancelled(group);
                              const officialLiveVideoStage = group.summary?.has_official_live_video
                                  ? group.summary
                                  : group.stages.find((stage) => stage.has_official_live_video);
                              const groupCommercialRecordingUrl = [group.summary, ...group.stages]
                                  .map((stage) => stage?.commercial_recording_url)
                                  .find((url) => url != null);
                              const headerRow = (
                                  <tr
                                      key={`stage-group-header-${group.eventId}`}
                                      className="bg-ui-muted"
                                      >
                                          <td className="px-3 py-3 font-semibold">
                                          <div className="flex items-center gap-2">
                                              <button
                                                  type="button"
                                                  onClick={() =>
                                                      toggleEventCollapsed(group.eventId)
                                                  }
                                                  className="text-ui-secondary hover:text-ui-primary"
                                                  aria-label={
                                                      isCollapsed
                                                          ? "ステージを展開"
                                                          : "ステージを折りたたむ"
                                                  }
                                                  title={
                                                      isCollapsed
                                                          ? "ステージを展開"
                                                          : "ステージを折りたたむ"
                                                  }
                                              >
                                                  {isCollapsed ? (
                                                      <PlusIcon className="h-4 w-4" />
                                                  ) : (
                                                      <MinusIcon className="h-4 w-4" />
                                                  )}
                                              </button>
                                              <ResultLinkButton
                                                  onClick={() => onOpenEvent(group.eventId)}
                                              >
                                                  {group.eventName}
                                              </ResultLinkButton>
                                              {eventCancelled ? <CancelledEventBadge /> : null}
                                              <span className="text-xs font-normal text-ui-secondary">
                                                  （{countableStageCount}公演）
                                              </span>
                                          </div>
                                      </td>
                                      <td className="px-3 py-3 text-xs text-ui-secondary">
                                          {registeredSetlistStageCount}件
                                      </td>
                                      <td className="px-3 py-3 text-xs text-ui-secondary">
                                          {getGroupDateLabel(group)}
                                      </td>
                                      <td className="px-3 py-3 text-xs text-ui-secondary">-</td>
                                      <td className="px-3 py-3 text-xs text-ui-secondary">-</td>
                                      <td className="px-3 py-3 text-xs text-ui-secondary">-</td>
                                      <td className="px-3 py-3">
                                          <ResultTagListWithMediaFlags
                                              hasOfficialLiveVideo={Boolean(officialLiveVideoStage)}
                                              hasCommercialRecording={[group.summary, ...group.stages].some(
                                                  (stage) => stage?.has_commercial_recording,
                                              )}
                                              commercialRecordingUrl={groupCommercialRecordingUrl}
                                              commercialRecordingSearchQuery={group.eventName}
                                              tags={group.tags}
                                              tagKeyPrefix={`event-tag-${group.eventId}`}
                                          />
                                      </td>
                                  </tr>
                              );
                              if (isCollapsed) {
                                  return headerRow;
                              }
                              if (loadingEventIds.has(group.eventId)) {
                                  return [
                                      headerRow,
                                      <tr key={`stage-group-loading-${group.eventId}`}>
                                          <td colSpan={7} className="px-3 py-3 text-sm text-ui-muted-text">
                                              <LoadingMessage label="公演を読み込み中…" size="sm" />
                                          </td>
                                      </tr>,
                                  ];
                              }
                              const stageRows = group.stages.map((stageRow) => {
                                  const tags = parseTags(stageRow.event_tags_json);
                                  return (
                                      <tr
                                          key={`stage-group-stage-${stageRow.row_id}`}
                                          className="hover:bg-ui-muted"
                                      >
                                          <td className="px-3 py-3 text-ui-muted-text">
                                              <div className="flex items-center gap-1.5">
                                                  <span>└</span>
                                                  <StagePatternText
                                                      pattern={formatStagePattern(stageRow)}
                                                  />
                                              </div>
                                          </td>
                                          <td className="px-3 py-3">
                                              <StageSetlistCell
                                                  stageId={stageRow.row_id}
                                                  totalPerformances={stageRow.total_performances}
                                                  onOpenStage={onOpenStage}
                                                  cancelled={isStageCancelled(stageRow)}
                                                  onSubmitSetlist={() =>
                                                      onSubmitSetlist?.(toSubmissionTarget(stageRow))
                                                  }
                                              />
                                          </td>
                                          <td className="px-3 py-3">
                                              {formatDateYmd(stageRow.date_label)}
                                          </td>
                                          <td className="px-3 py-3">
                                              {formatTimeHm(stageRow.start_time)}
                                          </td>
                                          <td className="px-3 py-3">
                                              <ResultLinkButton
                                                  onClick={() => onOpenVenue(stageRow.venue_id)}
                                              >
                                                  {stageRow.venue_name}
                                              </ResultLinkButton>
                                          </td>
                                          <td className="px-3 py-3">
                                              {getPrefectureNameById
                                                  ? getPrefectureNameById(stageRow.prefecture_id)
                                                  : "-"}
                                          </td>
                                          <td className="px-3 py-3">
                                              <ResultTagListWithMediaFlags
                                                  hasOfficialLiveVideo={stageRow.has_official_live_video}
                                                  hasCommercialRecording={stageRow.has_commercial_recording}
                                                  commercialRecordingUrl={stageRow.commercial_recording_url ?? undefined}
                                                  commercialRecordingSearchQuery={stageRow.event_name}
                                                  tags={tags}
                                                  tagKeyPrefix={`stage-tag-${stageRow.row_id}`}
                                              />
                                          </td>
                                      </tr>
                                  );
                              });
                              return [headerRow, ...stageRows];
                          })
                        : result.rows.map((row, index) => {
                              if (searchUnit === "stage") {
                                  const tags = parseTags(row.event_tags_json);
                                  return (
                                      <tr
                                          key={`${searchUnit}-${row.row_id}`}
                                          className="hover:bg-ui-muted"
                                      >
                                          <td className="px-3 py-3">
                                              <div className="flex flex-col gap-0.5">
                                                  <div className="flex flex-wrap items-center gap-1.5">
                                                      <ResultLinkButton
                                                          onClick={() => onOpenEvent(row.event_id)}
                                                      >
                                                          {row.event_name}
                                                      </ResultLinkButton>
                                                  </div>
                                                  <StagePatternText
                                                      pattern={formatStagePattern(row)}
                                                  />
                                              </div>
                                          </td>
                                          <td className="px-3 py-3">
                                              <StageSetlistCell
                                                  stageId={row.row_id}
                                                  totalPerformances={row.total_performances}
                                                  onOpenStage={onOpenStage}
                                                  cancelled={isStageCancelled(row)}
                                                  onSubmitSetlist={() =>
                                                      onSubmitSetlist?.(toSubmissionTarget(row))
                                                  }
                                              />
                                          </td>
                                          <td className="px-3 py-3">
                                              {formatDateYmd(row.date_label)}
                                          </td>
                                          <td className="px-3 py-3">
                                              {formatTimeHm(row.start_time)}
                                          </td>
                                          <td className="px-3 py-3">
                                              <ResultLinkButton
                                                  onClick={() => onOpenVenue(row.venue_id)}
                                              >
                                                  {row.venue_name}
                                              </ResultLinkButton>
                                          </td>
                                          <td className="px-3 py-3">
                                              {getPrefectureNameById
                                                  ? getPrefectureNameById(row.prefecture_id)
                                                  : "-"}
                                          </td>
                                          <td className="px-3 py-3">
                                              <ResultTagListWithMediaFlags
                                                  hasOfficialLiveVideo={row.has_official_live_video}
                                                  hasCommercialRecording={row.has_commercial_recording}
                                                  commercialRecordingUrl={row.commercial_recording_url ?? undefined}
                                                  commercialRecordingSearchQuery={row.event_name}
                                                  tags={tags}
                                                  tagKeyPrefix={`stage-tag-plain-${row.row_id}`}
                                                  showRestCount={true}
                                              />
                                          </td>
                                      </tr>
                                  );
                              }
                              const tags = parseTags(row.event_tags_json);
                              return (
                                  <tr
                                      key={`${searchUnit}-${row.row_id}`}
                                      className={`hover:bg-ui-subtle ${
                                          index % 2 === 0 ? "bg-ui-surface" : "bg-ui-muted"
                                      }`}
                                  >
                                      <td className="px-3 py-3">
                                          <div className="flex flex-nowrap items-center gap-1.5">
                                              <SetlistLinkCell
                                                  stageId={row.stage_id ?? row.row_id}
                                                  stageCount={row.total_stages}
                                                  onOpenStage={onOpenStage}
                                                  buttonClassName="inline-flex h-[18px] w-[18px] items-center justify-center rounded-none border border-ui-strong bg-ui-surface text-ui-secondary shadow-[1px_1px_0_rgba(31,41,55,0.55)] hover:bg-ui-subtle [&_svg]:h-3 [&_svg]:w-3"
                                              />
                                              {row.has_official_live_video ? (
                                                  <OfficialLiveVideoLink
                                                          onClick={officialLiveVideoClick(
                                                              row.stage_id ?? row.row_id,
                                                              row.song_id,
                                                          )}
                                                          className="h-[18px] w-[18px] border-0 shadow-[1px_1px_0_rgba(127,29,29,0.5)] [&_svg]:h-3 [&_svg]:w-3"
                                                          compact
                                                  />
                                              ) : null}
                                          </div>
                                      </td>
                                      <td className="px-3 py-3">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                              <ResultLinkButton onClick={() => onOpenSong(row.song_id)}>
                                                  {row.primary_text}
                                              </ResultLinkButton>
                                          </div>
                                      </td>
                                      <td className="px-3 py-3">
                                          {row.secondary_text || "—"}
                                      </td>
                                      <td className="px-3 py-3">
                                          {typeof row.artist_id === "number" && onOpenArtist ? (
                                              <ResultLinkButton
                                                  onClick={() => onOpenArtist(row.artist_id as number)}
                                              >
                                                  {row.artist_text || "—"}
                                              </ResultLinkButton>
                                          ) : (
                                              row.artist_text || "—"
                                          )}
                                      </td>
                                      <td className="px-3 py-3">
                                          <ResultLinkButton onClick={() => onOpenEvent(row.event_id)}>
                                              {row.event_name}
                                          </ResultLinkButton>
                                      </td>
                                      <td className="px-3 py-3">
                                          {formatStagePattern(row)}
                                      </td>
                                      <td className="px-3 py-3">
                                          {formatDateYmd(row.date_label)}
                                          {row.start_time ? ` ${formatTimeHm(row.start_time)}` : ""}
                                      </td>
                                      <td className="px-3 py-3">
                                          {row.venue_name === "複数会場" ? (
                                              <span>{row.venue_name}</span>
                                          ) : (
                                              <ResultLinkButton onClick={() => onOpenVenue(row.venue_id)}>
                                                  {row.venue_name}
                                              </ResultLinkButton>
                                          )}
                                      </td>
                                      <td className="px-3 py-3">
                                          <ResultTagListWithMediaFlags
                                              hasOfficialLiveVideo={false}
                                              hasCommercialRecording={row.has_commercial_recording}
                                              commercialRecordingUrl={row.commercial_recording_url ?? undefined}
                                              commercialRecordingSearchQuery={row.event_name}
                                              tags={tags}
                                              tagKeyPrefix={`setlist-tag-${row.row_id}`}
                                              showRestCount={true}
                                          />
                                      </td>
                                  </tr>
                              );
                          })}
                </tbody>
            </table>
        </div>
    );
}

export function SearchResultsCards({
    searchUnit,
    result,
    onOpenEvent,
    onOpenStage,
    onOpenVenue,
    onOpenSong,
    onOpenArtist,
    onPlayOfficialLiveVideo,
    onSubmitSetlist,
    getPrefectureNameById,
    visible,
    groupByEvent = false,
    eventStagesById = {},
    loadingEventIds = new Set<number>(),
    onExpandEvent,
}: SearchResultsCardsProps) {
    const playOfficialLiveVideo =
        searchUnit === "setlist"
            ? (onPlayOfficialLiveVideo ?? ((stageId: number) => onOpenStage(stageId)))
            : undefined;
    const officialLiveVideoClick = (stageId: number, songId: number) =>
        playOfficialLiveVideo
            ? () => playOfficialLiveVideo(stageId, songId)
            : undefined;
    const stageGroups = groupByEvent
        ? groupStageRowsByEvent(result.rows, eventStagesById)
        : [];
    const usesGroupedStageCards = searchUnit === "stage" && groupByEvent;
    const { collapsedEventIds, toggleEventCollapsed } =
        useStageGroupCollapseState(stageGroups, onExpandEvent);

    return (
        <div
            className={`${
                visible
                    ? usesGroupedStageCards
                        ? "md:grid md:grid-cols-2 md:gap-3 xl:grid-cols-3"
                        : searchUnit === "setlist"
                          ? "divide-y-2 divide-ui-strong border-y-2 border-ui-strong md:grid md:grid-cols-2 md:gap-3 md:divide-y-0 md:border-y-0 xl:grid-cols-3"
                          : "divide-y divide-ui-strong border-y border-ui-strong md:grid md:grid-cols-2 md:gap-3 md:divide-y-0 md:border-y-0 xl:grid-cols-3"
                    : usesGroupedStageCards
                      ? "md:hidden"
                      : searchUnit === "setlist"
                        ? "divide-y-2 divide-ui-strong border-y-2 border-ui-strong md:hidden"
                        : "divide-y divide-ui-strong border-y border-ui-strong md:hidden"
            }`}
        >
            {usesGroupedStageCards
                ? stageGroups.map((group) => {
                      const isCollapsed = collapsedEventIds.has(group.eventId);
                      const canCollapse = isExpandableEventGroup(group);
                      const primaryStageId = group.stages[0]?.row_id ?? 0;
                      const registeredSetlistStageCount =
                          getGroupRegisteredSetlistStageCount(group);
                      const countableStageCount = getGroupCountableStageCount(group);
                      const eventCancelled = isGroupedEventCancelled(group);
                      const officialLiveVideoStage = group.summary?.has_official_live_video
                          ? group.summary
                          : group.stages.find((stage) => stage.has_official_live_video);
                      const groupCommercialRecordingUrl = [group.summary, ...group.stages]
                          .map((stage) => stage?.commercial_recording_url)
                          .find((url) => url != null);
                      const dateLabel = getGroupDateLabel(group);
                      const venueLabel = getGroupVenueLabel(group);
                      const prefectureLabel = formatStageGroupPrefecture(
                          group.summary ? [group.summary] : group.stages,
                          getPrefectureNameById,
                      );
                      return (
                          <article
                              key={`stage-group-card-${group.eventId}`}
                              className="relative space-y-1 rounded-none border-b border-ui-strong bg-ui-surface px-0 py-1.5 first:border-t md:space-y-2 md:rounded-none md:!border-2 md:!border-ui-default md:bg-ui-surface md:px-4 md:py-4"
                          >
                              <div className="min-w-0 pr-20">
                                  <div className="flex flex-wrap items-center gap-1">
                                      <ResultTagPills
                                          tags={group.tags}
                                          tagKeyPrefix={`group-card-pill-${group.eventId}`}
                                      />
                                      {officialLiveVideoStage ? <OfficialLiveVideoTag /> : null}
                                      {[group.summary, ...group.stages].some(
                                          (stage) => stage?.has_commercial_recording,
                                      ) ? (
                                          <CommercialRecordingTag
                                              href={groupCommercialRecordingUrl}
                                              searchQuery={group.eventName}
                                          />
                                      ) : null}
                                  </div>
                                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                      <ResultLinkButton
                                          onClick={() => onOpenEvent(group.eventId)}
                                          className="block text-[15px] font-semibold leading-[1.25] text-ui-link"
                                      >
                                          {group.eventName}
                                      </ResultLinkButton>
                                  </div>
                              </div>
                              {eventCancelled ? (
                                  <div className="absolute right-0 top-1.5 md:right-4 md:top-4">
                                      <CancelledEventBadge />
                                  </div>
                              ) : (
                                  <button
                                      type="button"
                                      onClick={() =>
                                          canCollapse
                                              ? toggleEventCollapsed(group.eventId)
                                              : onOpenStage(primaryStageId)
                                      }
                                      className="absolute right-0 top-1.5 inline-flex min-w-[3.75rem] items-center justify-center gap-1 border-2 border-ui-strong bg-ui-surface px-1.5 py-1 text-[11px] font-semibold leading-none text-ui-secondary shadow-[1px_1px_0_rgba(31,41,55,0.55)] hover:bg-ui-subtle md:right-4 md:top-4"
                                      aria-label={
                                          canCollapse
                                              ? isCollapsed
                                                  ? `${countableStageCount}公演の一覧を表示`
                                                  : `${countableStageCount}公演の一覧を閉じる`
                                              : "セトリ詳細"
                                      }
                                      title={
                                          canCollapse
                                              ? isCollapsed
                                                  ? `${countableStageCount}公演の一覧を表示`
                                                  : `${countableStageCount}公演の一覧を閉じる`
                                                  : "セトリ詳細"
                                      }
                                  >
                                      <SetlistIcon className="h-3.5 w-3.5" />
                                      <span>
                                          {registeredSetlistStageCount}/{countableStageCount}
                                      </span>
                                  </button>
                              )}
                              <div className="grid grid-cols-[auto_1fr] gap-x-1.5 gap-y-0.5 text-[11px] leading-4 text-ui-secondary">
                                  <CalendarIcon className="mt-[1px] h-3.5 w-3.5 text-ui-muted-text" />
                                  <span>{dateLabel}</span>
                                  <VenueIcon className="mt-[1px] h-3.5 w-3.5 text-ui-muted-text" />
                                  <span>
                                      {venueLabel}
                                      {prefectureLabel !== "-" ? (
                                          <span className="text-ui-disabled"> / {prefectureLabel}</span>
                                      ) : null}
                                  </span>
                              </div>
                              {canCollapse && !isCollapsed ? (
                                  <div className="space-y-1 pt-1">
                                      {loadingEventIds.has(group.eventId) ? (
                                          <LoadingMessage label="公演を読み込み中…" size="sm" />
                                      ) : null}
                                      <div className="overflow-x-auto border border-ui-default">
                                          <table className="w-full border-collapse text-xs">
                                              <thead className="text-ui-secondary">
                                                  <tr>
                                                      <th className="w-8 px-1.5 py-0.5 text-left font-semibold" />
                                                      <th className="px-1.5 py-0.5 text-left font-semibold">
                                                          日時
                                                      </th>
                                                      <th className="px-1.5 py-0.5 text-left font-semibold">
                                                          会場
                                                      </th>
                                                  </tr>
                                              </thead>
                                              <tbody>
                                                  {group.stages.map((stageRow) => {
                                                      const stagePattern = getRegisteredStagePattern(stageRow);
                                                      return (
                                                      <tr
                                                          key={`group-card-stage-${stageRow.row_id}`}
                                                          className="border-t border-ui-subtle-border"
                                                      >
                                                          <td className="px-1.5 py-1 text-center align-top">
                                                              <StageSetlistCell
                                                                  stageId={stageRow.row_id}
                                                                  totalPerformances={
                                                                      stageRow.total_performances
                                                                  }
                                                                  onOpenStage={onOpenStage}
                                                                  cancelled={isStageCancelled(stageRow)}
                                                                  onSubmitSetlist={() =>
                                                                      onSubmitSetlist?.(
                                                                          toSubmissionTarget(stageRow),
                                                                      )
                                                                  }
                                                                  emptyLabel="-"
                                                                  buttonClassName="inline-flex h-6 w-6 items-center justify-center rounded-none text-ui-link hover:bg-ui-info-soft"
                                                              />
                                                          </td>
                                                          <td className="px-1.5 py-1 align-top">
                                                              <div className="flex flex-wrap items-center gap-1">
                                                                  <span>
                                                                      {formatStageDateTime(stageRow)}
                                                                      {stagePattern ? (
                                                                          <span className="text-ui-muted-text">
                                                                              {" / "}
                                                                              {stagePattern}
                                                                          </span>
                                                                      ) : null}
                                                                  </span>
                                                                  {stageRow.has_commercial_recording ? (
                                                                      <CommercialRecordingTag
                                                                          href={stageRow.commercial_recording_url ?? undefined}
                                                                          searchQuery={stageRow.event_name}
                                                                      />
                                                                  ) : null}
                                                              </div>
                                                          </td>
                                                          <td className="px-1.5 py-1 align-top">
                                                              <ResultLinkButton
                                                                  onClick={() =>
                                                                      onOpenVenue(stageRow.venue_id)
                                                                  }
                                                              >
                                                                  {stageRow.venue_name}
                                                              </ResultLinkButton>
                                                          </td>
                                                      </tr>
                                                      );
                                                  })}
                                              </tbody>
                                          </table>
                                      </div>
                                  </div>
                              ) : null}
                          </article>
                      );
                  })
                : result.rows.map((row) => {

                if (searchUnit === "stage") {
                    if (groupByEvent) {
                        return null;
                    }
                    const tags = parseTags(row.event_tags_json);
                    const stagePattern = getRegisteredStagePattern(row);
                    return (
                        <article
                            key={`${searchUnit}-${row.row_id}`}
                            className="space-y-1 rounded-none bg-ui-surface px-0 py-1.5 md:space-y-2 md:rounded-none md:!border-2 md:!border-ui-default md:bg-ui-surface md:px-4 md:py-4"
                        >
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                <ResultLinkButton
                                    onClick={() => onOpenEvent(row.event_id)}
                                    className="font-medium"
                                >
                                    {row.event_name}
                                </ResultLinkButton>
                            </div>
                            <p className="flex items-center gap-2 text-xs text-ui-secondary md:text-sm">
                                <CalendarIcon className="h-4 w-4 shrink-0 text-ui-muted-text" />
                                {row.total_performances > 0 ? (
                                    <ResultLinkButton
                                        onClick={() => onOpenStage(row.row_id)}
                                        className="text-ui-link"
                                    >
                                        {formatDateYmd(row.date_label)}
                                    </ResultLinkButton>
                                ) : (
                                    <span>{formatDateYmd(row.date_label)}</span>
                                )}
                                {row.start_time ? ` | ${formatTimeHm(row.start_time)}` : ""}
                                {stagePattern ? ` | ${stagePattern}` : ""}
                                <span className="text-xs text-ui-muted-text">
                                    ({row.total_performances}曲)
                                </span>
                            </p>
                            {row.total_performances <= 0 && !isStageCancelled(row) ? (
                                <button
                                    type="button"
                                    onClick={() => onSubmitSetlist?.(toSubmissionTarget(row))}
                                    className="inline-flex w-full items-center justify-center rounded-none border-2 border-ui-strong bg-ui-surface px-3 py-2 text-sm font-semibold text-ui-secondary hover:bg-ui-subtle md:w-auto"
                                >
                                    セトリを投稿
                                </button>
                            ) : null}
                            <p className="flex items-center gap-2 text-xs text-ui-secondary md:text-sm">
                                <VenueIcon className="h-4 w-4 shrink-0 text-ui-muted-text" />
                                <ResultLinkButton
                                    onClick={() => onOpenVenue(row.venue_id)}
                                    className="text-ui-link"
                                >
                                    {row.venue_name}
                                </ResultLinkButton>
                                <span className="text-xs text-ui-muted-text">
                                    (
                                    {getPrefectureNameById
                                        ? getPrefectureNameById(row.prefecture_id)
                                        : "-"}
                                    )
                                </span>
                            </p>
                            {(tags.length > 0 || row.has_official_live_video) && (
                                <ResultTagListWithMediaFlags
                                    hasOfficialLiveVideo={row.has_official_live_video}
                                    hasCommercialRecording={row.has_commercial_recording}
                                    commercialRecordingUrl={row.commercial_recording_url ?? undefined}
                                    commercialRecordingSearchQuery={row.event_name}
                                    tags={tags}
                                    tagKeyPrefix={`stage-card-tag-${row.row_id}`}
                                />
                            )}
                        </article>
                    );
                }

                const stagePattern = getRegisteredStagePattern(row);
                return (
                    <article
                        key={`${searchUnit}-${row.row_id}`}
                        className="space-y-1.5 rounded-none bg-ui-surface px-0 pb-0 pt-2 md:rounded-none md:!border md:!border-ui-default md:bg-ui-surface md:px-3 md:py-3"
                    >
                        <div className="flex items-start justify-between gap-1.5">
                            <div className="min-w-0 flex flex-wrap items-baseline gap-1.5">
                                <ResultLinkButton
                                    onClick={() => onOpenSong(row.song_id)}
                                    className="text-[15px] font-semibold leading-5 text-ui-link underline-offset-2 hover:underline md:text-sm md:leading-5"
                                >
                                    {row.primary_text}
                                </ResultLinkButton>
                                {row.artist_text ? (
                                    <>
                                        <span className="text-xs text-ui-disabled">/</span>
                                        {typeof row.artist_id === "number" && onOpenArtist ? (
                                            <ResultLinkButton
                                                onClick={() => onOpenArtist(row.artist_id as number)}
                                                className="text-xs text-ui-link"
                                            >
                                                {row.artist_text}
                                            </ResultLinkButton>
                                        ) : (
                                            <span className="text-xs text-ui-secondary">{row.artist_text}</span>
                                        )}
                                    </>
                                ) : null}
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                                <SetlistLinkCell
                                    stageId={row.stage_id ?? row.row_id}
                                    stageCount={row.total_stages}
                                    onOpenStage={onOpenStage}
                                    showMultipleAsButton
                                    buttonClassName="inline-flex h-6 w-6 items-center justify-center border border-ui-strong bg-ui-surface text-ui-secondary shadow-[1px_1px_0_rgba(31,41,55,0.55)] hover:bg-ui-subtle"
                                />
                                {row.has_official_live_video ? (
                                    <OfficialLiveVideoLink
                                        onClick={officialLiveVideoClick(
                                            row.stage_id ?? row.row_id,
                                            row.song_id,
                                        )}
                                        compact
                                    />
                                ) : null}
                            </div>
                        </div>
                        <div className="grid grid-cols-[auto_1fr] gap-x-1.5 text-xs leading-4 text-ui-secondary">
                            <span className="inline-flex items-center text-ui-muted-text" title="歌唱者" aria-label="歌唱者">
                                <MicrophoneIcon className="h-3.5 w-3.5 shrink-0" />
                            </span>
                            <span>{row.secondary_text || "—"}</span>
                        </div>
                        <div className="border-t border-ui-subtle-border bg-ui-muted px-1.5 py-1.5 text-ui-muted-text">
                            <div className="grid grid-cols-[1fr_auto] items-center gap-x-1.5 text-[11px] leading-4 text-ui-secondary">
                                <div className="min-w-0">
                                    <ResultLinkButton
                                        onClick={() => onOpenEvent(row.event_id)}
                                        className="inline text-[11px] font-semibold leading-4 text-ui-secondary hover:text-ui-link"
                                    >
                                        {row.event_name}
                                        {stagePattern ? (
                                            <span className="whitespace-nowrap text-[10px] font-medium text-ui-muted-text">
                                                {"\u00a0"}
                                                {formatStagePatternBrackets(stagePattern)}
                                            </span>
                                        ) : null}
                                    </ResultLinkButton>
                                    <div className="text-[10px] leading-4 text-ui-muted-text">
                                        {formatDateYmd(row.date_label)}
                                        {row.start_time ? ` ${formatTimeHm(row.start_time)}` : ""}
                                        {" ＠ "}
                                        {row.venue_name === "複数会場" ? (
                                            <span>{row.venue_name}</span>
                                        ) : (
                                            <ResultLinkButton
                                                onClick={() => onOpenVenue(row.venue_id)}
                                                className="text-ui-link"
                                            >
                                                {row.venue_name}
                                            </ResultLinkButton>
                                        )}
                                    </div>
                                </div>
                                {row.has_commercial_recording ? (
                                    <div className="self-end">
                                        <CommercialRecordingTag
                                            href={row.commercial_recording_url ?? undefined}
                                            searchQuery={row.event_name}
                                            responsiveCompact
                                        />
                                    </div>
                                ) : null}
                            </div>
                        </div>
                    </article>
                );
            })}
        </div>
    );
}

function groupStageRowsByEvent(
    rows: SearchResultRow[],
    eventStagesById: Record<number, SearchResultRow[]> = {},
): StageEventGroup[] {
    const grouped = new Map<number, StageEventGroup>();
    for (const row of rows) {
        if (isEventSummaryRow(row)) {
            grouped.set(row.event_id, {
                eventId: row.event_id,
                eventName: row.event_name,
                tags: parseTags(row.event_tags_json),
                totalPerformances: row.total_performances,
                stages: eventStagesById[row.event_id] ?? [],
                summary: row,
            });
            continue;
        }
        const current = grouped.get(row.event_id);
        if (!current) {
            grouped.set(row.event_id, {
                eventId: row.event_id,
                eventName: row.event_name,
                tags: parseTags(row.event_tags_json),
                totalPerformances: row.total_performances,
                stages: [row],
            });
            continue;
        }
        current.stages.push(row);
        current.totalPerformances += row.total_performances;
        if (current.tags.length === 0) {
            current.tags = parseTags(row.event_tags_json);
        }
    }
    return Array.from(grouped.values());
}

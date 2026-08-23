import { useCallback, useLayoutEffect, useRef, useState } from "react";

import { SearchPagination } from "./SearchPagination";
import { SearchResultsHeaderControls } from "./SearchResultsHeaderControls";
import { SearchResultsCards, SearchResultsDesktopTable } from "./SearchResultsViews";
import { recordSearchResultOpened } from "../../lib/searchAnalytics";
import { LoadingMessage, normalizeTextSizeLevel, type TextSizeLevel } from "../ui";

import type {
    SearchResponse,
    SearchUnit,
    SortBy,
    SortOrder,
} from "../../lib/setlistSearchDb/types";
import type { SetlistSubmissionTarget } from "../setlistSubmission/SetlistSubmissionModal";

const EMPTY_EVENT_STAGE_ROWS: Record<number, SearchResponse["rows"]> = {};
const EMPTY_LOADING_EVENT_IDS = new Set<number>();

type SearchResultsTableProps = {
    searchUnit: SearchUnit;
    result: SearchResponse;
    hasSearched: boolean;
    isLoading?: boolean;
    statusText: string;
    tableHeaders: Array<{
        label: string;
        sortBy?: SortBy;
    }>;
    sortBy: SortBy;
    sortOrder: SortOrder;
    onSort: (sortBy: SortBy, sortOrder: SortOrder) => void;
    onOpenEvent: (eventId: number) => void;
    onOpenStage: (stageId: number) => void;
    onOpenVenue: (venueId: number) => void;
    onOpenSong: (songId: number) => void;
    onOpenArtist?: (artistId: number) => void;
    onPlayOfficialLiveVideo?: (stageId: number, songId: number) => void;
    onSubmitSetlist?: (target: SetlistSubmissionTarget) => void;
    onLoadEventStages?: (eventId: number) => Promise<SearchResponse["rows"]>;
    getPrefectureNameById?: (id: number | null) => string;
    page: number;
    pageSize: number;
    pageInput: string;
    setPageInput: (value: string) => void;
    onGoToPage: (nextPage: number) => void;
    onPageSizeChange: (nextPageSize: number) => void;
};

export function SearchResultsTable({
    searchUnit,
    result,
    hasSearched,
    isLoading = false,
    statusText,
    tableHeaders,
    sortBy,
    sortOrder,
    onSort,
    onOpenEvent,
    onOpenStage,
    onOpenVenue,
    onOpenSong,
    onOpenArtist,
    onPlayOfficialLiveVideo,
    onSubmitSetlist,
    onLoadEventStages,
    getPrefectureNameById,
    page,
    pageSize,
    pageInput,
    setPageInput,
    onGoToPage,
    onPageSizeChange,
}: SearchResultsTableProps) {
    const resultsBodyRef = useRef<HTMLDivElement | null>(null);
    const [lastNonEmptyBodyHeight, setLastNonEmptyBodyHeight] = useState(0);
    const [viewMode, setViewMode] = useState<"table" | "card">(() => {
        try {
            const saved = sessionStorage.getItem("tomoko-results-view");
            if (saved === "table" || saved === "card") {
                return saved;
            }
        } catch {
            // no-op
        }
        return "table";
    });
    const [tableDensity, setTableDensity] = useState<TextSizeLevel>(() => {
        try {
            return normalizeTextSizeLevel(
                sessionStorage.getItem("tomoko-results-table-density"),
            );
        } catch {
            // no-op
        }
        return "standard";
    });
    const [eventStageState, setEventStageState] = useState<{
        result: SearchResponse;
        rowsByEventId: Record<number, SearchResponse["rows"]>;
        loadingEventIds: Set<number>;
    }>(() => ({ result, rowsByEventId: {}, loadingEventIds: new Set() }));
    const eventStagesById = eventStageState.result === result
        ? eventStageState.rowsByEventId
        : EMPTY_EVENT_STAGE_ROWS;
    const loadingEventIds = eventStageState.result === result
        ? eventStageState.loadingEventIds
        : EMPTY_LOADING_EVENT_IDS;

    const loadEventStages = useCallback(
        async (eventId: number) => {
            if (!onLoadEventStages || eventStagesById[eventId] || loadingEventIds.has(eventId)) {
                return;
            }
            setEventStageState((current) => {
                const stateForResult = current.result === result
                    ? current
                    : { result, rowsByEventId: {}, loadingEventIds: new Set<number>() };
                return {
                    ...stateForResult,
                    loadingEventIds: new Set(stateForResult.loadingEventIds).add(eventId),
                };
            });
            try {
                const rows = await onLoadEventStages(eventId);
                setEventStageState((current) => current.result === result
                    ? {
                        ...current,
                        rowsByEventId: { ...current.rowsByEventId, [eventId]: rows },
                    }
                    : current);
            } finally {
                setEventStageState((current) => {
                    if (current.result !== result) return current;
                    const next = new Set(current.loadingEventIds);
                    next.delete(eventId);
                    return { ...current, loadingEventIds: next };
                });
            }
        },
        [eventStagesById, loadingEventIds, onLoadEventStages, result],
    );
    const handleExpandEvent = useCallback(
        (eventId: number) => {
            void loadEventStages(eventId);
        },
        [loadEventStages],
    );

    const handleViewModeChange = (next: "table" | "card") => {
        if (searchUnit === "stage" && next === "card" && sortBy === "startTime") {
            onSort("event", "asc");
        }
        setViewMode(next);
        try {
            sessionStorage.setItem("tomoko-results-view", next);
        } catch {
            // no-op
        }
    };
    const handleTableDensityChange = (next: TextSizeLevel) => {
        setTableDensity(next);
        try {
            sessionStorage.setItem("tomoko-results-table-density", next);
        } catch {
            // no-op
        }
    };
    const groupByEvent = searchUnit === "stage";
    const stageCounts =
        searchUnit === "stage"
            ? (() => {
                  const eventRaw = result.eventTotal ?? result.total;
                  const stageRaw = result.stageTotal ?? result.total;
                  return {
                      eventTotal: eventRaw,
                      stageTotal: stageRaw,
                  };
              })()
            : null;

    const searchUnitLabel = searchUnit === "stage" ? "イベント" : "歌唱履歴";
    const openResult = <T extends number>(
        destinationKind: "event" | "stage" | "venue" | "song" | "artist",
        open: (id: T) => void,
    ) => (id: T) => {
        recordSearchResultOpened({ searchUnit, destinationKind });
        open(id);
    };
    const openEvent = openResult("event", onOpenEvent);
    const openStage = openResult("stage", onOpenStage);
    const openVenue = openResult("venue", onOpenVenue);
    const openSong = openResult("song", onOpenSong);
    const openArtist = onOpenArtist ? openResult("artist", onOpenArtist) : undefined;

    useLayoutEffect(() => {
        if (result.rows.length === 0) return;
        const element = resultsBodyRef.current;
        if (!element) return;
        const nextHeight = Math.ceil(element.getBoundingClientRect().height);
        if (nextHeight > 0) {
            setLastNonEmptyBodyHeight((current) =>
                current === nextHeight ? current : nextHeight,
            );
        }
    }, [result.rows.length, searchUnit, viewMode]);

    if (!hasSearched) {
        return (
            <section className="mt-4 rounded-none border-2 border-ui-strong bg-ui-surface p-6 shadow-[3px_3px_0px_0px_rgba(31,41,55,0.8)]">
                {isLoading ? (
                    <div className="text-center">
                        <LoadingMessage label={statusText} className="justify-center" />
                    </div>
                ) : (
                    <p className="text-center text-sm text-ui-muted-text">{statusText}</p>
                )}
            </section>
        );
    }

    const handleHeaderSort = (column?: SortBy) => {
        if (!column) return;
        if (sortBy === column) {
            onSort(column, sortOrder === "asc" ? "desc" : "asc");
            return;
        }
        onSort(column, "asc");
    };

    const sortOptionsByUnit: Record<SearchUnit, Array<{ value: SortBy; label: string }>> = {
        stage: [
            { value: "event", label: "イベント名" },
            { value: "date", label: "開催日" },
            { value: "startTime", label: "開演時間" },
            { value: "venue", label: "会場名" },
        ],
        setlist: [
            { value: "title", label: "楽曲名" },
            { value: "performer", label: "歌唱者" },
            { value: "artist", label: "アーティスト" },
            { value: "event", label: "イベント名" },
            { value: "date", label: "開催日" },
            { value: "venue", label: "会場名" },
        ],
    };
    const activeSortOptions =
        searchUnit === "stage" && viewMode === "card"
            ? sortOptionsByUnit.stage.filter((option) => option.value !== "startTime")
            : sortOptionsByUnit[searchUnit];

    return (
        <section className="mt-4 ui-panel p-3 md:p-4">
            <SearchResultsHeaderControls
                total={result.total}
                unitLabel={searchUnitLabel}
                stageEventCounts={
                    searchUnit === "stage" && stageCounts
                        ? stageCounts
                        : undefined
                }
                sortBy={sortBy}
                sortOrder={sortOrder}
                sortOptions={activeSortOptions}
                viewMode={viewMode}
                onSortByChange={(nextSortBy) => onSort(nextSortBy as SortBy, sortOrder)}
                onSortOrderChange={(nextSortOrder) => onSort(sortBy, nextSortOrder)}
                onViewModeChange={handleViewModeChange}
                tableDensity={tableDensity}
                onTableDensityChange={handleTableDensityChange}
                showDesktopSortWhenCard={true}
            />

            {isLoading ? (
                <div className="mb-3">
                    <LoadingMessage label={statusText} size="sm" />
                </div>
            ) : null}

            <div
                ref={resultsBodyRef}
                style={
                    result.rows.length === 0 && lastNonEmptyBodyHeight > 0
                        ? { minHeight: `${lastNonEmptyBodyHeight}px` }
                        : undefined
                }
            >
                {result.rows.length === 0 ? (
                    <div className="rounded-none border-2 border-ui-strong bg-ui-muted p-6 text-center text-sm text-ui-secondary">
                        検索結果が見つかりませんでした。条件を変更して再検索してください。
                    </div>
                ) : (
                    <>
                        <SearchResultsDesktopTable
                            searchUnit={searchUnit}
                            result={result}
                            tableHeaders={tableHeaders}
                            sortBy={sortBy}
                            sortOrder={sortOrder}
                            onHeaderSort={handleHeaderSort}
                            onOpenEvent={openEvent}
                            onOpenStage={openStage}
                            onOpenVenue={openVenue}
                            onOpenSong={openSong}
                            onOpenArtist={openArtist}
                            onPlayOfficialLiveVideo={onPlayOfficialLiveVideo}
                            onSubmitSetlist={onSubmitSetlist}
                            getPrefectureNameById={getPrefectureNameById}
                            visible={viewMode === "table"}
                            groupByEvent={searchUnit === "stage" && groupByEvent}
                            density={tableDensity}
                            eventStagesById={eventStagesById}
                            loadingEventIds={loadingEventIds}
                            onExpandEvent={handleExpandEvent}
                        />

                        <SearchResultsCards
                            searchUnit={searchUnit}
                            result={result}
                            onOpenEvent={openEvent}
                            onOpenStage={openStage}
                            onOpenVenue={openVenue}
                            onOpenSong={openSong}
                            onOpenArtist={openArtist}
                            onPlayOfficialLiveVideo={onPlayOfficialLiveVideo}
                            onSubmitSetlist={onSubmitSetlist}
                            getPrefectureNameById={getPrefectureNameById}
                            visible={viewMode === "card"}
                            groupByEvent={searchUnit === "stage" && groupByEvent}
                            eventStagesById={eventStagesById}
                            loadingEventIds={loadingEventIds}
                            onExpandEvent={handleExpandEvent}
                        />
                    </>
                )}
            </div>

            <SearchPagination
                page={page}
                totalPages={result.totalPages}
                pageSize={pageSize}
                pageInput={pageInput}
                setPageInput={setPageInput}
                onGoToPage={onGoToPage}
                onPageSizeChange={onPageSizeChange}
                className="mt-4 overflow-x-auto"
            />
        </section>
    );
}
